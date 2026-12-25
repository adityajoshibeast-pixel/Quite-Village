// Serves this folder at http://127.0.0.1:4173 and opens the browser. Needs Node.js 18 or newer, nothing to install.
import { exec } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), port = Number(process.argv[2]) || 4173, address = `http://127.0.0.1:${port}/`;
const types = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', txt: 'text/plain; charset=utf-8',
  wasm: 'application/wasm', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary',
};

const server = createServer((request, response) => {
  let file = resolve(join(root, decodeURIComponent(new URL(request.url, address).pathname)));
  try {
    if (file !== root && !file.startsWith(root + sep)) throw new Error('outside this folder');
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    const { size } = statSync(file);
    response.writeHead(200, { 'content-type': types[extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-cache' });
    if (request.method === 'HEAD') response.end(); else createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});
server.on('error', e => { process.stdout.write(e.code === 'EADDRINUSE' ? `Port ${port} is taken. Try: node start.mjs ${port + 1}\n` : `${e.message}\n`); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`Quiet Village runs at ${address}\nKeep this window open while you play. Ctrl + C ends it.\n`);
  if (!process.env.NO_BROWSER) exec({ win32: `start "" "${address}"`, darwin: `open "${address}"` }[process.platform] ?? `xdg-open "${address}"`, () => {});
});
