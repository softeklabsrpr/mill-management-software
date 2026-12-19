// Serves the app from this folder on http://127.0.0.1:8080/mill-management-software/ (the same path as
// GitHub Pages) for trying it locally. Bound to this computer only. Run: npm run serve [port]
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const BASE = '/mill-management-software/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.json': 'application/json', '.zip': 'application/zip' };
const port = Number(process.argv[2]) || 8080;

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(BASE)) { res.writeHead(302, { location: BASE }).end(); return; }
  const file = normalize(join(root, path.slice(BASE.length) || 'index.html'));
  if (!file.startsWith(root) || /\.csv$/i.test(file)) { res.writeHead(404).end(); return; }
  try {
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(readFileSync(file));
  } catch { res.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${BASE}`));
