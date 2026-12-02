import { createHash } from 'node:crypto';
// Root visual gate for the light rebuild (rebuild.md, "Root visual gate"): screens as hash
// paths, no page overflow at 320/768/1440, the mobile Menu sheet, focus on the H1 after a
// route change, Back/Forward and deep links, axe in light (default) and dark (opt-in), light
// by default under an OS dark preference, no console errors, CSP unchanged.
//
//   make load && make e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ctx, start, stop, open, axe, expected, DOCS } from './helpers.mjs';

before(start);
after(stop);

const SCREENS = [
  ['/', 'Overview'],
  ['/workbench', 'Browse'],
  ['/sql', 'SQL'],
  ['/export', 'Export'],
  ['/taxonomy', 'Taxonomy'],
  ['/help', 'Help'],
];

const h1 = (page) => page.evaluate(() => {
  const h = document.querySelector('main section[data-screen]:not([hidden]) h1');
  return h ? h.textContent.trim() : null;
});
const activeIsH1 = (page) => page.evaluate(() => document.activeElement && document.activeElement.tagName === 'H1' &&
  !document.activeElement.closest('[hidden]'));
// The dialog 'close' event (where the page returns focus) is dispatched as a task after
// close(); wait for it so the assertion reads focus after the handler has run.
const settleFocus = (page) => page.waitForFunction(() => document.activeElement.id === 'menu-btn', null, { timeout: 2000 }).catch(() => {});
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth);

for (const width of [320, 768, 1440]) {
  test(`no page-level horizontal overflow on every screen at ${width} px`, async () => {
    const page = await open('', { width, height: 900 });
    for (const [route, title] of SCREENS) {
      await page.goto(new URL(route, ctx.base).href);
      await page.waitForSelector('html[data-ready=true]');
      await page.waitForFunction((t) => document.querySelector('main section[data-screen]:not([hidden]) h1')?.textContent.trim() === t, title);
      assert.ok(await fits(page), `${route} fits at ${width} px (${await page.evaluate(() => document.scrollingElement.scrollWidth)})`);
      // Any table wider than its box scrolls inside a labelled, focusable region.
      const loose = await page.$$eval('main section[data-screen]:not([hidden]) table', (ts) => ts.filter((t) => {
        const wrap = t.closest('[role="region"][aria-label][tabindex="0"]');
        return !wrap;
      }).length);
      assert.equal(loose, 0, `${route}: every table sits in a labelled scroll region`);
    }
    await page.close();
  });
}

test('each screen has its own route, title and H1; nav marks the current item', async () => {
  const page = await open();
  assert.equal(await h1(page), 'Browse', 'Explicit catalogue entry shows Browse');
  const nav = page.getByRole('navigation', { name: 'Main', exact: true });
  for (const [route, title] of SCREENS) {
    const link = nav.getByRole('link', { name: title, exact: true });
    await link.press('Enter');
    await page.waitForFunction((t) => document.querySelector('main section[data-screen]:not([hidden]) h1')?.textContent.trim() === t, title);
    assert.equal(new URL(page.url()).pathname, route);
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.title(), `${title} – Issue Warehouse`);
    assert.equal(await link.getAttribute('aria-current'), 'page');
    assert.equal(await nav.locator('a[aria-current="page"]').count(), 1);
    assert.equal(await page.$$eval('main section[data-screen]:not([hidden])', (s) => s.length), 1, 'only one screen is shown');
    assert.ok(await activeIsH1(page), `focus is on the H1 after going to ${route}`);
    assert.match(await page.locator('.crumbs').innerText(), new RegExp(`Issue Warehouse\\s*/\\s*${title}`));
  }
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Explore lists actual candidate rows from all of the data, not an excerpt', async () => {
  const page = await open('#/explore');
  const n = expected('');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), n);
  assert.equal(await page.textContent('#summary-candidates'), n.toLocaleString('en-US'));
  assert.equal(await page.textContent('#summary-apps'), '15');
  const first = await page.$$eval('#rows tr', (rows) => rows.slice(0, 5).map((r) => r.textContent));
  for (const t of first) assert.match(t, /#\d+/, 'each row shows its issue number');
  const evidence = await page.$$eval('#rows td.c-evidence', (c) => c.map((x) => x.textContent.trim()));
  assert.ok(evidence.length === 25 && evidence.every((e) => /Label|Keyword|Comparison/.test(e)), 'every row says why it was included');
  const links = await page.$$eval('#rows a.gh-link', (a) => a.map((x) => x.href));
  assert.equal(links.length, 25);
  assert.ok(links.every((h) => /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+$/.test(h)));
  await page.close();
});

