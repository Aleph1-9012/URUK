import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkSkipLink(browser: Browser, origin: string): Promise<void> {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      for (const path of ['/', '/results/', '/about/', '/results/158/']) {
        await page.goto(origin + path);
        const link = page.getByRole('link', { name: 'Skip to main content', exact: true });
        const rest = await link.evaluate(element => ({
          clip: getComputedStyle(element).clipPath,
          width: element.getBoundingClientRect().width,
          height: element.getBoundingClientRect().height,
        }));

        assert.equal(rest.clip, 'inset(50%)');
        assert.equal(rest.width, 1);
        assert.equal(rest.height, 1);
        await page.keyboard.press('Tab');
        assert.equal(await link.evaluate(element => document.activeElement === element), true);
        const focus = await link.evaluate(element => ({
          clip: getComputedStyle(element).clipPath,
          width: element.getBoundingClientRect().width,
          outlined: getComputedStyle(element).outlineStyle !== 'none',
        }));

        assert.equal(focus.clip, 'none');
        assert.ok(focus.width > rest.width && focus.outlined);
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.hash === '#main');
        const main = page.locator('#main');
        assert.equal(await main.evaluate(element => document.activeElement === element), true);
        assert.equal(await main.evaluate(element => getComputedStyle(element).outlineStyle), 'none');
        assert.equal(await link.evaluate(element => getComputedStyle(element).clipPath), rest.clip);
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('header.hero__header, header.site-header'))), false);
      }
    } finally {
      await context.close();
    }
  }

  console.log('Skip link stays clipped at rest, reveals on Tab, focuses content without a box outline, and skips the header at phone and desktop widths.');
}
