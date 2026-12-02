// Serve docs/ the way vercel.json tells Vercel to, for running smoke_live.mjs when a preview
// sits behind Vercel Authentication. Static files win, then rewrites apply, then
// docs/404.html is served with status 404, as Vercel does for an output directory.
//   node tests/web/vercel-mirror.mjs 4220
//   WAREHOUSE_LIVE_URL=http://127.0.0.1:4220 node --test tests/web/smoke_live.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const config = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
const DOCS = path.join(ROOT, config.outputDirectory);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };

// Vercel source patterns: ":name(regex)" captures regex, ":name" captures one segment.
const compile = (source) => new RegExp('^' + source.replace(/:\w+(\(((?:[^()]|\([^()]*\))*)\))?/g, (_, group, body) => (group ? `(${body})` : '([^/]+)')) + '$');
const rewrites = config.rewrites.map((r) => ({ re: compile(r.source), to: r.destination }));
const headerRules = config.headers.map((h) => ({ re: compile(h.source), headers: h.headers }));

async function file(rel) {
  const full = path.join(DOCS, rel);
  if (!full.startsWith(DOCS + path.sep)) return null;
  try { return (await stat(full)).isFile() ? full : null; } catch { return null; }
}

const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/(.)\/+$/, '$1');
  let status = 200;
  let target = await file(pathname === '/' ? 'index.html' : pathname.slice(1));
  if (!target) { const hit = rewrites.find((r) => r.re.test(pathname)); if (hit) target = await file(hit.to.slice(1)); }
  if (!target) { status = 404; target = await file('404.html'); }
  const headers = {};
  for (const rule of headerRules) if (rule.re.test(pathname)) for (const h of rule.headers) headers[h.key.toLowerCase()] = h.value;
  if (!target) { res.writeHead(404, headers); res.end(); return; }
  headers['content-type'] ??= TYPES[path.extname(target)] || 'application/octet-stream';
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : await readFile(target));
});
server.listen(Number(process.argv[2] || 4220), '127.0.0.1', () => console.log(`vercel.json mirror on http://127.0.0.1:${server.address().port}/`));