for (const width of [375, 768]) {
  test(`Menu sheet at ${width} px: opens, keeps focus inside, Escape closes and returns focus`, async () => {
    const page = await open('', { width, height: 800 });
    assert.equal(await page.isVisible('#rail'), false, 'no permanent rail');
    const menu = page.getByRole('button', { name: 'Menu', exact: true });
    assert.ok(await menu.isVisible());
    const box = await menu.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, 'Menu is a 44 px target');
    await menu.click();
    await page.waitForSelector('#menu-sheet[open]');
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => !!document.activeElement.closest('#menu-sheet')), 'focus stays in the sheet');
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#menu-sheet').open);
    await settleFocus(page);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'menu-btn', 'keyboard path');
    // Pointer path: the sheet was opened while focus was elsewhere (a tap does not focus the
    // button on every platform), so the browser's own dialog focus restore would go back to
    // the H1. The page's close handler must still put focus on Menu.
    await page.evaluate(() => { document.querySelector('#h-explore').focus(); document.querySelector('#menu-btn').click(); });
    await page.waitForSelector('#menu-sheet[open]');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#menu-sheet').open);
    await settleFocus(page);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'menu-btn', 'pointer path: returned by the close handler');
    // The Close menu button takes the same path.
    await page.evaluate(() => { document.querySelector('#h-explore').focus(); document.querySelector('#menu-btn').click(); });
    await page.click('#menu-close');
    await page.waitForFunction(() => !document.querySelector('#menu-sheet').open);
    await settleFocus(page);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'menu-btn', 'Close menu returns focus');
    // choosing a destination closes the sheet and lands on that screen's H1
    await menu.click();
    await page.click('#menu-sheet a[href="/export"]');
    await page.waitForFunction(() => !document.querySelector('#menu-sheet').open);
    assert.equal(await h1(page), 'Export');
    assert.ok(await activeIsH1(page));
    await page.close();
  });
}

test('Back/Forward restore the screen and its filters; deep links load directly', async () => {
  const page = await open('?q=talkback&state=open#/explore');
  assert.equal(await page.inputValue('#q'), 'talkback');
  const n = expected('q=talkback&state=open');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), n);
  await page.click('#to-manifest');
  await page.waitForURL(url => url.pathname === '/export');
  assert.equal(await page.$eval('#manifest-count', (c) => Number(c.dataset.count)), n, 'manifest uses the Explore filters');
  await page.goBack();
  await page.waitForURL(url => url.pathname === '/workbench');
  assert.equal(await h1(page), 'Browse');
  assert.equal(await page.inputValue('#q'), 'talkback');
  assert.ok(await page.isChecked('#facet-state input[value="open"]'));
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), n);
  await page.goForward();
  await page.waitForURL(url => url.pathname === '/export');
  assert.equal(await h1(page), 'Export');
  await page.close();
  const deep = await open('?app=AntennaPod/AntennaPod#/manifest');
  assert.equal(await h1(deep), 'Export');
  assert.equal(await deep.$eval('#manifest-count', (c) => Number(c.dataset.count)), expected('app=AntennaPod/AntennaPod'));
  await deep.close();
});

test('old links keep working and unknown routes get a Not found screen', async () => {
  for (const [old, title, route] of [['#about', 'Help', '/help'], ['#leakage', 'Help', '/help'],
    ['#explorer', 'Browse', '/workbench'], ['/?state=open', 'Browse', '/workbench']]) {
    const page = await open(old);
    assert.equal(await h1(page), title, old);
    if (old === '/?state=open') { assert.ok(await page.isChecked('#facet-state input[value="open"]')); assert.equal(Number(await page.locator('#count').getAttribute('data-count')), expected('state=open')); }
    assert.equal(new URL(page.url()).pathname, route);
    await page.close();
  }
  const about = await open('#about');
  assert.ok(await about.evaluate(() => { const r = document.getElementById('about').getBoundingClientRect(); return r.top < innerHeight; }), '#about scrolls to that section');
  await about.close();
  const page = await open('#/nope');
  assert.equal(await h1(page), 'Page not found');
  assert.equal(await page.title(), 'Page not found – Issue Warehouse');
  await page.click('main section[data-screen="notfound"] a[href="/workbench"]');
  await page.waitForURL(url => url.pathname === '/workbench');
  assert.equal(await h1(page), 'Browse');
  await page.close();
});

test('light by default even when the OS prefers dark; dark only by explicit choice, remembered', async () => {
  const page = await open('', { scheme: 'dark' });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await bg(), 'rgb(246, 248, 248)', 'cool alabaster catalogue canvas under OS dark');
  assert.notEqual(await page.getAttribute('html', 'data-theme'), 'dark');
  const toggle = page.locator('#rail .theme-toggle');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await toggle.click();
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.notEqual(await bg(), 'rgb(246, 248, 248)');
  await page.reload();
  await page.waitForSelector('html[data-ready="true"]');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark', 'choice is remembered');
  await page.close();
  // storage that throws (privacy mode) still gives a working light page
  const blocked = await open('', { setup: (p) => p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); }) });
  assert.equal(await blocked.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(246, 248, 248)');
  await blocked.click('#rail .theme-toggle');
  assert.equal(await blocked.getAttribute('html', 'data-theme'), 'dark');
  assert.deepEqual(blocked.errors, []);
  await blocked.close();
});

