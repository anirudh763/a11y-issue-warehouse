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
  assert.ok(await page.$eval('#results', (r) => r.getBoundingClientRect().top) < 200, 'the results are at the top of the screen');
  assert.deepEqual(page.errors, []);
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
  await page.click('#facets > summary');
  assert.match((await page.textContent('#facets-done')).trim(), /^Show [\d,]+ results?$/);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('phone, dark, reduced motion: the open panel and its button pass axe and do not animate', async () => {
  const page = await open('/workbench', { width: 390, height: 844, scheme: 'dark',
    setup: (p) => p.emulateMedia({ reducedMotion: 'reduce' }) });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.click('#facets > summary');
  assert.deepEqual(await axe(page), []);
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

test('offline: the issue page says GitHub needs a connection, and stops saying it when back online', async () => {
  const page = await open('/issue/AntennaPod/AntennaPod/7139', { width: 1280 });
  await page.waitForSelector('#d-record:not([hidden])');
  assert.equal(await page.isVisible('#d-offline'), false);
  await page.context().setOffline(true);
  await page.waitForSelector('#d-offline:not([hidden])');
  assert.match(await page.textContent('#d-offline'), /GitHub needs a connection/);
  await page.context().setOffline(false);
  await page.waitForSelector('#d-offline[hidden]', { state: 'attached' });
  await page.close();
});
