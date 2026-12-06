import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkMenuAccess(browser: Browser, origin: string): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });

  try {
    const page = await context.newPage();
    const search = page.getByRole('searchbox');
    const live = page.locator('[data-result-status]');
    const visibleCount = page.locator('[data-result-index] h2');
    const query = () => new URL(page.url()).searchParams.get('q');
    const focused = () => search.evaluate(element => element === document.activeElement);

    await page.goto(`${origin}/results/?q=colour`);
    await page.waitForFunction(() => document.querySelector('[data-result-status]')?.textContent?.includes('colour'));
    assert.equal(await search.inputValue(), 'colour');
    const initial = await live.textContent();
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);

    await page.keyboard.press('/');
    assert.equal(await focused(), true);
    await search.fill('no-such-uruk-paper');
    assert.equal(await page.locator('[data-index-family]:not([hidden])').count(), 0);
    assert.match(await page.locator('[data-no-results] h2').textContent() ?? '', /No matching results/);
    assert.equal(query(), 'colour');
    assert.equal(await live.textContent(), initial);
    await page.clock.runFor(200);
    await search.fill('color');
    assert.match(await visibleCount.textContent() ?? '', /for “color”/);
    assert.ok(await page.locator('[data-highlight] mark').count() > 0);
    await page.clock.runFor(200);
    assert.equal(query(), 'colour');
    assert.equal(await live.textContent(), initial);
    await page.clock.runFor(60);
    assert.equal(query(), 'color');
    assert.equal(await live.textContent(), await visibleCount.textContent());

    await search.fill('colour');
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    assert.equal(await focused(), true);
    assert.equal(query(), null);
    assert.match(await live.textContent() ?? '', /^All \d+ results$/);
    await search.press('Escape');
    assert.equal(await focused(), false);
    await page.keyboard.press('Control+/');
    assert.equal(await focused(), false);
    await page.keyboard.press('/');
    assert.equal(await focused(), true);
    await page.keyboard.press('/');
    assert.equal(await search.inputValue(), '/');
    await search.fill('colour');
    await search.evaluate(element => element instanceof HTMLElement && element.blur());
    assert.equal(query(), 'colour');

    await search.fill('color');
    await page.locator('[data-filter="under-review"]').dispatchEvent('click');
    assert.equal(query(), 'color');
    assert.equal(new URL(page.url()).searchParams.get('status'), 'under-review');
    assert.match(await live.textContent() ?? '', /for “color”/);
    await search.fill('colour');
    await page.locator('[data-clear]').dispatchEvent('click');
    assert.equal(query(), null);
    assert.equal(await focused(), true);
    assert.doesNotMatch(await live.textContent() ?? '', /for “/);

    await search.fill('colour');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    assert.equal(query(), 'colour');

    // Traversal must discard a pending edit instead of replacing the restored URL.
    await page.evaluate(() => history.pushState(null, '', '?q=color'));
    await search.fill('another pending search');
    await page.evaluate(() => new Promise<void>(resolve => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      history.back();
    }));
    assert.equal(query(), 'colour');
    assert.equal(new URL(page.url()).searchParams.get('status'), 'under-review');
    assert.equal(await search.inputValue(), 'colour');
    await page.clock.runFor(300);
    assert.equal(query(), 'colour');
  } finally {
    await context.close();
  }
}
