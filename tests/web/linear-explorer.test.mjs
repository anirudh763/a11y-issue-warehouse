import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { axe, ctx, open, ROOT, start, stop } from './helpers.mjs';

before(start);
after(stop);

const NAV = new Map([
  ['/', 'Overview'],
  ['/workbench', 'Browse'],
  ['/taxonomy', 'Taxonomy'],
  ['/sql', 'SQL'],
  ['/export', 'Export'],
  ['/help', 'Help'],
]);
const ALIASES = [
  ['/#/', '/'], ['/#/overview', '/'], ['/#explorer', '/workbench'],
  ['/#/explore', '/workbench'], ['/#/workbench', '/workbench'],
  ['/#/browse', '/workbench'], ['/#results', '/workbench'], ['/#workspace', '/'], ['/#/index.html', '/'],
  ['/#/app', '/workbench'], ['/#/app/explore', '/workbench'],
  ['/#/sql', '/sql'], ['/#/app/sql', '/sql'],
  ['/#/taxonomy', '/taxonomy'], ['/#/manifest', '/export'],
  ['/#/export', '/export'], ['/#/app/manifest', '/export'], ['/#/reports', '/export'],
  ['/#/help', '/help'], ['/#/methods', '/help'], ['/#/app/methods', '/help'],
  ['/#/settings', '/help'], ['/#/login', '/help'], ['/#/signup', '/help'],
  ['/#/saved', '/help'], ['/#/profile', '/help'], ['/#/system', '/help'],
  ['/#/app/system', '/help'],
];
const LEGACY_PAGES = new Map([
  ['index.html', '/'], ['overview', '/'], ['workbench', '/workbench'], ['explore', '/workbench'],
  ['browse', '/workbench'], ['sql', '/sql'], ['taxonomy', '/taxonomy'], ['export', '/export'],
  ['manifest', '/export'], ['reports', '/export'], ['help', '/help'], ['methods', '/help'],
  ['settings', '/help'], ['login', '/help'], ['signup', '/help'], ['saved', '/help'], ['profile', '/help'],
]);
for (const [legacy, canonical] of LEGACY_PAGES) {
  ALIASES.push(['/' + legacy, canonical], ['/#/app/' + legacy, canonical], ['/app/' + legacy, canonical]);
}
for (const anchor of ['samples', 'about', 'leakage', 'pipeline', 'privacy', 'offline']) {
  ALIASES.push(['/#' + anchor, '/help']);
}
const visibleHeading = page => page.locator('main h1:visible');
const retiredControls = /\b(?:log[ -]?in|sign[ -]?up|create a local profile|create free account|server workspace|cloud sync|encrypted (?:portable )?backup|private issue import)\b/i;

async function verifyPublicPage(page, expectedHeading) {
  const heading = visibleHeading(page);
  assert.equal(await heading.count(), 1);
  assert.equal((await heading.textContent()).trim(), expectedHeading);
  // GitHub issue titles and labels are data, including labels such as "Login".
  const controls = await page.locator('a:visible, button:visible, summary:visible').evaluateAll(
    nodes => nodes.filter(node => !node.closest('#rows, #d-record, #taxonomy-labels, #manifest-rows'))
      .map(node => node.getAttribute('aria-label') || node.textContent.trim())
  );
  assert.doesNotMatch(controls.join('\n'), retiredControls);
  assert.doesNotMatch(await page.locator('body').innerText(), /server storage is unavailable/i);
  assert.equal(await page.locator('a[href*="github.io"]:visible').count(), 0);
  assert.deepEqual(page.errors, []);
}

async function verifyUsable(page, route) {
  switch (route) {
    case '/':
      assert.ok(await page.getByRole('link', { name: 'Browse issues', exact: true }).isVisible());
      break;
    case '/workbench':
      assert.equal(await page.locator('#rows a.title-btn').count(), 25);
      assert.ok(await page.locator('#q').isEnabled());
      break;
    case '/taxonomy':
      assert.ok(await page.locator('#taxonomy-basis tr[data-category]').count() > 0);
      break;
    case '/sql':
      assert.match(await page.locator('#sql-query').inputValue(), /\bSELECT\b/i);
      assert.ok(await page.locator('#sql-run').isEnabled());
      break;
    case '/export':
      assert.ok(Number(await page.locator('#manifest-count').getAttribute('data-count')) > 0);
      assert.ok(await page.locator('#download-export').isEnabled());
      break;
    case '/help':
      assert.ok(await page.locator('#pwa-prepare').isEnabled());
      break;
  }
}

