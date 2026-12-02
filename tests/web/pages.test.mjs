// Council pass on the pages other than Browse: SQL, issue detail, Help, Taxonomy/Export and the 404 page.
// Each test is a persona's real job or an edge case found on the live site (handbook/AUDIT.md).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ctx, expected, open, start, stop } from './helpers.mjs';

before(start);
after(stop);

const ready = (page) => page.waitForFunction(() => !document.querySelector('#sql-run').disabled, null, { timeout: 90_000 });
const settled = (page) => page.waitForFunction(() => !/^(Running query…|Query changed)/.test(document.querySelector('#sql-result-status').textContent), null, { timeout: 70_000 });
const focused = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
const status = async (page) => (await page.textContent('#sql-result-status')).trim();

// Type a query, then press Enter on Run, as a keyboard user does.
async function runByKeyboard(page, sql) {
  await page.fill('#sql-query', sql);
  await page.focus('#sql-run');
  await page.keyboard.press('Enter');
  await settled(page);
  await ready(page);
}

test('SQL by keyboard: Run keeps focus after a result, an empty query and an invalid one', async () => {
  const page = await open('/sql');
  await ready(page);
  await runByKeyboard(page, 'SELECT sample, COUNT(*) AS n FROM issues GROUP BY sample ORDER BY n DESC');
  assert.equal(await status(page), '3 rows shown (2 columns). At most 500 rows can be shown.');
  // The numbers Help gives for each sample are the numbers SQL returns.
  const cells = await page.$$eval('#sql-table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  const help = await page.evaluate(() => document.getElementById('screen-methods').textContent.replace(/\s+/g, ' '));
  for (const [sample, n] of cells) assert.equal(Number(n), expected(`sample=${sample}`), `${sample} matches the oracle`);
  assert.match(help, new RegExp(`${Number(cells.find(([s]) => s === 'a11y')[1]).toLocaleString('en-US')} accessibility candidates`));
  assert.equal(await focused(page), 'sql-run', 'focus stays on Run after a result');

  await runByKeyboard(page, '   ');
  assert.equal(await status(page), 'Query must be 1–4,096 UTF-8 bytes.');
  assert.equal(await page.$$eval('#sql-table tbody tr', (trs) => trs.length), 0, 'an empty query clears the rows');
  assert.equal(await focused(page), 'sql-run', 'focus stays on Run after an empty query');

  await runByKeyboard(page, 'SELEC repo FROM issues');
  assert.equal(await status(page), 'Enter exactly one SELECT statement.');
  assert.equal(await page.$$eval('#sql-table tbody tr', (trs) => trs.length), 0);
  assert.ok(await page.$$eval('[data-sql-export]', (bs) => bs.every((b) => b.disabled)), 'nothing to export after an error');
  assert.equal(await focused(page), 'sql-run', 'focus stays on Run after an invalid query');

  // A preset keeps focus on itself too.
  await page.focus('[data-sql-preset]');
  await page.keyboard.press('Enter');
  await settled(page);
  await ready(page);
  assert.equal(await page.evaluate(() => document.activeElement.matches('[data-sql-preset]')), true, 'focus stays on the preset');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SQL: a very long result asks for a LIMIT; 500 rows show in full', async () => {
  const page = await open('/sql');
  await ready(page);
  await runByKeyboard(page, 'SELECT repo, number FROM issues');
  assert.equal(await status(page), 'Result exceeds 500 rows. Add a smaller LIMIT.');
  assert.equal(await page.$$eval('#sql-table tbody tr', (trs) => trs.length), 0);
  await runByKeyboard(page, 'SELECT repo, number FROM issues ORDER BY repo, number LIMIT 500');
  assert.equal(await page.$$eval('#sql-table tbody tr', (trs) => trs.length), 500);
  // Nothing was cut off, so the status must not say results "stop" at 500.
  assert.equal(await status(page), '500 rows shown (2 columns). At most 500 rows can be shown.');
  assert.equal(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SQL: a query past the deadline stops the worker, says so, keeps focus, and the next query runs', async () => {
  // The query grammar refuses every slow query the council tried, so a worker that never answers one marked query stands in.
  const page = await open('/sql', {
    setup: (p) => p.context().route((url) => url.pathname.endsWith('/sql-worker.js') && !url.search, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: "import './sql-worker.js?real';\nconst real = self.onmessage;\nself.onmessage = (e) => { if (e.data?.type === 'query' && String(e.data.sql).includes('hang_here')) return; return real(e); };\n",
    })),
  });
  await ready(page);
  await runByKeyboard(page, 'SELECT repo FROM issues LIMIT 1'); // a first run starts the engine; the deadline is then 12 seconds
  assert.equal(await status(page), '1 rows shown (1 columns). At most 500 rows can be shown.');
  await page.fill('#sql-query', 'SELECT repo AS hang_here FROM issues LIMIT 1');
  await page.focus('#sql-run');
  await page.keyboard.press('Enter');
  assert.equal(await status(page), 'Running query…');
  assert.equal(await page.isEnabled('#sql-cancel'), true, 'Cancel is offered while it runs');
  await page.waitForFunction(() => /deadline/.test(document.querySelector('#sql-result-status').textContent), null, { timeout: 20_000 });
  assert.equal(await status(page), 'The worker deadline expired. It was stopped; retry to start a fresh engine.');
  await ready(page);
  assert.equal(await focused(page), 'sql-run', 'focus returns to Run after the deadline');
  await runByKeyboard(page, 'SELECT repo FROM issues LIMIT 2');
  assert.equal(await status(page), '2 rows shown (1 columns). At most 500 rows can be shown.');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SQL: copying a selected result gives its header and cells, tab-separated', async () => {
  const page = await open('/sql');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ctx.base });
  await ready(page);
  await runByKeyboard(page, "SELECT sample, COUNT(*) AS n FROM issues GROUP BY sample ORDER BY sample");
  await page.evaluate(() => { const r = document.createRange(); r.selectNode(document.getElementById('sql-table')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await page.keyboard.press('ControlOrMeta+C');
  const text = (await page.evaluate(() => navigator.clipboard.readText())).trim().split('\n').map((l) => l.trim());
  assert.deepEqual(text, ['sample\tn', ...['a11y', 'comparison', 'excluded'].map((s) => `${s}\t${expected(`sample=${s}`)}`)]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('an issue id that does not exist: a named answer, no empty record, and a way back', async () => {
  const page = await open('/issue/AntennaPod/AntennaPod/999999999');
  assert.equal(await page.title(), 'Issue not found – Issue Warehouse');
  assert.equal((await page.textContent('#d-title')).trim(), 'Issue not found');
  assert.equal(await page.isVisible('#d-loading'), true);
  assert.equal((await page.textContent('#d-loading')).trim(), 'This issue is not in the published snapshot.');
  for (const id of ['#d-record', '#d-link', '#d-prev', '#d-next']) assert.equal(await page.isVisible(id), false, `${id} is not shown`);
  await page.click('#d-back');
  await page.waitForURL(/\/workbench/);
  assert.equal((await page.textContent('#h-explore')).trim(), 'Browse');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('back and forward across SQL, Help and an issue keep each page and the typed query', async () => {
  const page = await open('/sql');
  await ready(page);
  await runByKeyboard(page, 'SELECT repo, number FROM issues ORDER BY number LIMIT 3');
  await page.click('nav[aria-label="Main"] a[href="/help"]');
  await page.waitForURL(/\/help$/);
  await page.goto(new URL('/issue/AntennaPod/AntennaPod/7139', ctx.base).href);
  await page.waitForSelector('#d-record:not([hidden])');
  await page.goBack();
  await page.waitForURL(/\/help$/);
  assert.equal(await page.title(), 'Help – Issue Warehouse');
  await page.waitForSelector('#screen-methods:not([hidden])');
  await page.goBack();
  await page.waitForURL(/\/sql$/);
  await page.waitForSelector('#screen-sql:not([hidden])');
  assert.equal(await page.title(), 'SQL – Issue Warehouse');
  assert.equal(await page.inputValue('#sql-query'), 'SELECT repo, number FROM issues ORDER BY number LIMIT 3', 'the typed query is kept');
  await page.goForward();
  await page.waitForURL(/\/help$/);
  await page.waitForSelector('#screen-methods:not([hidden])');
  await page.goForward();
  await page.waitForURL(/\/issue\//);
  await page.waitForSelector('#d-record:not([hidden])');
  assert.match(await page.textContent('#d-title'), /\S/);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('a bad link: the 404 page and the in-app not-found screen lead to Browse, SQL, Help and Overview', async () => {
  const want = ['/', '/workbench', '/sql', '/help'];
  for (const path of ['/sqll', '/hepl', '/issue/x/y/0']) {
    const response = await fetch(new URL(path, ctx.base));
    assert.equal(response.status, 404, path);
    const html = await response.text();
    for (const href of want) assert.match(html, new RegExp(`<main[\\s\\S]*href="${href}"[\\s\\S]*</main>`), `${path} links to ${href} inside main`);
  }
  const page = await open('/app/not-found');
  await page.waitForSelector('#screen-notfound:not([hidden])');
  const hrefs = await page.$$eval('#screen-notfound a', (as) => as.map((a) => new URL(a.href).pathname));
  for (const href of want) assert.ok(hrefs.includes(href), `the not-found screen links to ${href}: ${hrefs}`);
  assert.deepEqual(page.errors, []);
  await page.close();
});
