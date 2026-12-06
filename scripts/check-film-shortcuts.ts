import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { waitForNumerics } from './site-browser';

export async function checkFilmShortcuts(browser: Browser, origin: string): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' });

  try {
    const page = await context.newPage();
    await page.goto(`${origin}/results/165/`);
    await waitForNumerics(page);
    const range = page.locator('[data-film-range]');
    const play = page.locator('[data-play]');
    const label = page.locator('[data-play-label]');
    const time = async () => Number(await range.inputValue());
    const cue = () => page.locator('[data-cue]').evaluateAll(nodes => nodes.findIndex(node => node.classList.contains('is-active')));
    const frames = () => page.evaluate(async () => {
      for (let count = 0; count < 4; count += 1) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
    });

    await page.locator('[data-film-viewport]').scrollIntoViewIfNeeded();
    await range.press('Home');
    assert.equal(await label.textContent(), 'Play');
    assert.equal(await time(), 0);
    const scroll = await page.evaluate(() => scrollY);

    await range.press('Space');
    assert.equal(await label.textContent(), 'Pause');
    await page.waitForFunction(() => Number(document.querySelector<HTMLInputElement>('[data-film-range]')?.value) > 200);
    await range.press('k');
    assert.equal(await label.textContent(), 'Play');
    const paused = await time();
    await frames();
    assert.equal(await time(), paused);
    assert.equal(await page.evaluate(() => scrollY), scroll, 'Space must not scroll the article.');

    await range.press('K');
    assert.equal(await label.textContent(), 'Pause', 'Unshifted uppercase K toggles like lowercase k.');
    await range.press('Space');
    assert.equal(await label.textContent(), 'Play');
    assert.equal(await page.evaluate(() => scrollY), scroll, 'Timeline shortcuts must not scroll the article.');

    await range.press('Shift+k');
    await range.press('Control+k');
    assert.equal(await label.textContent(), 'Play');
    await range.press('Home');
    await range.press('ArrowRight');
    assert.equal(await cue(), 1);
    assert.equal(await label.textContent(), 'Play');
    await range.press('PageDown');
    assert.equal(await cue(), 0);
    await range.press('End');
    assert.equal(await label.textContent(), 'Replay');
    await range.press('k');
    assert.equal(await label.textContent(), 'Pause');
    await play.focus();
    await page.keyboard.down('Space');
    assert.equal(await label.textContent(), 'Pause', 'The native play button activates on release, not keydown.');
    await page.keyboard.up('Space');
    assert.equal(await label.textContent(), 'Play', 'Space on the play button must toggle only once.');
    await play.press('k');
    assert.equal(await label.textContent(), 'Pause');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await frames();
    assert.equal(await label.textContent(), 'Play');
    await range.press('Home');
    await range.press('k');
    await range.press('Space');
    await frames();
    assert.equal(await time(), 0);
    assert.equal(await label.textContent(), 'Play');
    await range.press('ArrowRight');
    assert.equal(await cue(), 1);
    assert.ok(await page.locator('[data-film-status]').textContent());
  } finally {
    await context.close();
  }
}