test('public navigation and historical links use one usable path per destination', async () => {
  const home = await open('/');
  const nav = home.getByRole('navigation', { name: 'Main', exact: true });
  const links = await nav.getByRole('link').evaluateAll(nodes => nodes.map(node => new URL(node.href).pathname));
  assert.deepEqual([...new Set(links)].sort(), [...NAV.keys()].sort());
  assert.equal(links.length, NAV.size);
  assert.equal(await home.getByRole('link', { name: 'Browse issues', exact: true }).count(), 1);
  const result = await readFile(path.join(ROOT, 'results/02_days_to_close.csv'), 'utf8');
  const pooled = result.split('\n').filter(line => line.startsWith('(all repositories),'));
  const main = await home.locator('main').innerText();
  assert.match(main, /weak labels/i);
  for (const line of pooled) {
    const [, , count, median] = line.split(',');
    assert.ok(main.includes(Number(count).toLocaleString('en-US')), 'closed-issue denominator from committed results');
    assert.ok(main.includes(median), 'median from committed results');
  }
  await home.close();

  for (const [route, heading] of NAV) {
    const page = await open(route);
    try {
      await verifyPublicPage(page, heading);
      const response = await page.reload();
      assert.equal(response.status(), 200);
      await page.waitForSelector('html[data-ready=true]');
      await verifyPublicPage(page, heading);
      await verifyUsable(page, route);
    } finally { await page.close(); }
  }

  for (const [legacy, canonical] of ALIASES) {
    const page = await open(legacy);
    try {
      const current = new URL(page.url());
      assert.equal(current.pathname, canonical, legacy);
      assert.equal(current.hash, '', legacy);
      await verifyPublicPage(page, NAV.get(canonical));
    } finally { await page.close(); }
  }

  const legacyIssue = await open('/?issue=AntennaPod%2FAntennaPod%2F7139#/');
  assert.equal(new URL(legacyIssue.url()).pathname, '/issue/AntennaPod/AntennaPod/7139');
  assert.equal(new URL(legacyIssue.url()).searchParams.has('issue'), false);
  await legacyIssue.close();
  const legacyFilter = await open('/?q=focus#/');
  assert.equal(new URL(legacyFilter.url()).pathname, '/workbench');
  assert.equal(await legacyFilter.locator('#q').inputValue(), 'focus');
  await legacyFilter.close();

  const response = await fetch(new URL('/system', ctx.base));
  assert.equal(response.status, 404);
});

test('protected hosting can authorize same-origin public data requests', async () => {
  const context = await ctx.browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.addCookies([{ name: 'preview_session', value: 'example', url: ctx.base, httpOnly: true }]);
    const expected = new Set(['/data/issues.json', '/data/manifest.json', '/data/overview.json']);
    const authorized = new Set();
    await context.route(url => url.origin === new URL(ctx.base).origin && expected.has(url.pathname), async route => {
      const request = route.request();
      const cookie = (await request.allHeaders()).cookie;
      if (cookie !== 'preview_session=example') {
        await route.fulfill({ status: 401, body: 'Preview sign-in required' });
        return;
      }
      authorized.add(new URL(request.url()).pathname);
      await route.continue();
    });
    const page = await context.newPage();
    await page.goto(ctx.base);
    await page.waitForSelector('html[data-ready]', { timeout: 10000 });
    assert.equal(await page.locator('html').getAttribute('data-ready'), 'true');
    assert.deepEqual(authorized, expected);
    assert.ok(await page.locator('#overview-comparison').isVisible());
  } finally {
    await context.close();
  }
});

