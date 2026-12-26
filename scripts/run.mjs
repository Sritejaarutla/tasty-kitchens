// Runs a Python command inside server/ with everything it needs, on any system:
//   node scripts/run.mjs [--demo | --temp-db] <python arguments>
// Creates server/.venv and installs the requirements the first time, and again
// whenever they change. --demo adds a throwaway PostgreSQL and turns on demo mode,
// --temp-db gives the tests one of their own.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../server', import.meta.url));
const venv = join(server, '.venv');
const python = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');

const args = process.argv.slice(2);
const mode = ['--demo', '--temp-db'].includes(args[0]) ? args.shift() : null;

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
let database;
if (mode) {
  const { startPostgres } = await import('./postgres.mjs');
  database = await startPostgres().catch((err) => stop(err.message));
  if (mode === '--demo') Object.assign(env, { DATABASE_URL: database.url, DEMO_MODE: 'true' });
  else env.TEST_DATABASE_URL = database.url;
}

const child = spawn(python, args, { cwd: server, env, stdio: 'inherit' });
// Ctrl+C reaches Python by itself. Wait for it to finish before stopping PostgreSQL.
process.on('SIGINT', () => {});
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', (code) => {
  database?.stop();
  process.exit(code ?? 0);
});
