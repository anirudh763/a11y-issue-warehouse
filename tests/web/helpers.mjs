// Shared harness for the browser tests: a static server for docs/, Playwright, axe-core
// and the SQL oracle in expected_count.py.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const playwright = require('playwright');
// PW_BROWSER=webkit runs a suite in WebKit, as a stand-in for Safari.
const engine = playwright[process.env.PW_BROWSER || 'chromium'];
const AXE = process.env.AXE_PATH || require.resolve('axe-core/axe.min.js');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DOCS = path.join(ROOT, 'docs');
export const DB = process.env.WAREHOUSE_DB || path.join(ROOT, 'data/warehouse.db');
const TYPES = { '.webmanifest': 'application/manifest+json', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml' };
const PAGE_PATHS = new Set([
  '/', '/overview', '/workbench', '/browse', '/explore', '/export', '/reports',
  '/manifest', '/taxonomy', '/sql', '/help', '/methods', '/settings', '/login',
  '/signup', '/saved', '/profile', '/not-found', '/index.html', '/app',
]);
const ISSUE_PATH = /^\/issue\/[a-z0-9-]+\/[a-z0-9_.-]+\/[1-9]\d*$/i;

export function appDocument(pathname) {
  const route = pathname.replace(/\/+$/, '') || '/';
  const alias = route.startsWith('/app/') ? route.slice(4) : route;
  return PAGE_PATHS.has(alias) || ISSUE_PATH.test(route) ? 'index.html' : pathname;
}

export function explorerUrl(base, target = '') {
  const route = target.startsWith('?') && !target.includes('#') ? '/workbench' + target : target || '/workbench';
  return new URL(route, base).href;
}

export const ctx = { server: null, base: '', browser: null };

export async function start() {
  ctx.server = createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(DOCS, appDocument(rel));
    if (!file.startsWith(DOCS + path.sep)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      // Unknown paths get the static not-found page with a 404 status, as on the host.
      const page = await readFile(path.join(DOCS, '404.html')).catch(() => null);
      res.writeHead(404, page ? { 'content-type': 'text/html' } : {}); res.end(page || undefined);
    }
  });
  await new Promise((r) => ctx.server.listen(0, '127.0.0.1', r));
  ctx.base = `http://127.0.0.1:${ctx.server.address().port}/`;
  ctx.browser = await engine.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
}

export async function stop() {
  await ctx.browser?.close();
  ctx.server?.close();
}

/** SQL count for an explorer URL query, straight from the warehouse. */
export function expected(query) {
  const out = execFileSync('python3', [path.join(ROOT, 'tests/web/expected_count.py'), '--db', DB, query], { encoding: 'utf8' });
  return Number(out.trim());
}

/** SQL list of "owner/repo#number" ids for an explorer URL query, sorted. */
export function expectedIds(query) {
  const out = execFileSync('python3', [path.join(ROOT, 'tests/web/expected_count.py'), '--db', DB, '--ids', query], { encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}

export async function open(url = '', opts = {}) {
  const context = await ctx.browser.newContext({ viewport: { width: opts.width || 1280, height: opts.height || 900 }, colorScheme: opts.scheme || 'light', deviceScaleFactor: opts.dpr || 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Some browser errors (a ResizeObserver loop, for one) reach window 'error' but not pageerror.
  await page.exposeFunction('__windowError', (m) => errors.push(`window error: ${m}`));
  await page.addInitScript(() => window.addEventListener('error', (e) => window.__windowError(e.message)));
  if (opts.setup) await opts.setup(page);
  // Domain tests enter Browse by default. A slash opens the public Overview.
  await page.goto(explorerUrl(ctx.base, url));
  await page.waitForSelector(`html[data-ready="${opts.ready || 'true'}"]`);
  page.errors = errors;
  const close = page.close.bind(page);
  page.close = async () => { await close(); await context.close(); };
  return page;
}

export async function axe(page) {
  // evaluate() runs over the DevTools protocol, so the page's CSP does not block the checker.
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(await readFile(AXE, 'utf8'));
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
  return result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s), e.g. ${v.nodes[0].target.join(' ')}`);
}