for (const theme of ['light', 'dark']) {
  for (const width of [1280, 320]) {
    test(`axe-core 0 violations on every screen, ${theme}, ${width} px`, async () => {
      const page = await open('', { width, setup: theme === 'dark' ? (p) => p.addInitScript(() => { try { localStorage.setItem('issue_warehouse_theme_v1', 'dark'); } catch {} }) : undefined });
      assert.equal(await page.getAttribute('html', 'data-theme'), theme === 'dark' ? 'dark' : 'light');
      for (const [route, title] of [...SCREENS, ['/#/nope', 'Page not found']]) {
        await page.goto(new URL(route, ctx.base).href);
        await page.waitForSelector('html[data-ready=true]');
        await page.waitForFunction((t) => document.querySelector('main section[data-screen]:not([hidden]) h1')?.textContent.trim() === t, title);
        assert.deepEqual(await axe(page), [], `${route} ${theme} ${width}`);
      }
      if (width === 320) {
        await page.click('#menu-btn');
        await page.waitForSelector('#menu-sheet[open]');
        assert.deepEqual(await axe(page), [], `menu sheet ${theme}`);
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }
}

test('CSP limits browser assets and permits only local DuckDB WebAssembly', async () => {
  const html = await readFile(path.join(DOCS, 'index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const metadata=html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const digest=createHash('sha256').update(metadata).digest('base64');
  assert.equal(csp, "default-src 'none'; script-src 'self' 'sha256-"+digest+"' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' https://api.github.com; manifest-src 'self'; base-uri 'none'; form-action 'none'");
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'no inline scripts');
  assert.doesNotMatch(html, /prefers-color-scheme/);
  for (const css of ['ui.css', 'explorer.css']) {
    assert.doesNotMatch(await readFile(path.join(DOCS, css), 'utf8'), /prefers-color-scheme/, `${css} has no automatic dark switch`);
  }
  const page = await open('#/methods');
  assert.deepEqual(page.errors, []);
  assert.ok(ctx.base);
  await page.close();
});

test('free launch has no research service solicitation', async () => {
  const page = await open('#/methods');
  assert.equal(await page.locator('#bench-dialog, #bench-open').count(), 0);
  assert.match(await page.textContent('#screen-methods'), /Titles belong to their GitHub authors/);
  await page.close();
});

// Signature pattern (addendum): faceted catalogue with an issues-over-time strip that filters by
// year, is keyboard operable and has a table alternative with the same numbers.
test('issues-over-time strip: live counts, keyboard toggles the year filter, table alternative agrees', async () => {
  const page = await open('?app=AntennaPod/AntennaPod');
  if (await page.getAttribute('#facets', 'open') === null) await page.click('#facets > summary');
  if(await page.locator('#cohort-options').isVisible())await page.locator('#cohort-options > summary').click();if(await page.locator('#cohort-timeline').isVisible())await page.locator('#cohort-timeline > summary').click();
  assert.ok(await page.$('#timeline[role="region"][aria-label]'), 'strip is a labelled region');
  const bars = await page.$$eval('#timeline button[data-year]', (b) => b.map((x) => ({ year: x.dataset.year, n: Number(x.dataset.count), pressed: x.getAttribute('aria-pressed'), name: x.textContent.replace(/\s+/g, ' ').trim() })));
  assert.ok(bars.length >= 10, `one bar per year (${bars.length})`);
  for (const b of bars) {
    assert.equal(b.n, expected(`app=AntennaPod/AntennaPod&year=${b.year}`), `bar ${b.year} count is live for the app filter`);
    assert.equal(b.pressed, 'false');
    assert.match(b.name, new RegExp(`${b.year}.*${b.n}`));
  }
  const busy = bars.filter((b) => b.n > 0).sort((a, b) => b.n - a.n)[0];
  await page.focus(`#timeline button[data-year="${busy.year}"]`);
  await page.keyboard.press('Enter');
  await page.waitForFunction((y) => new URLSearchParams(location.search).getAll('year').includes(y), busy.year);
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), busy.n);
  assert.equal(await page.getAttribute(`#timeline button[data-year="${busy.year}"]`, 'aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.year), busy.year, 'focus stays on the bar');
  assert.match(await page.textContent('#chips'), new RegExp(`Year opened: ${busy.year}`));
  // table alternative, same numbers
  await page.click('#timeline-alt > summary');
  const rows = await page.$$eval('#timeline-table tbody tr', (r) => r.map((x) => [x.cells[0].textContent.trim(), Number(x.cells[1].textContent.replace(/\D/g, ''))]));
  assert.deepEqual(rows, bars.map((b) => [b.year, b.n]));
  await page.keyboard.press('Shift+Tab'); // back toward the strip; Space on the bar clears it again
  await page.focus(`#timeline button[data-year="${busy.year}"]`);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('year'));
  for (const sel of ['#timeline button[data-year]']) {
    const box = await page.locator(sel).first().boundingBox();
    assert.ok(box.height >= 44 && box.width >= 24, 'bar target is at least 24 wide and 44 tall');
  }
  assert.deepEqual(await axe(page), []);
  await page.close();
});

test('research catalogue: wrapping facets with live counts precede full-width records', async () => {
  const page = await open('', { width: 1440 });
  const [facets, results] = await page.evaluate(() => ['#facets', '#results'].map((s) => document.querySelector(s).getBoundingClientRect()));
  assert.ok(facets.bottom <= results.top && Math.abs(facets.width - results.width) < 2, 'facets form a band above full-width records');
  assert.equal(await page.getAttribute('#facets', 'open'), null, 'filters begin collapsed on desktop');
  await page.click('#facets > summary');
  const groups = await page.$$eval('#facet-list fieldset', (list) => list.map((x) => x.getBoundingClientRect().top));
  assert.equal(new Set(groups).size, 1, 'facet groups share a horizontal band on desktop');
  const firstRecordBottom = await page.$eval('#rows tr:first-child', (row) => row.getBoundingClientRect().bottom);
  assert.ok(firstRecordBottom <= 900, `a complete real record fits inside a 900 px desktop viewport (bottom ${firstRecordBottom})`);
  for (const selector of ['#facet-app .facet-options', '#facet-label .facet-options']) {
    const region = page.locator(selector);
    // A ResizeObserver marks a scrolling list one frame after the panel opens.
    await page.waitForSelector(`${selector}[tabindex]`);
    assert.equal(await region.getAttribute('tabindex'), '0');
    assert.match(await region.getAttribute('aria-label'), /scroll for more/);
    await region.focus();
    await page.keyboard.press('End');
    await page.waitForFunction((s) => document.querySelector(s).scrollTop > 0, selector);
    assert.ok(await region.evaluate((el) => el.scrollTop) > 0, `${selector} scrolls by keyboard`);
  }
  const counts = await page.$$eval('#facet-state .facet-row', (r) => r.map((x) => [x.querySelector('input').value, Number(x.querySelector('.f-count').textContent.replace(/\D/g, ''))]));
  for (const [v, n] of counts) assert.equal(n, expected(`state=${v}`));
  await page.close();
});

test('phone facets: expand, select, collapse and Back preserve visible filters and counts', async () => {
  const page = await open('', { width: 320, height: 900 });
  assert.equal(await page.getAttribute('#facets', 'open'), null);
  const summary = await page.locator('#facets > summary').boundingBox();
  assert.ok(summary.height >= 44 && summary.width >= 44);
  assert.ok(await page.$eval('#rows tr:first-child', (row) => row.getBoundingClientRect().top) < 1800, 'records are within two phone viewports with facets closed');
  await page.click('#facets > summary');
  await page.check('#facet-app input[value="AntennaPod/AntennaPod"]');
  await page.check('#facet-state input[value="open"]');
  await page.click('#facets > summary');
  assert.equal(await page.getAttribute('#facets', 'open'), null);
  assert.equal(await page.textContent('#facet-summary'), '2 active');
  assert.match(await page.textContent('#chips'), /App: AntennaPod\/AntennaPod/);
  assert.match(await page.textContent('#chips'), /State: Open/);
  assert.equal(await page.isVisible('#clear'), true);
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), expected('app=AntennaPod/AntennaPod&state=open'));
  await page.goBack();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('state'));
  assert.equal(await page.textContent('#facet-summary'), '1 active');
  assert.equal(await page.getAttribute('#facets', 'open'), null);
  await page.click('#facets > summary');
  assert.equal(await page.isChecked('#facet-app input[value="AntennaPod/AntennaPod"]'), true);
  assert.equal(await page.isChecked('#facet-state input[value="open"]'), false);
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), expected('app=AntennaPod/AntennaPod'));
  await page.click('#clear');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), expected(''));
  await page.close();
});

