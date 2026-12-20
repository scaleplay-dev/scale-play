#!/usr/bin/env node
'use strict';

const { spawn } = require('child_process');
const path = require('path');

const major = Number(process.versions.node.split('.')[0]);
if (Number.isNaN(major) || major < 18) {
  console.error('\n[Scale Play] Node.js 18 or newer is required (detected v' + process.versions.node + ').');
  console.error('Download the latest LTS from https://nodejs.org/ and run this launcher again.\n');
  process.exit(1);
}

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3460;
const BASE = `http://${HOST}:${PORT}`;

console.log('====================================================');
console.log('  Scale Play — Local Launcher');
console.log('  Zero-dependency local server (127.0.0.1 only)');
console.log('====================================================');
console.log(`Starting server on ${BASE} ...`);

const child = spawn(process.execPath, [path.join(__dirname, 'app', 'server.js')], {
  cwd: __dirname,
  env: { ...process.env, HOST, PORT: String(PORT) },
  stdio: 'inherit',
});

function openBrowser(url) {
  if (process.env.NO_BROWSER === '1') return;
  let cmd, args;
  if (process.platform === 'win32') {
    cmd = 'cmd';
    args = ['/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    cmd = 'open';
    args = [url];
  } else {
    cmd = 'xdg-open';
    args = [url];
  }
  try {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
    p.unref();
  } catch {
    console.log(`Open this URL in your browser: ${url}`);
  }
}

async function waitAndOpen() {
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      const r = await fetch(`${BASE}/api/vault/status`);
      if (!r.ok) continue;
      const data = await r.json();
      const v = data.vault || {};
      const target = v.ready ? `${BASE}/` : `${BASE}/launcher`;
      console.log(`\nReady! Opening ${target}`);
      console.log(`Key Vault & Setup is always available at ${BASE}/launcher`);
      console.log('Keep this window open while playing. Press Ctrl+C to stop.\n');
      openBrowser(target);
      return;
    } catch {
      // keep polling until server is ready
    }
  }
  console.log(`\nServer started—open ${BASE}/launcher in your browser.\n`);
}

waitAndOpen();

process.on('SIGINT', () => {
  child.kill('SIGTERM');
  process.exit(0);
});
process.on('SIGTERM', () => {
  child.kill('SIGTERM');
  process.exit(0);
});
child.on('exit', (code) => process.exit(code || 0));