test('keyboard Browse, pagination, issue detail and verified filtered export', async () => {
  const page = await open('/', { width: 1440 });
  try {
    await page.getByRole('link', { name: 'Browse issues', exact: true }).press('Enter');
    await page.waitForURL('**/workbench');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'h-explore');
    assert.equal(await page.locator('#facets').getAttribute('open'), null);
    assert.equal(await page.locator('#rows tr').count(), 25);
    const firstBatch = await page.locator('#rows a.title-btn').allTextContents();
    await page.locator('#page-next').press('Enter');
    assert.equal(await page.locator('#rows tr').count(), 25);
    assert.notDeepEqual(await page.locator('#rows a.title-btn').allTextContents(), firstBatch);
    await page.locator('#page-prev').press('Enter');
    assert.deepEqual(await page.locator('#rows a.title-btn').allTextContents(), firstBatch);

    await page.locator('#q').fill('talkback');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('q') === 'talkback');
    const first = page.locator('#rows a.title-btn').first();
    const title = (await first.textContent()).trim();
    const detailPath = new URL(await first.getAttribute('href'), page.url()).pathname;
    await first.press('Enter');
    await page.waitForURL(url => url.pathname === detailPath);
    assert.match(detailPath, /^\/issue\/[^/]+\/[^/]+\/\d+$/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'd-title');
    await verifyPublicPage(page, title);
    await page.reload();
    await page.waitForSelector('html[data-ready=true]');
    await verifyPublicPage(page, title);
    await page.locator('#issue-export').press('Enter');
    await page.waitForURL(url => url.pathname === '/export');
    await verifyPublicPage(page, 'Export');
    assert.equal(new URL(page.url()).searchParams.get('q'), 'talkback');
    assert.equal(await page.locator('#export-preview').getAttribute('open'), null);
    assert.equal(await page.getByRole('button', { name: 'Download', exact: true }).count(), 1);
    await page.locator('#export-format').selectOption('json');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#download-export').press('Enter'),
    ]);
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.ok(exported.count > 0);
    assert.match(exported.snapshot.data_sha256, /^[\da-f]{64}$/);
    assert.ok(exported.issues.some(row => row.title === title));
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test('Help prepares the public pages and a filtered export works offline', async () => {
  const page = await open('/help');
  const context = page.context();
  try {
    assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), false);
    await page.locator('#pwa-prepare').press('Enter');
    await page.waitForFunction(() =>
      navigator.serviceWorker.controller && document.querySelector('#pwa-status').textContent === 'Offline copy ready.'
    );
    await context.setOffline(true);
    await page.goto(new URL('/issue/AntennaPod/AntennaPod/7139', ctx.base).href);
    await page.waitForSelector('html[data-ready=true]');
    await verifyPublicPage(page, 'Shownotes links hard to read on dynamic themes');
    await page.goto(new URL('/sql', ctx.base).href);
    await page.waitForSelector('html[data-ready=true]');
    await page.locator('#sql-query').fill('SELECT COUNT(*) AS n FROM issues');
    await page.locator('#sql-run').press('Enter');
    await page.waitForFunction(() => document.querySelector('#sql-table tbody td'));
    assert.match(await page.locator('#sql-table tbody td').textContent(), /^[1-9][\d,]*$/);
    await page.goto(new URL('/export?q=talkback', ctx.base).href);
    await page.waitForSelector('html[data-ready=true]');
    await page.locator('#export-format').selectOption('json');
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.locator('#download-export').press('Enter'),
    ]);
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.ok(exported.count > 0);
    assert.equal(new URLSearchParams(exported.filter.query).get('q'), 'talkback');
    assert.match(exported.snapshot.data_sha256, /^[\da-f]{64}$/);
  } finally {
    await context.setOffline(false);
    await page.close();
  }
});

test('legacy public theme and SQL draft preferences recover without running a query', async () => {
  const query = 'SELECT number FROM issues LIMIT 1';
  const page = await open('/sql', { setup: page => page.addInitScript(sql => {
    localStorage.setItem('warehouse-theme', 'dark');
    sessionStorage.setItem('warehouse-query-v1', sql);
  }, query) });
  try {
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.equal(await page.locator('#sql-query').inputValue(), query);
    assert.equal(await page.locator('#sql-table tbody tr').count(), 0);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test('returning from secondary pages keeps the in-tab Browse query and page', async () => {
  const page = await open('/workbench?q=talkback&page=2');
  try {
    const mainNav = page.getByRole('navigation', { name: 'Main', exact: true });
    for (const [path, label] of [['/help', 'Help'], ['/sql', 'SQL'], ['/', 'Overview']]) {
      await mainNav.getByRole('link', { name: label, exact: true }).press('Enter');
      await page.waitForURL(url => url.pathname === path);
      assert.equal(new URL(page.url()).search, '');
    }
    await page.getByRole('link', { name: 'Browse issues', exact: true }).press('Enter');
    await page.waitForURL(url => url.pathname === '/workbench');
    assert.equal(new URL(page.url()).searchParams.get('page'), '2');
    assert.equal(await page.locator('#q').inputValue(), 'talkback');
  } finally { await page.close(); }
});

for (const width of [320, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`public paths fit and pass axe at ${width}px in ${theme} mode`, async () => {
      const routes = [...NAV, ['/issue/AntennaPod/AntennaPod/7139', 'Shownotes links hard to read on dynamic themes']];
      for (const [route, heading] of routes) {
        const page = await open(route, {
          width,
          setup: theme === 'dark' ? p => p.addInitScript(() => localStorage.setItem('issue_warehouse_theme_v1', 'dark')) : undefined,
        });
        try {
          await verifyPublicPage(page, heading);
          assert.equal((await page.locator('html').getAttribute('data-theme')) || 'light', theme);
          const { height, fits } = await page.evaluate(() => ({
            height: document.documentElement.scrollHeight,
            fits: document.documentElement.scrollWidth <= innerWidth,
          }));
          assert.ok(fits, `${route} has no horizontal overflow`);
          if (width === 1440 && route === '/workbench') assert.ok(height < 2000, `Browse height ${height}`);
          if (width === 1440 && route === '/export') assert.ok(height < 1500, `Export height ${height}`);
          assert.deepEqual(await axe(page), [], route);
          if (route === '/' && width < 1000) {
            await page.locator('#menu-btn').press('Enter');
            const mobileRoutes = await page.locator('#menu-sheet[open] nav a').evaluateAll(
              nodes => nodes.map(node => new URL(node.href).pathname)
            );
            assert.deepEqual(mobileRoutes.sort(), [...NAV.keys()].sort());
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.activeElement.id === 'menu-btn');
          }
        } finally { await page.close(); }
      }
    });
  }
}