test('in-app Back/Forward revert and reapply a filter change (checkbox and count)', async () => {
  const page = await open('#/explore');
  const all = expected('');
  const open_ = expected('state=open');
  const box = '#facet-state input[value="open"]';
  await page.click('#facets > summary');
  assert.equal(await page.isChecked(box), false);
  await page.check(box);
  await page.waitForFunction(() => new URLSearchParams(location.search).get('state') === 'open');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), open_);
  await page.goBack();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('state'));
  await page.waitForFunction((n) => document.querySelector('#count').dataset.count === String(n), all, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.isChecked(box), false, 'Back unchecks the filter');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), all, 'Back restores the count');
  assert.equal(await page.$eval('#timeline button[data-year="2020"]', (b) => Number(b.dataset.count)), expected('year=2020'), 'Back restores the strip counts');
  await page.goForward();
  await page.waitForFunction(() => new URLSearchParams(location.search).get('state') === 'open');
  await page.waitForFunction((n) => document.querySelector('#count').dataset.count === String(n), open_, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.isChecked(box), true, 'Forward checks it again');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), open_, 'Forward restores the filtered count');
  // and a year chosen in the strip goes the same way
  if (await page.locator('#cohort-timeline > summary').isVisible()) await page.locator('#cohort-timeline > summary').click();
  await page.click('#timeline button[data-year="2020"]');
  await page.waitForFunction(() => new URLSearchParams(location.search).get('year') === '2020');
  await page.goBack();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has('year'));
  await page.waitForFunction(() => document.querySelector('#timeline button[data-year="2020"]').getAttribute('aria-pressed') === 'false', null, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.getAttribute('#timeline button[data-year="2020"]', 'aria-pressed'), 'false');
  assert.equal(await page.$eval('#count', (c) => Number(c.dataset.count)), open_);
  await page.close();
});

