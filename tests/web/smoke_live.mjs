// Smoke test of a hosted copy of docs/ (Vercel production, a preview, or `vercel dev`).
//   WAREHOUSE_LIVE_URL=https://a11y-issue-warehouse.vercel.app node --test tests/web/smoke_live.mjs
// Not part of the local gates: it needs the URL and network access. A protected preview
// can be reached by also setting VERCEL_BYPASS to its automation bypass secret, or the test
// can run against `node tests/web/vercel-mirror.mjs`, which serves docs/ per vercel.json.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = (process.env.WAREHOUSE_LIVE_URL || '').replace(/\/$/, '');
const BYPASS = process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : {};
let browser;

before(async () => {
  assert.ok(BASE, 'set WAREHOUSE_LIVE_URL');
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => browser?.close());

const get = (path) => fetch(BASE + path, { headers: BYPASS, redirect: 'manual' });

test('every canonical and legacy page path serves the explorer on a cold load', async () => {
  const pages = ['/', '/overview', '/workbench', '/export', '/taxonomy', '/sql', '/help',
    '/issue/AntennaPod/AntennaPod/7139', '/browse', '/methods', '/manifest', '/app/sql'];
  for (const path of pages) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type') || '', /^text\/html/, path);
    assert.match(await r.text(), /<title>[^<]*Issue Warehouse<\/title>/, path);
  }
});

test('unknown paths get the not-found page with a 404; missing assets and data stay 404', async () => {
  for (const path of ['/no-such-page', '/export/extra', '/issue/AntennaPod/AntennaPod/nope']) {
    const r = await get(path);
    assert.equal(r.status, 404, path);
    const html = await r.text();
    assert.match(html, /<h1[^>]*>Page not found<\/h1>/, path);
    assert.match(html, /href="\/workbench"/, path);
  }
  for (const path of ['/data/missing.json', '/missing.js', '/vendor/missing.wasm', '/api/unknown']) {
    assert.equal((await get(path)).status, 404, path);
  }
});

test('MIME types and security headers', async () => {
  const types = {
    '/vendor/duckdb-eh.wasm': /^application\/wasm/, '/data/issues.json': /^application\/json/,
    '/data/manifest.json': /^application\/json/, '/explorer.js': /javascript/, '/explorer.css': /^text\/css/,
    '/manifest.webmanifest': /manifest\+json|application\/json/, '/': /^text\/html/,
  };
  for (const [path, type] of Object.entries(types)) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type') || '', type, path);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer', path);
  }
});

for (const width of [390, 1440]) {
  test(`${width}px: search, filter, open a record and export with no console errors`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true, extraHTTPHeaders: BYPASS });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(BASE + '/');
    await page.waitForSelector('html[data-ready="true"]', { timeout: 30000 });
    await page.click('#screen-overview .btn.primary');
    await page.waitForURL(/\/workbench$/);
    await page.fill('#q', 'TalkBack');
    await page.waitForFunction(() => /match/.test(document.querySelector('#count').textContent));
    await page.click('#facets > summary');
    await page.getByRole('checkbox', { name: /^Open\b/ }).check();
    await page.waitForURL(/state=open/);
    const shown = Number((await page.textContent('#count')).match(/^[\d,]+/)[0].replace(/,/g, ''));
    assert.ok(shown > 0);
    await page.click('#facets > summary');
    await page.locator('#rows tr').first().locator('a[href^="/issue/"]').click();
    await page.waitForSelector('#d-record:not([hidden])');
    await page.click('#issue-export');
    await page.waitForFunction(() => !document.querySelector('#download-export').disabled, null, { timeout: 30000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-export')]);
    const rows = (await readFile(await download.path(), 'utf8')).trim().split('\n').length - 1;
    assert.equal(rows, shown, 'the CSV has the rows Browse counted');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
}
