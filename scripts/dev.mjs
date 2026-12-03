import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiPort = process.env.YOULYX_API_PORT || '4174';

const apiServer = spawn(process.execPath, [resolve(root, 'server/index.mjs')], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    YOULYX_PORT: apiPort,
    YOULYX_WEB_ORIGIN: process.env.YOULYX_WEB_ORIGIN || 'http://127.0.0.1:4173'
  }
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