// Every interactive target on Explore and Sample manifest is at least 44 x 44 CSS px, except
// links inside running text (WCAG 2.5.8 inline exception). Checkboxes and radios count their
// whole clickable row (input + label).
const TARGETS = ['button', 'select', 'input[type="search"]', 'summary', '.nav a', '.crumbs a', '.rail-foot a',
  '.gh-link', '#to-manifest', '.facet-row', '.chip', '.toc a'].join(',');
for (const width of [320, 1440]) {
  test(`44 px targets on Explore and Sample manifest at ${width} px`, async () => {
    const page = await open('?q=talkback#/explore', { width, height: 900 });
    if ((await page.getAttribute('#facets', 'open')) === null) await page.click('#facets > summary');
    await page.click('#timeline-alt > summary');
    for (const route of ['/workbench', '/export']) {
      if (route === '/export') {
        await page.goto(new URL('/export?q=talkback', ctx.base).href);
        await page.waitForSelector('html[data-ready=true]');
        for (const selector of ['#export-format', '#download-export', '#export-preview > summary']) {
          assert.ok(await page.locator(selector).isVisible(), selector);
        }
      }
      const small = await page.$$eval(TARGETS, (els) => els.filter((e) => {
        if (e.closest('[hidden]') || e.closest('dialog:not([open])') || e.classList.contains('sr-only')) return false;
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) return false; // not rendered (e.g. the rail at 320 px)
        return r.width < 44 || r.height < 44;
      }).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${e.className} "${e.textContent.trim().slice(0, 30)}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
      const counted = await page.$$eval(TARGETS, (els) => els.filter((e) => e.getBoundingClientRect().width > 0).length);
      if (route === '/workbench') assert.ok(counted > 20, `${route}: measured ${counted} targets`);
      assert.deepEqual(small, [], `${route} at ${width} px`);
    }
    await page.close();
  });
}

// The issues table stacks its rows when the results column is too narrow for seven columns,
// so the region does not scroll sideways at common desktop widths; if it ever does scroll,
// the "scrolls sideways" hint is shown.
for (const width of [1000, 1250, 1300, 1440, 1920]) {
  test(`issues table at ${width} px: no sideways scroll in its region, hint only when it scrolls`, async () => {
    const page = await open('#/explore', { width, height: 900 });
    const [sw, cw] = await page.$eval('#results .table-wrap', (w) => [w.scrollWidth, w.clientWidth]);
    const hint = await page.isVisible('#scroll-hint');
    if ([1000, 1250, 1440].includes(width)) assert.ok(sw <= cw, `table fits its region at ${width} (${sw} <= ${cw})`);
    assert.equal(hint, sw > cw + 1, 'hint visible exactly when the table scrolls');
    assert.ok(await fits(page));
    await page.close();
  });
}

test('document semantics (anti-slop R-39): landmarks, one visible H1, lang, no zoom lock', async () => {
  const page = await open('#/explore');
  const info = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    landmarks: ['header', 'nav', 'main', 'footer'].map((t) => document.querySelectorAll(t).length > 0),
    h1: [...document.querySelectorAll('h1')].filter((h) => h.offsetParent !== null).length,
    viewport: document.querySelector('meta[name="viewport"]').content,
    pointer: getComputedStyle(document.querySelector('#facet-list label')).cursor,
  }));
  assert.equal(info.lang, 'en');
  assert.deepEqual(info.landmarks, [true, true, true, true]);
  assert.equal(info.h1, 1);
  assert.doesNotMatch(info.viewport, /user-scalable=no|maximum-scale=1/);
  assert.equal(info.pointer, 'pointer');
  await page.close();
});

