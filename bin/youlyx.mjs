#!/usr/bin/env node
// Youlyx 1-Command CLI Launcher (`npx youlyx`, `npx youlyx mcp`, `npx youlyx --port 4173`)

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Youlyx — Local-first, open-source YouTube Creator Intelligence Suite

Usage:
  youlyx [--port 4173]   Build (if needed) and start the local Youlyx server
  youlyx mcp             Start the stdio Model Context Protocol (MCP) server
  youlyx --help          Show this help message
`);
  process.exit(0);
}

if (args[0] === 'mcp') {
  const mcpProc = spawn(process.execPath, [path.join(rootDir, 'server', 'mcp.mjs')], {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env
  });
  mcpProc.on('exit', (code) => process.exit(code ?? 0));
} else {
  const portFlagIdx = args.indexOf('--port');
  const port =
    portFlagIdx !== -1 && args[portFlagIdx + 1]
      ? String(args[portFlagIdx + 1])
      : process.env.YOULYX_PORT || '4173';

  const distIndex = path.join(rootDir, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
    if (fs.existsSync(viteBin)) {
      console.log('Building Youlyx web UI (dist/) for first launch...');
      const build = spawnSync(process.execPath, [viteBin, 'build'], {
        cwd: rootDir,
        stdio: 'inherit'
      });
      if (build.status !== 0) {
        process.exit(build.status ?? 1);
      }
    }
  }

  const srvProc = spawn(process.execPath, [path.join(rootDir, 'server', 'index.mjs')], {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      YOULYX_PORT: port,
      YOULYX_WEB_ORIGIN: process.env.YOULYX_WEB_ORIGIN || `http://127.0.0.1:${port}`
    }
  });
  srvProc.on('exit', (code) => process.exit(code ?? 0));
}
