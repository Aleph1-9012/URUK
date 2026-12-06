import assert from 'node:assert/strict';
import type { Browser, Page, Request } from 'playwright-core';

function isPrefetch(request: Request, url: string) {
  return request.url() === url && !request.isNavigationRequest()
    && ['fetch', 'other'].includes(request.resourceType());
}

function withoutNativePrefetch() {
  const supports = DOMTokenList.prototype.supports;
  DOMTokenList.prototype.supports = function (token) {
    return token !== 'prefetch' && supports.call(this, token);
  };
}

async function click(page: Page, path: string) {
  await page.evaluate(path => {
    const link = document.createElement('a');
    link.href = path;
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
}

async function checkClear(page: Page) {
  assert.deepEqual(await page.evaluate(() => ({
    cone: document.documentElement.dataset.coneStage,
    count: document.documentElement.dataset.countStage,
    scrollbar: document.documentElement.dataset.coneOverlayScrollbar,
    coneIntent: sessionStorage.getItem('uruk:cone-destination'),
    countIntent: sessionStorage.getItem('uruk:count-destination'),
  })), { cone: undefined, count: undefined, scrollbar: undefined, coneIntent: null, countIntent: null });
}

export async function checkTransitionRobustness(browser: Browser, origin: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });

  try {
    const page = await context.newPage();

    for (const [from, to, alternative, stage] of [
      ['/about/', '/how-we-check/', '/results/', 'coneStage'],
      ['/results/003/', '/results/004/', '/results/158/', 'countStage'],
    ] as const) {
      await page.goto(origin + from);
      const requests: Request[] = [];
      const record = (request: Request) => requests.push(request);
      page.on('request', record);
      const prefetch = page.waitForRequest(request => isPrefetch(request, origin + to));
      await click(page, to);
      await prefetch;
      await page.waitForFunction(stage => ['pressing', 'closing'].includes(document.documentElement.dataset[stage] ?? ''), stage);
      await page.keyboard.press('Escape');
      await checkClear(page);
      await page.waitForTimeout(1200);
      assert.equal(page.url(), origin + from);
      await checkClear(page);

      await click(page, to + '#heading');
      await page.waitForFunction(stage => ['pressing', 'closing'].includes(document.documentElement.dataset[stage] ?? ''), stage);
      await click(page, alternative);
      await page.waitForURL(origin + alternative, { waitUntil: 'commit' });
      await page.waitForLoadState('domcontentloaded');
      await checkClear(page);
      assert.equal(requests.filter(request => isPrefetch(request, origin + to)).length, 1);
      assert.equal(requests.filter(request => isPrefetch(request, origin + alternative)).length, 0);
      page.off('request', record);
    }

    await page.goto(origin + '/about/');
    const target = origin + '/how-we-check/';
    const hoverRequests: Request[] = [];
    const recordHover = (request: Request) => hoverRequests.push(request);
    page.on('request', recordHover);
    const hovered = page.waitForRequest(request => isPrefetch(request, target));
    await page.locator('header a[href="/how-we-check/"]').hover();
    await hovered;
    await click(page, '/how-we-check/');
    assert.equal(await page.locator('head link[rel="prefetch"]').evaluateAll((links, target) =>
      links.filter(link => link instanceof HTMLLinkElement && link.href === target).length, target), 1);
    await page.waitForURL(target);
    assert.equal(hoverRequests.filter(request => isPrefetch(request, target)).length, 1);
    page.off('request', recordHover);

    let abortedWorkers = 0;
    await page.route('**/_astro/press-worker-*.js', route => {
      abortedWorkers++;
      return route.abort();
    });
    await page.goto(origin + '/about/');
    const start = Date.now();
    await click(page, '/how-we-check/');
    await page.waitForURL(target, { waitUntil: 'commit', timeout: 2000 });
    assert.ok(Date.now() - start < 2000, 'An exhausted worker retry must navigate without waiting for the silent-hang timer.');
    assert.ok(abortedWorkers >= 3, 'The worker must exhaust its retries before falling back.');
    await page.waitForLoadState('domcontentloaded');
    await checkClear(page);
    await page.unrouteAll();

    // Delay the deferred source controller itself while the inline click interceptor runs.
    const delayed = await context.newPage();
    const release = Promise.withResolvers<void>();

    try {
      await delayed.addInitScript(withoutNativePrefetch);
      await delayed.route('**/_astro/*.js', async route => {
        await release.promise;
        await route.continue();
      });
      await delayed.goto(origin + '/about/', { waitUntil: 'commit' });
      await delayed.waitForFunction(() => 'urukConeEntry' in window);
      const prefetched = delayed.waitForRequest(request => isPrefetch(request, target));
      await click(delayed, '/how-we-check/');
      const request = await prefetched;
      assert.equal(request.resourceType(), 'fetch');
      assert.match(request.headers().accept ?? '', /text\/html/);
      await delayed.keyboard.press('Escape');
      await checkClear(delayed);
      const start = Date.now();
      await click(delayed, '/how-we-check/');
      await delayed.waitForURL(origin + '/how-we-check/', { waitUntil: 'commit', timeout: 7000 });
      assert.ok(Date.now() - start >= 2000, 'The pending-controller fallback must allow time for installation.');
    } finally {
      release.resolve();
      await delayed.unrouteAll({ behavior: 'wait' });
      await delayed.close();
    }
  } finally {
    await context.close();
  }

  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await touch.newPage();
    for (const action of ['tap', 'Enter'] as const) {
      await page.goto(origin + '/about/');
      const target = origin + '/how-we-check/';
      const requests: Request[] = [];
      const record = (request: Request) => requests.push(request);
      page.on('request', record);
      const link = page.locator('header a[href="/how-we-check/"]');
      if (action === 'tap') await link.tap();
      else await link.press('Enter');
      await page.waitForURL(target);
      const matching = requests.filter(request => request.url() === target);
      assert.equal(matching.filter(request => isPrefetch(request, target)).length, 1);
      assert.equal(matching[0]?.isNavigationRequest(), false);
      page.off('request', record);
    }
  } finally {
    await touch.close();
  }

  for (const connection of [{ saveData: true }, { effectiveType: 'slow-2g' }]) {
    const constrained = await browser.newContext({ viewport: { width: 390, height: 844 } });

    try {
      await constrained.addInitScript(connection => Object.defineProperty(navigator, 'connection', { value: connection }), connection);
      const page = await constrained.newPage();
      const requests: Request[] = [];
      page.on('request', request => requests.push(request));
      await page.goto(origin + '/results/003/');
      await click(page, '/results/004/');
      await page.waitForURL(origin + '/results/004/');
      assert.ok(!requests.some(request => isPrefetch(request, origin + '/results/004/')), 'Save-Data and 2G must suppress destination HTML prefetch.');
    } finally {
      await constrained.close();
    }
  }

  const fallback = await browser.newContext({ viewport: { width: 390, height: 844 } });

  try {
    await fallback.addInitScript(withoutNativePrefetch);
    const page = await fallback.newPage();
    const requests: Request[] = [];
    page.on('request', request => requests.push(request));
    await page.goto(origin + '/about/');
    const target = origin + '/how-we-check/';
    const prefetch = page.waitForRequest(request => isPrefetch(request, target));
    await page.locator('header a[href="/how-we-check/"]').hover();
    const request = await prefetch;
    assert.equal(request.resourceType(), 'fetch');
    await click(page, '/how-we-check/');
    await page.waitForFunction(() => document.documentElement.dataset.coneStage === 'pressing');
    await page.keyboard.press('Escape');
    await click(page, '/how-we-check/#heading');
    await page.waitForFunction(() => document.documentElement.dataset.coneStage === 'pressing');
    await click(page, '/results/');
    await page.waitForURL(origin + '/results/');
    assert.equal(requests.filter(request => isPrefetch(request, target)).length, 1);
    assert.equal(requests.filter(request => isPrefetch(request, origin + '/results/')).length, 0);
  } finally {
    await fallback.close();
  }
}