test('phone toolbar: Sort and Copy link share one row so the first record sits higher', async () => {
  // Stacked, the first record started at 802px (390) and 826px (320); side by side it is about 730 and 754.
  for (const [width, height, firstTop] of [[390, 844, 740], [320, 740, 764]]) {
    const page = await open('/workbench', { width, height });
    const [sort, copy] = await Promise.all(['#sort', '#copy-link'].map((s) => page.locator(s).boundingBox()));
    assert.ok(Math.abs(sort.y + sort.height - (copy.y + copy.height)) < 2 && copy.x >= sort.x + sort.width, `${width}px: Sort and Copy link sit side by side`);
    for (const box of [sort, copy]) assert.ok(box.height >= 44 && box.width >= 44, `${width}px: 44px targets`);
    const top = await page.$eval('#rows tr:first-child', (r) => r.getBoundingClientRect().top);
    assert.ok(top <= firstTop, `${width}px: first record starts at ${top}, want <= ${firstTop}`);
    // The longest sort choice still fits its box.
    const clipped = await page.$eval('#sort', (s) => {
      const cs = getComputedStyle(s); const c = document.createElement('canvas').getContext('2d'); c.font = cs.font;
      const room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 20; // 20px for the arrow
      return [...s.options].filter((o) => c.measureText(o.text).width > room).map((o) => o.text);
    });
    assert.deepEqual(clipped, [], `${width}px: sort choices fit`);
    // The empty copy status stays rendered, so screen readers announce it when text arrives.
    assert.deepEqual(await page.$eval('#copy-status', (el) => [getComputedStyle(el).display === 'none', getComputedStyle(el).visibility, el.getAttribute('role')]), [false, 'visible', 'status'], `${width}px: live region stays in the tree`);
    await page.click('#copy-link');
    await page.waitForFunction(() => document.querySelector('#copy-status').textContent.trim());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${width}px: no sideways scroll after copying`);
    await page.close();
  }
});

test('facet lists: phones and tablets show every option; desktop shows at least four apps before scrolling', async () => {
  for (const width of [390, 768]) {
    const page = await open('/workbench', { width, height: 844 });
    await page.click('#facets > summary');
    for (const key of ['app', 'category', 'label']) {
      const list = page.locator(`#facet-${key} .facet-options`);
      const [scroll, client] = await list.evaluate((el) => [el.scrollHeight, el.clientHeight]);
      assert.ok(scroll <= client + 1, `${width}px ${key}: every option is visible without an inner scroll (${scroll} > ${client})`);
      // A list that does not scroll is not a tab stop and does not claim to scroll.
      assert.equal(await list.getAttribute('tabindex'), null, `${width}px ${key}: no dead tab stop`);
      assert.equal(await list.getAttribute('aria-label'), null, `${width}px ${key}: no "scroll for more" name`);
    }
    assert.equal(await page.locator('#facet-app .facet-row').count(), 15);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.close();
  }
  const page = await open('/workbench', { width: 1440 });
  await page.click('#facets > summary');
  const appsVisible = () => page.$eval('#facet-app .facet-options', (list) => {
    const box = list.getBoundingClientRect();
    return [...list.querySelectorAll('.facet-row')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= box.top - 1 && b.bottom <= box.bottom + 1; }).length;
  });
  const visible = await appsVisible();
  // A list that scrolls shows a rule above and below, so the cut-off is visible.
  await page.waitForSelector('#facet-app .facet-options[tabindex]');
  for (const scheme of ['light', 'dark']) {
    await page.evaluate((s) => { document.documentElement.dataset.theme = s; }, scheme);
    const color = await page.$eval('#facet-app .facet-options', (el) => getComputedStyle(el).borderTopColor);
    assert.notEqual(color, 'rgba(0, 0, 0, 0)', `1440px ${scheme}: the scrolling App list has a visible border`);
  }
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  assert.ok(visible >= 4, `1440px: ${visible} apps visible before scrolling, want at least 4`);
  const basis = await page.$eval('#facet-category .facet-options', (el) => [el.scrollHeight, el.clientHeight]);
  assert.ok(basis[0] <= basis[1] + 1, `1440px: the five-option Inclusion basis list does not scroll (${basis})`);
  // At 200% text size the list grows with the text, so four apps still show.
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const zoomed = await appsVisible();
  assert.ok(zoomed >= 4, `1440px at 200% text: ${zoomed} apps visible, want at least 4`);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  // Typing in the label find box re-renders the lists; no ResizeObserver loop may fire.
  await page.fill('#label-find', 'acc');
  await page.waitForTimeout(300);
  await page.fill('#label-find', '');
  await page.waitForTimeout(300);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('phone table: the Sort menu replaces the header strip; headers stay for screen readers only', async () => {
  const page = await open('/workbench', { width: 320, height: 740 });
  const head = await page.$eval('#table thead', (t) => t.getBoundingClientRect().height);
  assert.ok(head <= 1, `320px: the header strip takes no space (${head}px)`);
  assert.equal(await page.locator('#table thead [role="columnheader"]').count(), 7, 'column headers remain in the table');
  // Hidden headers are plain text: no buttons for swipe navigation to land on.
  assert.equal(await page.locator('#table thead button').count(), 0, 'no header buttons on phones');
  assert.deepEqual(await page.$$eval('#table th[data-key]', (t) => t.map((x) => x.textContent.trim())), ['Issue', 'App', 'State', 'Opened', 'Days to close', 'Comments']);
  await page.selectOption('#sort', 'comments:desc');
  assert.equal(await page.getAttribute('#table th[data-key="comments"]', 'aria-sort'), 'descending', 'the hidden header still reports the sort');
  // Every header sort is also in the Sort menu.
  const options = await page.$$eval('#sort option', (o) => o.map((x) => x.value.split(':')[0]));
  for (const key of await page.$$eval('#table th[data-key]', (t) => t.map((x) => x.dataset.key))) assert.ok(options.includes(key), `Sort menu covers ${key}`);
  const top = await page.$eval('#rows tr:first-child', (r) => r.getBoundingClientRect().top);
  assert.ok(top <= 675, `320px: first record starts at ${top}, want <= 675`);
  await page.close();
  const wide = await open('/workbench', { width: 1440 });
  assert.equal(await wide.$$eval('#table thead button', (b) => b.filter((x) => x.tabIndex >= 0).length), 6, 'desktop keeps the sort headers');
  await wide.close();
});

