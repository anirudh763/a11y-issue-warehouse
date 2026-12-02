// Edge cases for the flows the use-case walk covers: odd input, old and unknown addresses,
// history in the middle of a task, a failing or slow network, and a 320px dark,
// reduced-motion, keyboard-only reader.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { axe, ctx, expected, open, start, stop } from './helpers.mjs';

before(start);
after(stop);

const countOf = async (page) => (await page.textContent('#count')).trim();
const countRe = (n) => new RegExp(`^${n.toLocaleString('en-US')} accessibility issues?( match the filters)?(, showing|$)`);

test('search input: empty, oversized, malformed and markup queries match the SQL oracle without errors', async () => {
  const page = await open('/workbench?q=TalkBack');
  await page.fill('#q', '');
  await page.waitForFunction(() => !/match/.test(document.querySelector('#count').textContent));
  assert.match(await countOf(page), countRe(expected('')));
  // The address follows the search box after a short debounce; an empty search leaves no q.
  await page.waitForURL((url) => !url.searchParams.has('q'));
  await page.close();

  const long = await open('/workbench?q=' + 'a'.repeat(500));
  assert.ok((await long.inputValue('#q')).length <= 200, 'the search box keeps its 200-character limit');
  assert.match(await countOf(long), countRe(0));
  assert.deepEqual(long.errors, []);
  await long.close();

  for (const raw of ['%E0%A4%A', '%25', encodeURIComponent('<script>alert(1)</script>')]) {
    const odd = await open('/workbench?q=' + raw);
    let dialogs = 0; odd.on('dialog', (d) => { dialogs++; d.dismiss(); });
    assert.match(await countOf(odd), countRe(expected('q=' + raw)), raw);
    assert.equal(await odd.locator('#rows script').count(), 0);
    assert.equal(dialogs, 0);
    assert.deepEqual(odd.errors, [], raw);
    await odd.close();
  }
});

test('unknown and old addresses: real 404 page for unknown paths, in-app answer for unknown records, legacy hash keeps its query', async () => {
  for (const path of ['/no-such-page', '/export/extra', '/issue/AntennaPod/AntennaPod/nope']) {
    const response = await fetch(new URL(path, ctx.base));
    assert.equal(response.status, 404, path);
    const html = await response.text();
    assert.match(html, /<h1[^>]*>Page not found<\/h1>/, path);
    assert.match(html, /<main\b/, path);
    assert.match(html, /href="\/workbench"/, path);
  }
  const missingData = await fetch(new URL('/data/missing.json', ctx.base));
  assert.equal(missingData.status, 404, 'a missing data file stays a 404');

  const issue = await open('/issue/AntennaPod/AntennaPod/999999999');
  assert.equal((await issue.textContent('#d-title')).trim(), 'Issue not found');
  assert.equal(await issue.getAttribute('#d-back', 'href'), '/workbench');
  await issue.close();

  const legacy = await open('/#/explore?q=TalkBack');
  assert.equal(new URL(legacy.url()).pathname, '/workbench');
  assert.equal(await legacy.inputValue('#q'), 'TalkBack');
  assert.match(await countOf(legacy), countRe(expected('q=TalkBack')));
  await legacy.close();
});

