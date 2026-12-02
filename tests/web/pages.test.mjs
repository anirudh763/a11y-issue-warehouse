// Council pass on the pages other than Browse: SQL, issue detail, Help, Taxonomy/Export and the 404 page.
// Each test is a persona's real job or an edge case found on the live site (handbook/AUDIT.md).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { axe, ctx, DOCS, expected, expectedIds, open, start, stop } from './helpers.mjs';

const WEBKIT = process.env.PW_BROWSER === 'webkit';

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

  await runByKeyboard(page, 'SELECT repo, number FROM issues WHERE number < 0');
  assert.equal(await status(page), '0 rows. Columns: repo, number.', 'an empty result names its columns');
  assert.equal(await page.$$eval('#sql-table thead th', (ths) => ths.length), 2);
  assert.equal(await focused(page), 'sql-run', 'focus stays on Run after an empty result');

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

test('SQL: Cancel by keyboard stops a running query, says so, returns focus to Run, and the next query runs', async () => {
  // Same stand-in as the deadline test: a worker that never answers one marked query.
  const page = await open('/sql', {
    setup: (p) => p.context().route((url) => url.pathname.endsWith('/sql-worker.js') && !url.search, (route) => route.fulfill({
      contentType: 'text/javascript',
      body: "import './sql-worker.js?real';\nconst real = self.onmessage;\nself.onmessage = (e) => { if (e.data?.type === 'query' && String(e.data.sql).includes('hang_here')) return; return real(e); };\n",
    })),
  });
  await ready(page);
  await runByKeyboard(page, 'SELECT repo FROM issues LIMIT 1');
  await page.fill('#sql-query', 'SELECT repo AS hang_here FROM issues LIMIT 1');
  await page.focus('#sql-run');
  await page.keyboard.press('Enter');
  assert.equal(await status(page), 'Running query…');
  await page.focus('#sql-cancel');
  await page.keyboard.press('Enter');
  assert.equal(await status(page), 'Query cancelled. The worker was stopped; run again to create a new worker.');
  await ready(page);
  assert.equal(await focused(page), 'sql-run', 'focus returns to Run after Cancel, not to the page');
  await runByKeyboard(page, 'SELECT repo FROM issues LIMIT 2');
  assert.equal(await status(page), '2 rows shown (1 columns). At most 500 rows can be shown.');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SQL: copying a selected result gives its header and cells, tab-separated', async () => {
  const page = await open('/sql');
  // WebKit knows only clipboard-read.
  await page.context().grantPermissions(WEBKIT ? ['clipboard-read'] : ['clipboard-read', 'clipboard-write'], { origin: ctx.base });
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

// ---------- snapshot identity and exports ----------

const committed = async () => {
  const bytes = await readFile(path.join(DOCS, 'data/issues.json'));
  const manifest = JSON.parse(await readFile(path.join(DOCS, 'data/manifest.json'), 'utf8'));
  return { sha: createHash('sha256').update(bytes).digest('hex'), manifest, about: JSON.parse(bytes).about };
};

async function exportFile(page, format) {
  await page.selectOption('#export-format', format);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download-export')]);
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test('snapshot identity: Export, SQL and both download formats name the committed data file', async () => {
  const { sha, manifest, about } = await committed();
  assert.equal(manifest.sha256, sha, 'the committed manifest names the committed data file');
  const page = await open('/export');
  await page.waitForFunction(() => /^[0-9a-f]{64}$/.test(document.getElementById('manifest-hash').textContent));
  assert.equal(await page.textContent('#manifest-hash'), sha, 'Export shows the SHA-256 of the committed file');
  assert.equal((await page.textContent('[data-bind="snapshot-issues"]')).trim(), manifest.row_count.toLocaleString('en-US'));
  const json = JSON.parse((await exportFile(page, 'json')).text);
  assert.equal(json.snapshot.data_sha256, sha);
  assert.equal(json.snapshot.collected_at, about.collected_at);
  assert.equal(json.snapshot.collected_at, manifest.collected_at);
  const csv = (await exportFile(page, 'csv')).text.trim().split('\r\n');
  const header = csv[0].split(',');
  const shaCol = header.indexOf('data_sha256') >= 0 ? header.indexOf('data_sha256') : header.findIndex((h) => /sha/.test(h));
  assert.ok(shaCol >= 0, `the CSV has a SHA-256 column: ${header}`);
  assert.ok(csv.slice(1).every((line) => line.includes(`,${sha},`)), 'every CSV row names the committed file');
  await page.goto(new URL('/sql', ctx.base).href);
  await ready(page);
  assert.match(await page.textContent('#sql-status'), new RegExp(`^${manifest.row_count.toLocaleString('en-US')} rows; snapshot ${manifest.collected_at}\\. Hash matches manifest\\.$`));
  assert.match(await page.textContent('#sql-provenance'), new RegExp(`SHA-256 ${sha}; collected ${manifest.collected_at}`));
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('exports: CSV and JSON rows match the on-screen count and the SQL oracle, filtered and not', async () => {
  for (const query of ['', 'sample=all', 'app=signalapp%2FSignal-Android&state=open', 'q=zzqqxxnomatch']) {
    const n = expected(query);
    const page = await open(`/export${query ? `?${query}` : ''}`);
    assert.equal(await page.getAttribute('#manifest-count', 'data-count'), String(n), `${query}: the screen count is the oracle's`);
    assert.equal((await page.textContent('#manifest-count')).trim(), n.toLocaleString('en-US'));
    if (!n) {
      assert.equal(await page.isDisabled('#download-export'), true, 'nothing to download');
      assert.equal((await page.textContent('#manifest-status')).trim(), 'No matching issues. Change filters.');
      await page.close();
      continue;
    }
    const json = await exportFile(page, 'json');
    const m = JSON.parse(json.text);
    assert.equal(m.count, n, `${query}: JSON count`);
    assert.equal(m.issues.length, n, `${query}: JSON rows`);
    assert.deepEqual(m.issues.map((i) => i.id).sort(), expectedIds(query).sort(), `${query}: JSON ids are the oracle's`);
    assert.match(json.name, new RegExp(`-${n}\\.json$`));
    const csv = await exportFile(page, 'csv');
    assert.equal(csv.text.trimEnd().split('\r\n').length - 1, n, `${query}: CSV data rows`);
    assert.match(csv.name, new RegExp(`-${n}\\.csv$`));
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

// ---------- critical flows, keyboard only, at three widths, with axe ----------

// Press Tab until the focused element matches, as a keyboard-only user would. Safari's Tab skips
// buttons and links unless the user turns on "Press Tab to highlight each item"; Option+Tab reaches them.
async function tabTo(page, selector, max = 150) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(WEBKIT ? 'Alt+Tab' : 'Tab');
    if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) {
      const ring = await page.evaluate(() => { const c = getComputedStyle(document.activeElement); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 1) || c.boxShadow !== 'none'; });
      assert.ok(ring, `${selector} shows a focus ring`);
      return;
    }
  }
  assert.fail(`Tab never reached ${selector}`);
}

async function clean(page, label) {
  assert.deepEqual(await axe(page), [], `${label}: axe`);
  assert.equal(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), true, `${label}: no sideways scroll`);
}

for (const width of [320, 768, 1440]) {
  test(`${width}px keyboard only: SQL, issue, catalogue, Taxonomy, Help, Export and the 404 page`, async () => {
    const page = await open('/sql', { width, height: 900 });
    await ready(page);
    await tabTo(page, '#sql-query');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('SELECT repo, number FROM issues ORDER BY number LIMIT 3');
    await tabTo(page, '#sql-run');
    await page.keyboard.press('Enter');
    await settled(page);
    await ready(page);
    assert.equal(await status(page), '3 rows shown (2 columns). At most 500 rows can be shown.');
    assert.equal(await focused(page), 'sql-run');
    await clean(page, `${width} SQL`);

    await page.goto(new URL('/issue/AntennaPod/AntennaPod/7139', ctx.base).href);
    await page.waitForSelector('#d-record:not([hidden])');
    await tabTo(page, '#d-link');
    assert.equal(await page.getAttribute('#d-link', 'href'), 'https://github.com/AntennaPod/AntennaPod/issues/7139');
    await clean(page, `${width} issue`);

    await page.goto(new URL('/workbench', ctx.base).href);
    await page.waitForSelector('html[data-ready="true"]');
    await tabTo(page, '#q');
    await page.keyboard.type('TalkBack');
    await page.waitForFunction((n) => document.getElementById('count').textContent.startsWith(n), expected('q=TalkBack').toLocaleString('en-US'));
    await tabTo(page, '#rows .title-btn');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/issue\//);
    await page.waitForSelector('#d-record:not([hidden])');
    assert.equal(await focused(page), 'd-title', 'opening an issue moves focus to its heading');
    await clean(page, `${width} catalogue to issue`);

    await page.goto(new URL('/taxonomy', ctx.base).href);
    await page.waitForSelector('html[data-ready="true"]');
    await tabTo(page, '#taxonomy-sample');
    await page.selectOption('#taxonomy-sample', 'comparison'); // a native select: the keyboard opens the OS list, which Playwright cannot drive
    await page.waitForURL(/sample=comparison/);
    await clean(page, `${width} Taxonomy`);

    await page.goto(new URL('/help', ctx.base).href);
    await page.waitForSelector('html[data-ready="true"]');
    await tabTo(page, '.toc a[href="#pipeline"]');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.closest('#pipeline'));
    await clean(page, `${width} Help`);

    await page.goto(new URL('/export?app=signalapp%2FSignal-Android', ctx.base).href);
    await page.waitForSelector('html[data-ready="true"]');
    await tabTo(page, '#download-export');
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    const rows = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n').length - 1;
    assert.equal(rows, expected('app=signalapp%2FSignal-Android'), 'the keyboard download has the oracle count');
    await clean(page, `${width} Export`);

    await page.goto(new URL('/sqll', ctx.base).href);
    await tabTo(page, 'main a[href="/sql"]');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/sql$/);
    await page.waitForSelector('html[data-ready="true"]');
    await page.goBack();
    await page.waitForURL(/\/sqll$/);
    await clean(page, `${width} 404`);
    assert.deepEqual(page.errors.filter((e) => !/status of 404/.test(e)), [], 'no errors but the 404 itself');
    await page.close();
  });
}