// Rows stay stacked below 1200px (results narrower than 904px); from 1200px they are a table.
const TABLE_WIDTHS = [1116, 1160, 1199, 1200, 1250, 1300, 1399, 1400, 1440, 1920];
const layoutAt = async (page, width) => {
  const display = await page.$eval('#table thead', (t) => getComputedStyle(t).display);
  assert.equal(display, width < 1200 ? 'block' : 'table-header-group', `${width}px: rows are ${width < 1200 ? 'stacked' : 'a table'}`);
  return width >= 1200;
};

test('desktop headers keep a gap between labels in every sort state', async () => {
  for (const width of TABLE_WIDTHS) {
    const page = await open('/workbench', { width });
    if (!(await layoutAt(page, width))) { await page.close(); continue; } // stacked: no header row to measure
    for (const value of await page.$$eval('#sort option', (o) => o.map((x) => x.value))) {
      await page.selectOption('#sort', value);
      const touching = await page.$$eval('#table thead th', (ths) => {
        // Label glyphs plus the sort arrow: the button's content edges, found from its text and padding.
        const boxes = ths.map((th) => {
          const b = th.querySelector('button') || th; const cs = getComputedStyle(b);
          const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect();
          // The sort arrow is a ::after glyph, so measure it with the button's font plus the 4px gap.
          const c = document.createElement('canvas').getContext('2d'); c.font = cs.font;
          const arrow = th.hasAttribute('aria-sort') ? c.measureText('\u2193').width + parseFloat(cs.columnGap || 0) : 0;
          // The arrow follows the label; in a right-aligned header it pushes the label left, which t.left already shows.
          return { t: th.textContent.trim(), left: t.left, right: Math.min(t.right + arrow, th.getBoundingClientRect().right - parseFloat(cs.paddingRight)) };
        });
        const out = [];
        for (let i = 1; i < boxes.length; i++) if (boxes[i].left - boxes[i - 1].right < 8) out.push(`${boxes[i - 1].t} / ${boxes[i].t}: ${Math.round(boxes[i].left - boxes[i - 1].right)}px`);
        return out;
      });
      assert.deepEqual(touching, [], `${width}px sorted by ${value}`);
    }
    await page.close();
  }
});

test('table cells keep a gap between their values on every unstacked width', async () => {
  for (const width of TABLE_WIDTHS) {
    const page = await open('/workbench?sample=all', { width });
    const table = await layoutAt(page, width);
    const touching = !table ? [] : await page.$$eval('#rows tr', (rows) => rows.flatMap((tr) => {
      const boxes = [...tr.cells].map((td) => {
        const rects = [...td.querySelectorAll('*'), td].flatMap((n) => [...n.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim() && !c.parentElement.closest('.sr-only')))
          .flatMap((t) => { const r = document.createRange(); r.selectNodeContents(t); return [...r.getClientRects()]; });
        const icons = [...td.querySelectorAll('svg')].map((s) => s.getBoundingClientRect());
        const all = [...rects, ...icons].filter((r) => r.width > 0);
        return all.length ? { t: td.textContent.trim().slice(0, 20), l: Math.min(...all.map((r) => r.left)), r: Math.max(...all.map((r) => r.right)) } : null;
      }).filter(Boolean);
      const out = [];
      for (let i = 1; i < boxes.length; i++) if (boxes[i].l - boxes[i - 1].r < 8) out.push(`${boxes[i - 1].t} / ${boxes[i].t}: ${Math.round(boxes[i].l - boxes[i - 1].r)}px`);
      return out;
    }));
    assert.deepEqual([...new Set(touching)], [], `${width}px`);
    // Inclusion basis words ("Comparison") wrap only at spaces.
    const split = await page.$$eval('#rows td.c-evidence .ev', (evs) => evs.flatMap((ev) => {
      const t = ev.firstChild; if (!t || t.nodeType !== 3) return [];
      const r = document.createRange(); let top = null; const out = [];
      for (let i = 0; i < t.length; i++) {
        r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b) continue;
        if (top !== null && b.top > top + 2 && !/\s/.test(t.textContent[i - 1])) out.push(`${t.textContent.slice(0, i)}|${t.textContent.slice(i)}`);
        top = b.top;
      }
      return out;
    }));
    assert.deepEqual([...new Set(split)], [], `${width}px: inclusion basis breaks inside a word`);
    await page.close();
  }
});

