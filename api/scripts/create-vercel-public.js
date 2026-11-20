const fs = require('node:fs');
const path = require('node:path');

const publicDir = path.join(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(
  path.join(publicDir, 'index.html'),
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Poster Parlor API</title></head><body><h1>Poster Parlor API</h1><p>API routes are available under <code>/api/</code>.</p></body></html>',
);