test('history mid-flow: reload, Back and Forward keep the filters and counts', async () => {
  const page = await open('/workbench?q=TalkBack');
  await page.click('#facets > summary');
  await page.getByRole('checkbox', { name: /^Open\b/ }).check();
  await page.waitForURL(/state=open/);
  const query = new URL(page.url()).search.slice(1);
  const n = expected(query);
  await page.click('#facets > summary');
  await page.locator('#rows tr').first().locator('a[href^="/issue/"]').click();
  await page.waitForURL(/\/issue\//);
  const issueUrl = page.url();
  await page.reload();
  await page.waitForSelector('html[data-ready="true"]');
  await page.waitForSelector('#d-record:not([hidden])');
  assert.equal(page.url(), issueUrl);
  await page.goBack();
  await page.waitForURL(/\/workbench\?/);
  assert.equal(await page.inputValue('#q'), 'TalkBack');
  assert.match(await countOf(page), countRe(n));
  await page.goForward();
  await page.waitForURL(issueUrl);
  await page.waitForSelector('#d-record:not([hidden])');
  await page.click('#issue-export');
  await page.waitForURL(/\/export\?/);
  await page.reload();
  await page.waitForSelector('html[data-ready="true"]');
  assert.equal(await page.getAttribute('#manifest-count', 'data-count'), String(n));
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('network: a failed data request blocks downloads with a stated reason; a slow one shows loading then the right count', async () => {
  for (const route of ['/workbench', '/export']) {
    const page = await open(route, { ready: 'error', setup: (p) => p.route('**/data/issues.json', (r) => r.abort()) });
    assert.match(await page.locator('[role="alert"]').first().textContent(), /load|unavailable|could not/i, route);
    assert.equal(await page.isDisabled('#download-export'), true, route);
    assert.equal(await page.isDisabled('#q'), true, route);
    await page.close();
  }

  const context = await ctx.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.route('**/data/issues.json', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto(new URL('/workbench?q=TalkBack', ctx.base).href);
  assert.match(await page.textContent('#count'), /Loading/);
  await page.waitForSelector('html[data-ready="true"]', { timeout: 15000 });
  assert.match(await page.textContent('#count'), countRe(expected('q=TalkBack')));
  await context.close();
});

test('320px, dark, reduced motion, keyboard only: skip link to a result, and a usable 404 page', async () => {
  const page = await open('/workbench?q=TalkBack', { width: 320, height: 640, scheme: 'dark', setup: async (p) => {
    await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await p.addInitScript(() => { try { localStorage.setItem('issue_warehouse_theme_v1', 'dark'); } catch {} });
  } });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'skip');
  await page.keyboard.press('Enter');
  let presses = 0;
  while (presses < 40 && !(await page.evaluate(() => !!document.activeElement.closest('#rows a[href^="/issue/"]')))) { await page.keyboard.press('Tab'); presses++; }
  assert.ok(presses < 40, 'a result title is reachable by Tab after the skip link');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/issue\//);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'd-title', 'focus lands on the record heading');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(await axe(page), []);
  await page.close();

  const missing = await open('/', { width: 320, height: 640, scheme: 'dark', setup: (p) => p.emulateMedia({ reducedMotion: 'reduce' }) });
  await missing.goto(new URL('/no-such-page', ctx.base).href);
  assert.equal(await missing.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(await axe(missing), []);
  await missing.keyboard.press('Tab');
  await missing.keyboard.press('Tab');
  assert.equal(await missing.evaluate(() => document.activeElement.getAttribute('href')), '/workbench', 'the second Tab reaches Browse issues');
  await missing.keyboard.press('Enter');
  await missing.waitForURL(/\/workbench$/);
  await missing.close();
});

test('SQL Retry verification: hidden while the check is pending and after it passes, shown after a tampered manifest', async () => {
  const { readFile } = await import('node:fs/promises');
  const { DOCS } = await import('./helpers.mjs');
  // The page is not ready until the manifest check settles, so drive this one by hand.
  let release;
  const gate = new Promise((ok) => { release = ok; });
  const context = await ctx.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pending = await context.newPage();
  await pending.route('**/data/manifest.json', async (route) => { await gate; await route.continue(); });
  const asked = pending.waitForRequest('**/data/manifest.json');
  await pending.goto(new URL('/sql', ctx.base).href);
  await asked;
  await pending.waitForSelector('#screen-sql:not([hidden])');
  assert.match(await pending.textContent('#sql-status'), /Checking the snapshot manifest/);
  assert.equal(await pending.isVisible('#sql-retry'), false, 'no Retry while the first check is still running');
  release();
  await pending.waitForFunction(() => /Hash matches manifest/.test(document.querySelector('#sql-status').textContent));
  assert.equal(await pending.isVisible('#sql-retry'), false, 'no Retry after the check passes');
  await context.close();

  const tampered = await open('/sql', { setup: (p) => p.route('**/data/manifest.json', async (route) => {
    const manifest = JSON.parse(await readFile(`${DOCS}/data/manifest.json`));
    manifest.sha256 = '0'.repeat(64);
    await route.fulfill({ json: manifest });
  }) });
  await tampered.waitForFunction(() => /verification failed|does not match|mismatch/i.test(document.querySelector('#sql-status').textContent));
  assert.equal(await tampered.isVisible('#sql-retry'), true, 'Retry appears after a failed check');
  await tampered.close();
});

test('a count of one reads in the singular on Export and Taxonomy', async () => {
  assert.equal(expected('q=23101'), 1);
  const page = await open('/export?q=23101');
  assert.equal((await page.textContent('#manifest-status')).trim(), '1 issue ready to download.');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download-export')]);
  assert.match((await page.textContent('#manifest-status')).trim(), new RegExp(`^Downloaded ${file.suggestedFilename().replace(/\./g, '\\.')} \\(1 issue\\)\\.$`));
  await page.close();
  const tax = await open('/taxonomy?q=23101');
  assert.match((await tax.textContent('#taxonomy-status')).trim(), /^1 issue · /);
  await tax.close();
});

test('apps that share a repository name are told apart in the App column', async () => {
  const query = 'app=duckduckgo%2FAndroid&app=home-assistant%2Fandroid&app=nextcloud%2Fandroid';
  for (const width of [390, 1000, 1440]) {
    const page = await open(`/workbench?${query}`, { width });
    const shown = new Map();
    for (const [repo, text] of await page.$$eval('#rows td.c-app span', (s) => s.map((x) => [x.title, x.textContent.trim()]))) {
      if (!shown.has(text)) shown.set(text, new Set());
      shown.get(text).add(repo);
    }
    for (const [text, repos] of shown) assert.equal(repos.size, 1, `${width}px: "${text}" stands for ${[...repos].join(', ')}`);
    assert.ok(shown.size >= 2, `${width}px: rows from more than one of the apps are on the first page`);
    await page.close();
  }
});
