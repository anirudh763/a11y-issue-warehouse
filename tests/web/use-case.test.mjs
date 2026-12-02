// Acceptance walk of the main use case: from a fresh first load, find accessibility issues,
// narrow them, read one record, then share or export the same selection. Every screen on the
// way is crawled for console errors, failed requests, page overflow, axe violations, text
// that narrates the interface, controls that cannot do anything and broken table layout.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { axe, ctx, expected, expectedIds, open, start, stop } from './helpers.mjs';

before(start);
after(stop);

const NARRATION = [/counts update with your selections/i, /scrolls sideways/i, /click (here|the)/i];

async function crawl(page, label) {
  const report = await page.evaluate((patterns) => {
    const shown = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
    const text = document.body.innerText;
    const buttons = [...document.querySelectorAll('main button, main a.btn')].filter(shown);
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      narration: patterns.filter((p) => new RegExp(p, 'i').test(text)),
      unnamed: buttons.filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label'))).map((b) => b.outerHTML.slice(0, 80)),
      deadLinks: [...document.querySelectorAll('main a')].filter(shown).filter((a) => !a.getAttribute('href')).map((a) => a.textContent.trim()),
      h1: [...document.querySelectorAll('h1')].filter(shown).length,
    };
  }, NARRATION.map((r) => r.source));
  assert.ok(report.overflow <= 0, `${label}: page overflows by ${report.overflow}px`);
  assert.deepEqual(report.narration, [], `${label}: copy narrates the interface`);
  assert.deepEqual(report.unnamed, [], `${label}: unnamed controls`);
  assert.deepEqual(report.deadLinks, [], `${label}: links without a destination`);
  assert.equal(report.h1, 1, `${label}: one visible H1`);
  assert.deepEqual(await axe(page), [], `${label}: axe violations`);
  assert.deepEqual(page.errors, [], `${label}: console errors or failed requests`);
}

// A cell's text may wrap only at a space, slash or hyphen, never inside a word.
async function midWordBreaks(page, selector) {
  return page.$$eval(selector, (nodes) => nodes.flatMap((node) => {
    const textNode = [...node.childNodes].find((n) => n.nodeType === 3) || node.firstChild?.firstChild || node.firstChild;
    if (!textNode || textNode.nodeType !== 3) return [];
    const s = textNode.textContent; const range = document.createRange(); let lastTop = null; const out = [];
    for (let i = 0; i < s.length; i++) {
      range.setStart(textNode, i); range.setEnd(textNode, i + 1);
      const r = range.getClientRects()[0]; if (!r) continue;
      if (lastTop !== null && r.top > lastTop + 2 && !/[\s/-]/.test(s[i - 1]) && !/\s/.test(s[i])) out.push(`${s.slice(0, i)}|${s.slice(i)}`);
      lastTop = r.top;
    }
    return out;
  }));
}

async function headerCollisions(page) {
  return page.$$eval('#table thead th', (ths) => {
    // Measure the label glyphs, not the full-width sort buttons around them.
    const rects = ths.map((th) => {
      const walk = document.createTreeWalker(th, NodeFilter.SHOW_TEXT); let l = Infinity; let r = -Infinity;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(n);
        for (const box of range.getClientRects()) { l = Math.min(l, box.left); r = Math.max(r, box.right); }
      }
      return { t: th.textContent.trim(), l, r };
    }).filter((x) => x.r > x.l);
    const out = [];
    for (let i = 1; i < rects.length; i++) if (rects[i].l - rects[i - 1].r < 8) out.push(`${rects[i - 1].t} / ${rects[i].t}: ${Math.round(rects[i].l - rects[i - 1].r)}px apart`);
    return out;
  });
}

function trackRequests(page) {
  page.on('response', (r) => { if (r.status() >= 400) page.errors.push(`${r.status()} ${r.url()}`); });
}

