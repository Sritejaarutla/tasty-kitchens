// A throwaway PostgreSQL for the demo and the tests. It comes from npm, so
// nothing has to be installed, and it is deleted when the command ends.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SYSTEMS = { win32: 'windows', linux: 'linux', darwin: 'darwin' };

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

export async function startPostgres() {
  const name = `@embedded-postgres/${SYSTEMS[process.platform]}-${process.arch}`;
  const programs = await import(name).catch(() => {
    throw new Error(`${name} is not installed. Run npm install, or set DATABASE_URL to a PostgreSQL of your own and use npm start.`);
  });
  const folder = mkdtempSync(join(tmpdir(), 'tasty-kitchens-'));
  const data = join(folder, 'data');
  const log = join(folder, 'log.txt');
  const secret = join(folder, 'password');
  const password = randomBytes(16).toString('hex');
  writeFileSync(secret, password, { mode: 0o600 });

  // Output is ignored on purpose: on Windows the server would keep a pipe open
  // and this call would never return. Problems end up in the log file.
  const run = (program, args) => spawnSync(program, args, { stdio: 'ignore' }).status === 0;
  const stop = () => {
    run(programs.pg_ctl, ['stop', '-D', data, '-m', 'fast', '-w']);
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const port = await freePort();
  const settings = `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off${process.platform === 'win32' ? '' : ' -c unix_socket_directories='}`;
  const ready =
    run(programs.initdb, ['-D', data, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${secret}`, '-E', 'UTF8', '--no-locale', '-N']) &&
    run(programs.pg_ctl, ['start', '-D', data, '-l', log, '-o', settings, '-w']);
  if (!ready) {
    let reason = '';
    try { reason = readFileSync(log, 'utf8'); } catch { /* it failed before it could write one */ }
    stop();
    const root = process.getuid?.() === 0 ? 'PostgreSQL refuses to run as root: use a normal user.' : '';
    throw new Error(`The temporary PostgreSQL did not start. ${root}\n${reason}`);
  }
  return { url: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`, stop };
}
