// Runs a Python command inside server/ with everything it needs, on any system:
//   node scripts/run.mjs [--demo | --temp-mongo] <python arguments>
// Creates server/.venv and installs the requirements the first time, and again
// whenever they change. --temp-mongo adds a throwaway MongoDB, --demo also turns
// on demo mode.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../server', import.meta.url));
const venv = join(server, '.venv');
const python = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');

const args = process.argv.slice(2);
const mode = ['--demo', '--temp-mongo'].includes(args[0]) ? args.shift() : null;

function stop(message) {
  console.error(message);
  process.exit(1);
}
function must(command, params) {
  if (spawnSync(command, params, { cwd: server, stdio: 'inherit' }).status !== 0) stop('Setting up Python failed. The reason is above.');
}
function findPython() {
  const check = ['-c', 'import sys; sys.exit(sys.version_info < (3, 11))'];
  for (const [command, ...prefix] of [['py', '-3'], ['python3'], ['python']]) {
    if (spawnSync(command, [...prefix, ...check], { stdio: 'ignore' }).status === 0) return [command, prefix];
  }
  return stop('Python 3.11 or newer is needed. Get it from https://www.python.org/downloads/');
}

if (!existsSync(python)) {
  const [command, prefix] = findPython();
  console.log('Setting up Python (first run only)...');
  must(command, [...prefix, '-m', 'venv', '.venv']);
}
const wanted = createHash('sha256');
for (const file of ['requirements.txt', 'requirements-dev.txt']) wanted.update(readFileSync(join(server, file)));
const hash = wanted.digest('hex');
const stamp = join(venv, 'installed');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== hash) {
  must(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'requirements-dev.txt']);
  writeFileSync(stamp, hash);
}

const env = { ...process.env };
let mongo;
if (mode) {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  mongo = await MongoMemoryServer.create();
  env.MONGODB_URI = mongo.getUri('tasty_kitchens');
  if (mode === '--demo') env.DEMO_MODE = 'true';
}

const child = spawn(python, args, { cwd: server, env, stdio: 'inherit' });
// Ctrl+C reaches Python by itself. Wait for it to finish before stopping MongoDB.
process.on('SIGINT', () => {});
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', async (code) => {
  await mongo?.stop();
  process.exit(code ?? 0);
});