for (const { width, scheme } of [{ width: 1440, scheme: 'light' }, { width: 390, scheme: 'light' }, { width: 1440, scheme: 'dark' }]) {
  test(`use case at ${width}px ${scheme}: first load to an exported answer`, async () => {
    const page = await open('/', { width, height: 900, scheme, setup: async (p) => {
      if (scheme === 'dark') await p.addInitScript(() => { try { localStorage.setItem('issue_warehouse_theme_v1', 'dark'); } catch {} });
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    } });
    trackRequests(page);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), scheme);
    await crawl(page, 'Overview');

    // One primary action leads to Browse.
    const primary = page.locator('#screen-overview .btn.primary');
    assert.equal(await primary.count(), 1);
    await primary.click();
    await page.waitForURL(/\/workbench$/);
    await crawl(page, 'Browse');

    // Find: title search returns exactly what the warehouse returns.
    await page.fill('#q', 'TalkBack');
    await page.waitForFunction(() => /match/.test(document.querySelector('#count').textContent));
    assert.match(await page.textContent('#count'), new RegExp(`^${expected('q=TalkBack')} accessibility issues match`));

    // Filter: open the panel and choose open issues.
    await page.click('#facets > summary');
    await page.getByRole('checkbox', { name: /^Open\b/ }).check();
    await page.waitForURL(/state=open/);
    const query = new URL(page.url()).search.slice(1);
    const n = expected(query);
    assert.ok(n > 0, 'the narrowed set is not empty');
    assert.match(await page.textContent('#count'), new RegExp(`^${n} accessibility issues? match`));
    await crawl(page, 'Browse, filtered');
    await page.click('#facets > summary');

    // Rows read cleanly: app names do not break inside words, headers do not collide.
    assert.deepEqual(await midWordBreaks(page, '#rows td.c-app span'), [], 'app names break inside a word');
    if (width >= 1000) assert.deepEqual(await headerCollisions(page), [], 'column headers collide');

    // Share: the copied link reopens this exact view.
    await page.click('#copy-link');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), page.url());

    // Open one record and read its evidence.
    const firstTitle = page.locator('#rows tr').first().locator('a[href^="/issue/"]');
    const title = (await firstTitle.textContent()).trim();
    await firstTitle.click();
    await page.waitForURL(/\/issue\//);
    await page.waitForSelector('#d-record:not([hidden])');
    assert.equal((await page.textContent('#d-title')).trim(), title);
    assert.match(await page.getAttribute('#d-link', 'href'), /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+$/);
    assert.ok((await page.locator('#d-why li').count()) > 0, 'selection evidence is shown');
    // The main action is about this issue; the export button says it exports the list.
    assert.deepEqual(await page.$$eval('#d-record .btn.primary', (b) => b.map((x) => x.id)), ['d-link']);
    assert.equal((await page.textContent('#issue-export')).trim(), 'Export the list');
    await crawl(page, 'Issue');

    // Export the same selection and check the file against the warehouse.
    await page.click('#issue-export');
    await page.waitForURL(/\/export\?/);
    await page.waitForFunction(() => !document.querySelector('#download-export').disabled);
    await crawl(page, 'Export');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-export')]);
    const csv = (await readFile(await download.path(), 'utf8')).trim().split('\n');
    assert.deepEqual(csv.slice(1).map((line) => line.split(',')[0]).sort(), expectedIds(query));
    await page.close();
  });
}

test('supporting screens: taxonomy rows align, SQL shows no spent controls, unknown paths explain themselves', async () => {
  const page = await open('/taxonomy', { width: 1440, height: 900 });
  trackRequests(page);
  await crawl(page, 'Taxonomy');
  const rows = await page.$$eval('#taxonomy-basis tr', (trs) => trs.map((tr) => {
    const [th, td] = tr.children; const a = th.querySelector('a').getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(td); const n = range.getBoundingClientRect();
    return { bgTh: getComputedStyle(th).backgroundColor, bgTd: getComputedStyle(td).backgroundColor, drift: Math.abs((a.top + a.bottom) / 2 - (n.top + n.bottom) / 2) };
  }));
  assert.ok(rows.length > 0);
  for (const row of rows) {
    assert.equal(row.bgTh, row.bgTd, 'row header and count share one background');
    assert.ok(row.drift <= 2, `count sits on the label's line (drift ${row.drift}px)`);
  }
  await page.click('#taxonomy-basis a >> nth=0');
  await page.waitForURL(/\/workbench\?category=/);
  assert.match(await page.textContent('#count'), new RegExp(`^${expected(new URL(page.url()).search.slice(1))} `));
  await page.close();

  const sql = await open('/sql', { width: 1440, height: 900 });
  trackRequests(sql);
  await sql.waitForFunction(() => !document.querySelector('#sql-run').disabled, null, { timeout: 30000 });
  assert.match(await sql.textContent('#sql-status'), /Hash matches manifest/);
  assert.equal(await sql.isVisible('#sql-retry'), false, 'Retry verification is hidden once verification passed');
  await sql.click('#sql-run');
  await sql.waitForFunction(() => /rows? shown/.test(document.querySelector('#sql-result-status').textContent), null, { timeout: 30000 });
  await crawl(sql, 'SQL');
  await sql.close();

  const response = await fetch(new URL('/no-such-page', ctx.base));
  assert.equal(response.status, 404);
  const body = await response.text();
  assert.match(body, /<h1[^>]*>Page not found<\/h1>/, 'unknown paths get a page, not an empty response');
  assert.match(body, /href="\/workbench"/, 'the not-found page leads back to Browse');
  const missing = await open('/', { width: 390, height: 844 });
  await missing.goto(new URL('/no-such-page', ctx.base).href);
  missing.errors.length = 0;
  assert.deepEqual(await axe(missing), []);
  assert.equal(await missing.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await missing.close();
});

test('App column: no app name breaks inside a word from 1116 to 1920px', async () => {
  // Rows stay stacked below 1200px and are a table from 1200px; names must stay whole either way.
  for (const width of [1116, 1150, 1199, 1200, 1250, 1366, 1399, 1400, 1440, 1920]) {
    const page = await open('/workbench?sample=all', { width, height: 900 });
    assert.equal(await page.$eval('#table thead', (t) => getComputedStyle(t).display), width < 1200 ? 'block' : 'table-header-group', `${width}px: layout`);
    const apps = await page.$$eval('#facet-app input', (i) => i.map((x) => x.value));
    assert.equal(apps.length, 15);
    const breaks = [];
    // Every row of one app renders the same label in the same column width, so one row per app covers all pages.
    for (const app of apps) {
      await page.goto(new URL(`/workbench?sample=all&app=${encodeURIComponent(app)}`, ctx.base).href);
      await page.waitForSelector('html[data-ready="true"]');
      await page.waitForSelector('#rows td.c-app span');
      breaks.push(...await midWordBreaks(page, '#rows tr:first-child td.c-app span'));
    }
    assert.deepEqual(breaks, [], `${width}px: app names break inside a word`);
    await page.close();
  }
});
