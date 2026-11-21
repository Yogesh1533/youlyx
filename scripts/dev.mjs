import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const apiServer = spawn(process.execPath, [resolve(root, 'server/index.mjs')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env }
});

const viteBin = resolve(root, 'node_modules/vite/bin/vite.js');
const webServer = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '4173'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env }
});

function shutdown() {
  apiServer.kill('SIGTERM');
  webServer.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
