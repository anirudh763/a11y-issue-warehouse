// Council pass on main 17875ba: the frictions found on the live site, each fixed with a test that
// fails first, plus the edge cases for the flows they touch. See handbook/AUDIT.md.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { axe, expected, open, start, stop } from './helpers.mjs';

before(start);
after(stop);

const SIGNAL = 'signalapp/Signal-Android';
const inView = (page, sel) => page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height > 0; });

test('phone: after ticking an app, one button in view shows its results', async () => {
  const page = await open('/workbench', { width: 390, height: 844 });
  await page.click('#facets > summary');
  await page.check(`#facet-app input[value="${SIGNAL}"]`);
  await page.waitForURL(/app=/);
  const n = expected(`app=${encodeURIComponent(SIGNAL)}`);
  // The checkbox is far above the results; the button stays in view while the panel is open.
  assert.ok(await inView(page, '#facets-done'), 'the Show results button is on screen');
  assert.equal((await page.textContent('#facets-done')).trim(), `Show ${n} results`);
  await page.click('#facets-done');
  assert.equal(await page.getAttribute('#facets', 'open'), null, 'the filter panel closes');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'results');
  // WCAG 2.4.7: the region that took focus shows a ring.
  const ring = await page.$eval('#results', (r) => { const c = getComputedStyle(r); return { style: c.outlineStyle, width: parseFloat(c.outlineWidth), shadow: c.boxShadow }; });
  assert.ok((ring.style !== 'none' && ring.width >= 2) || ring.shadow !== 'none', `the focused results region shows a ring: ${JSON.stringify(ring)}`);
  assert.ok(await page.$eval('#results', (r) => r.getBoundingClientRect().top) < 200, 'the results are at the top of the screen');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('short phone: selecting an app brings Show results into view and keeps keyboard focus', async () => {
  const page = await open('/workbench', { width: 360, height: 640 });
  await page.click('#facets > summary');
  await page.waitForFunction(() => document.querySelector('#facets-done').getBoundingClientRect().bottom <= innerHeight);
  const app = page.locator(`#facet-app input[value="${SIGNAL}"]`);
  await app.focus();
  // With the filter panel only partly on screen, the app remains reachable while its footer is below the fold.
  await page.$eval('#facets-done', (button) => {
    scrollBy(0, button.getBoundingClientRect().bottom - innerHeight - 24);
  });
  assert.equal(await inView(page, '#facets-done'), false);
  await page.keyboard.press('Space');
  await page.waitForURL(/app=/);

  assert.ok(await inView(page, '#facets-done'), 'Show results is fully on screen after applying the filter');
  assert.equal(await app.evaluate((element) => document.activeElement === element), true);
  const n = expected(`app=${encodeURIComponent(SIGNAL)}`);
  assert.equal((await page.textContent('#facets-done')).trim(), `Show ${n} results`);
  await page.close();
});

test('phone: Show results with no matches, back, forward and reload keep the filters', async () => {
  const page = await open('/workbench?q=zzqqxxnomatch', { width: 390, height: 844 });
  await page.click('#facets > summary');
  assert.equal((await page.textContent('#facets-done')).trim(), 'Show 0 results');
  await page.click('#facets-done');
  assert.match(await page.textContent('#rows'), /No issues match/);
  await page.goto(page.url().replace('q=zzqqxxnomatch', `app=${encodeURIComponent(SIGNAL)}`));
  await page.waitForSelector('html[data-ready="true"]');
  const n = expected(`app=${encodeURIComponent(SIGNAL)}`);
  await page.click('#facets > summary');
  assert.equal((await page.textContent('#facets-done')).trim(), `Show ${n} results`);
  await page.check('#facet-state input[value="open"]');
  await page.waitForURL(/state=open/);
  const m = expected(`app=${encodeURIComponent(SIGNAL)}&state=open`);
  assert.equal((await page.textContent('#facets-done')).trim(), `Show ${m} ${m === 1 ? 'result' : 'results'}`);
  await page.goBack(); await page.waitForURL((u) => !u.searchParams.has('state'));
  assert.equal(await page.getAttribute('#count', 'data-count'), String(n));
  await page.goForward(); await page.waitForURL(/state=open/);
  assert.equal(await page.getAttribute('#count', 'data-count'), String(m));
  await page.reload(); await page.waitForSelector('html[data-ready="true"]');
  assert.equal(await page.getAttribute('#count', 'data-count'), String(m));
  await page.close();
});

test('phone: a malformed query still gets a working Show results button', async () => {
  const page = await open('/workbench?app=%E0%A4%A&state=bogus&sort=nope:sideways', { width: 390, height: 844 });
  // Every part of the query is bad, so none is applied: the default view, a notice, and a clean URL.
  const n = expected('').toLocaleString('en-US');
  assert.equal(await page.evaluate(() => location.pathname + location.search), '/workbench', 'the bad query is dropped from the URL');
  assert.match(await page.textContent('#query-status'), /An unsupported filter was removed/);
  assert.equal(await page.isVisible('#query-status'), true);
  assert.deepEqual(await page.$$eval('#facets input:checked', (els) => els.map((i) => `${i.name}=${i.value}`)), ['f-sample=a11y'], 'only the default sample is ticked');
  assert.equal(await page.$$eval('#facet-app input:checked, #facet-state input:checked', (els) => els.length), 0, 'no app or state filter is applied');
  assert.equal(await page.inputValue('#sort'), 'created:desc', 'the sort falls back to newest first');
  assert.match(await page.textContent('#count'), new RegExp(`\\b${n}\\b`), 'the visible count is the whole default sample');
  await page.click('#facets > summary');
  assert.equal((await page.textContent('#facets-done')).trim(), `Show ${n} results`);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('phone, dark, reduced motion: the open panel and its button pass axe and do not animate', async () => {
  const page = await open('/workbench', { width: 390, height: 844, scheme: 'dark',
    setup: (p) => p.emulateMedia({ reducedMotion: 'reduce' }) });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.click('#facets > summary');
  assert.deepEqual(await axe(page), []);
  // The button stays in view as the panel scrolls; at no scroll position may it cover a checkbox or radio.
  const [top, bottom] = await page.$eval('#facets', (f) => [f.getBoundingClientRect().top + scrollY, f.getBoundingClientRect().bottom + scrollY]);
  for (let y = Math.max(0, top - 400); y < bottom; y += 37) {
    await page.evaluate((v) => { window.scrollTo(0, v); document.querySelector('.facets-body').scrollTop = v; }, y);
    const covered = await page.evaluate(() => {
      const b = document.querySelector('#facets-done').getBoundingClientRect();
      const body = document.querySelector('.facets-body').getBoundingClientRect();
      return [...document.querySelectorAll('#facets input, #facets .facets-body button')].filter((i) => {
        const r = i.getBoundingClientRect();
        // Only the part the panel body does not clip away can sit under the button.
        const top = Math.max(r.top, body.top), bottom = Math.min(r.bottom, body.bottom);
        return bottom > top && bottom > b.top && top < b.bottom && r.right > b.left && r.left < b.right;
      }).map((i) => i.id || i.textContent.trim());
    });
    assert.deepEqual(covered, [], `scrolled to ${y}: the button covers ${covered.join(', ')}`);
  }
  const box = await page.locator('#facets-done').boundingBox();
  assert.ok(box.height >= 44, '44px target');
  assert.equal(await page.$eval('#facets-done', (b) => getComputedStyle(b).transitionDuration), '0s');
  await page.click('#facets-done');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'results');
  await page.close();
});

test('desktop: the filter band needs no Show results button', async () => {
  const page = await open('/workbench', { width: 1440 });
  await page.click('#facets > summary');
  assert.equal(await page.isVisible('#facets-done'), false);
  await page.close();
});

test('phone: a wheel at the end of the filter options scrolls the page on', async () => {
  const page = await open('/workbench', { width: 390, height: 844 });
  await page.click('#facets > summary');
  await page.$eval('.facets-body', (b) => { b.scrollTop = b.scrollHeight; });
  const box = await page.locator('.facets-body').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await page.evaluate(() => scrollY);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(100); }
  await page.waitForFunction((y) => scrollY > y, before, { timeout: 2000 }).catch(() => {});
  assert.ok(await page.evaluate(() => scrollY) > before, 'the page scrolls on once the options end');
  await page.close();
});

test('offline: the issue page says GitHub needs a connection, and stops saying it when back online', async () => {
  const page = await open('/issue/AntennaPod/AntennaPod/7139', { width: 1280 });
  await page.waitForSelector('#d-record:not([hidden])');
  // The note is a polite live region that is always in the page, so a change in its text is announced.
  assert.equal(await page.getAttribute('#d-offline', 'role'), 'status');
  assert.equal(await page.isVisible('#d-offline'), false);
  assert.equal(await page.getAttribute('#d-link', 'aria-describedby'), null);
  await page.context().setOffline(true);
  await page.waitForFunction(() => /GitHub needs a connection/.test(document.getElementById('d-offline').textContent));
  assert.equal(await page.isVisible('#d-offline'), true);
  assert.equal(await page.getAttribute('#d-link', 'aria-describedby'), 'd-offline', 'the link is described by the note');
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#d-link' });
  const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
  assert.match(nodes[0].description?.value || '', /GitHub needs a connection/, 'a screen reader hears the note with the link');
  await page.context().setOffline(false);
  await page.waitForFunction(() => document.getElementById('d-offline').textContent === '');
  assert.equal(await page.isVisible('#d-offline'), false);
  assert.equal(await page.getAttribute('#d-link', 'aria-describedby'), null);
  await page.close();
});