test('narrowing to a phone while a header sort button has focus moves focus to the Sort menu', async () => {
  const page = await open('/workbench', { width: 700, height: 812 });
  await page.focus('#table th[data-key="comments"] button');
  await page.setViewportSize({ width: 600, height: 812 });
  await page.waitForFunction(() => !document.querySelector('#table thead button'));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'sort');
  await page.close();
});

test('below 1200px rows stack, titles stay within four lines and nothing scrolls sideways', async () => {
  // 960 and 999px have no side menu, so the results are wider there than at 1199px.
  for (const width of [960, 999, 1116, 1160, 1199]) {
    const page = await open('/workbench?sample=all', { width });
    assert.equal(await page.$eval('#table thead', (t) => getComputedStyle(t).display), 'block', `${width}px: rows are stacked`);
    const lines = await page.$$eval('#rows .title-btn span', (spans) => spans.map((s) => {
      const r = document.createRange(); r.selectNodeContents(s);
      return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size;
    }));
    assert.ok(Math.max(...lines) <= 4, `${width}px: the longest title runs ${Math.max(...lines)} lines`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${width}px: no sideways page scroll`);
    const wrap = await page.$eval('.results .table-wrap', (w) => [w.scrollWidth, w.clientWidth]);
    assert.ok(wrap[0] <= wrap[1], `${width}px: the records fit their region`);
    await page.close();
  }
});

test('stacked rows: at least four records on a 900px screen, title lines about 80 characters, at most four lines', async () => {
  // 821 to 1199px: rows stack and there is room for a two-line record.
  for (const width of [821, 960, 999, 1116, 1199]) {
    const page = await open('/workbench?sample=all', { width, height: 900 });
    const m = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#rows tr')];
      const titles = [...document.querySelectorAll('#rows .title-btn span')].map((s) => {
        // Count characters per rendered line.
        const lines = new Map(); const r = document.createRange();
        const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          for (let i = 0; i < t.length; i++) {
            r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b) continue;
            const top = Math.round(b.top); lines.set(top, (lines.get(top) || 0) + 1);
          }
        }
        return { lines: lines.size, chars: Math.max(...lines.values()) };
      });
      return { visible: rows.filter((r) => r.getBoundingClientRect().bottom <= innerHeight).length,
        chars: Math.max(...titles.map((t) => t.chars)), lines: Math.max(...titles.map((t) => t.lines)) };
    });
    assert.ok(m.visible >= 4, `${width}px: ${m.visible} records fit the first 900px screen, want at least 4`);
    assert.ok(m.chars <= 90, `${width}px: a title line holds ${m.chars} characters, want about 80 (at most 90)`);
    assert.ok(m.lines <= 4, `${width}px: a title runs ${m.lines} lines`);
    await page.close();
  }
});

test('stacked rows: every title in the data set stays within 90 characters a line and four lines', async () => {
  for (const width of [821, 960, 999, 1116, 1199]) {
    const page = await open('/workbench?sample=all', { width, height: 900 });
    // Lay every title in the data set into the first row in turn: same cell, font and caps as a real
    // row. The issue number is set to "#1", the shortest, so the title gets the most room it can.
    const worst = await page.evaluate(async () => {
      const data = await (await fetch('/data/issues.json')).json();
      const at = data.fields.indexOf('title');
      const row = document.querySelector('#rows tr');
      row.querySelector('.num-ref').textContent = '#1';
      const span = row.querySelector('.title-btn span'); const r = document.createRange();
      let chars = [0, '']; let lines = [0, ''];
      for (const title of data.issues.map((i) => i[at]).filter(Boolean)) {
        span.textContent = title; const t = span.firstChild; const perLine = new Map();
        for (let i = 0; i < t.length; i++) {
          r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b) continue;
          perLine.set(Math.round(b.top), (perLine.get(Math.round(b.top)) || 0) + 1);
        }
        const most = Math.max(...perLine.values());
        if (most > chars[0]) chars = [most, title];
        if (perLine.size > lines[0]) lines = [perLine.size, title];
      }
      return { chars, lines, count: data.issues.length };
    });
    assert.ok(worst.count > 2000, 'the whole data set is checked');
    assert.ok(worst.chars[0] <= 90, `${width}px: "${worst.chars[1]}" holds ${worst.chars[0]} characters on one line`);
    assert.ok(worst.lines[0] <= 4, `${width}px: "${worst.lines[1]}" runs ${worst.lines[0]} lines`);
    await page.close();
  }
});
