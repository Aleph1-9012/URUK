import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { withSiteBrowser } from './site-browser';

const fixturePath = '/__standard-map-fixture/';

// Result 146 now embeds KickedSea. Build the actual legacy component in a
// temporary Astro project rather than changing the result or the production site.
async function buildFixture(root: string): Promise<void> {
  await mkdir(join(root, 'src/pages'), { recursive: true });
  await Promise.all([
    ...['src/components/visuals/standard-map', 'src/components/plate', 'src/components/icon'].map(path =>
      cp(path, join(root, path), { recursive: true })),
    symlink(resolve('src/assets'), join(root, 'src/assets'), 'dir'),
    symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir'),
    cp('package.json', join(root, 'package.json')),
    writeFile(join(root, 'astro.config.mjs'), `export default { base: '${fixturePath}', cacheDir: './.cache/astro', vite: { cacheDir: './.cache/vite' }, build: { inlineStylesheets: 'always' } };`),
    writeFile(join(root, 'src/pages/index.astro'), `---
import StandardMap from '../components/visuals/standard-map/StandardMap.astro';
---
<html lang="en"><body><main style="width: 600px; max-width: 100%"><StandardMap /></main></body></html>`),
  ]);
  execFileSync('node', [resolve('node_modules/astro/bin/astro.mjs'), 'build'], { cwd: root, stdio: 'pipe' });
}

async function reconnect(page: Page): Promise<void> {
  await page.locator('uruk-standard-map').evaluate((element) => {
    const parent = element.parentNode;

    if (!parent) throw new Error('Standard map is not mounted.');

    const next = element.nextSibling;
    element.remove();
    parent.insertBefore(element, next);
  });
}

async function picture(page: Page): Promise<string> {
  await page.locator('[data-plate-loader]').waitFor({ state: 'hidden' });

  return page.locator('[data-map-canvas]').evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Map canvas missing.');

    return canvas.toDataURL();
  });
}

export async function checkStandardMapSafety(browser: Browser, origin: string): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'uruk-standard-map-'));
  const context = await browser.newContext({ reducedMotion: 'reduce' });

  try {
    await buildFixture(root);
    let requireTrustedWorker = false;
    let blockWorker = false;
    let holdWorker: Promise<void> | undefined;
    await context.route(`${origin}${fixturePath}**`, async (route) => {
      const path = new URL(route.request().url()).pathname.slice(fixturePath.length) || 'index.html';

      if (path.startsWith('_astro/worker-')) {
        if (blockWorker) {
          await route.abort();

          return;
        }

        await holdWorker;
      }

      if (path === 'index.html' && requireTrustedWorker) {
        // Chromium requires a TrustedScriptURL for Worker construction under
        // this policy, so the real constructor throws before sending a request.
        await route.fulfill({
          path: join(root, 'dist', path),
          headers: { 'content-security-policy': "require-trusted-types-for 'script'" },
        });

        return;
      }

      await route.fulfill({ path: join(root, 'dist', path) });
    });
    const page = await context.newPage();
    const url = `${origin}${fixturePath}`;
    const host = page.locator('uruk-standard-map');
    const error = page.locator('.plate__load-error');
    const track = page.locator('[data-track]');

    // Observe the first actual canvas paint, including one that would be
    // overwritten before a polling assertion could see it.
    await page.addInitScript(() => {
      let worker: Worker | undefined;
      window.Worker = class extends Worker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          worker = this;
          this.addEventListener('message', () => {
            const canvas = document.querySelector('[data-map-canvas]');
            canvas?.removeAttribute('data-check-draft');
            const track = document.querySelector('[data-track][data-check-drag]');

            if (!(track instanceof HTMLElement)) return;

            const line = track.querySelector('[data-track-line]') ?? track;
            const bounds = line.getBoundingClientRect();
            const pointerId = Number(track.getAttribute('data-check-drag'));

            // Queue the next pointer position before the component receives
            // this real worker reply, without releasing pointer capture.
            track.dispatchEvent(new PointerEvent('pointermove', {
              pointerId,
              clientX: bounds.left + bounds.width * 0.8,
              bubbles: true,
            }));
            track.removeAttribute('data-check-drag');
            canvas?.setAttribute('data-check-draft', '');
          });
        }
      };
      // Deliver the browser's message-error event to the actual live worker.
      // Its error path should behave the same as a failed deserialization.
      window.addEventListener('check:messageerror', () => {
        worker?.dispatchEvent(new MessageEvent('messageerror'));
      });
      const putImageData = CanvasRenderingContext2D.prototype.putImageData;
      CanvasRenderingContext2D.prototype.putImageData = function (image, dx, dy, ...dirty: [] | [number, number, number, number]) {
        const paint = putImageData.bind(this);

        if (dirty.length) {
          paint(image, dx, dy, ...dirty);
        } else {
          paint(image, dx, dy);
        }

        if (!this.canvas.hasAttribute('data-first-picture')) {
          this.canvas.setAttribute('data-first-picture', this.canvas.toDataURL());
        }

        if (this.canvas.hasAttribute('data-check-draft')) {
          this.canvas.setAttribute('data-drag-picture', this.canvas.toDataURL());
        }
      };
    });

    requireTrustedWorker = true;
    await page.goto(url);
    await error.waitFor({ state: 'visible' });
    assert.equal(await host.getAttribute('data-numerics-error'), 'The standard map worker could not start.');
    assert.equal(await page.locator('[data-plate-loader]').isVisible(), false);

    requireTrustedWorker = false;
    blockWorker = true;
    await page.reload();
    await error.waitFor({ state: 'visible' });
    assert.ok(await host.getAttribute('data-numerics-error'));
    assert.equal(await page.locator('[data-plate-loader]').isVisible(), false);
    assert.equal(await page.locator('[data-plate-controls]').getAttribute('inert'), '');
    assert.equal(await page.locator('[data-plate-controls]').getAttribute('data-waiting'), null);

    blockWorker = false;
    await reconnect(page);
    const initial = await picture(page);
    assert.equal(await error.isVisible(), false);
    assert.equal(await host.getAttribute('data-numerics-error'), null);
    assert.equal(await page.locator('[data-plate-controls]').getAttribute('inert'), null);

    await page.evaluate(() => window.dispatchEvent(new Event('check:messageerror')));
    await error.waitFor({ state: 'visible' });
    assert.equal(await error.textContent(), 'The orbits could not load.');
    assert.equal(await host.getAttribute('data-numerics-error'), 'The standard map picture could not be transferred.');
    assert.equal(await page.locator('[data-plate-loader]').isVisible(), false);
    await reconnect(page);
    assert.equal(await picture(page), initial);

    // Keep the actual worker script request pending across a slider change.
    // Its first job is still the original k, and must never reach the canvas.
    const held = Promise.withResolvers<void>();
    holdWorker = held.promise;
    const requested = context.waitForEvent('request', (request) => new URL(request.url()).pathname.startsWith(`${fixturePath}_astro/worker-`));
    await page.reload();
    await requested;
    await track.press('End');
    held.resolve();
    const end = await picture(page);
    assert.notEqual(end, initial);
    assert.equal(await page.locator('[data-map-canvas]').getAttribute('data-first-picture'), end);

    // Reconnection preserves k but must calculate even at the same dimensions.
    // Reset while that calculation is pending, without letting it paint k=1.
    const resetHeld = Promise.withResolvers<void>();
    holdWorker = resetHeld.promise;
    const resetRequested = context.waitForEvent('request', (request) => new URL(request.url()).pathname.startsWith(`${fixturePath}_astro/worker-`));
    await page.locator('[data-map-canvas]').evaluate((canvas) => canvas.removeAttribute('data-first-picture'));
    await reconnect(page);
    await resetRequested;
    await page.locator('[data-reset]').click();
    resetHeld.resolve();
    assert.equal(await picture(page), initial);
    assert.equal(await page.locator('[data-map-canvas]').getAttribute('data-first-picture'), initial);
    assert.equal(await track.getAttribute('aria-valuenow'), '0.2');

    // The first draft must paint even if the next drag position is queued
    // before its reply reaches the component. Keep the pointer down until
    // the canvas has changed; a settled pointerup must not rescue the test.
    await track.evaluate((element) => {
      element.addEventListener('pointerdown', (event) => {
        if (event instanceof PointerEvent) element.setAttribute('data-check-drag', String(event.pointerId));
      }, { once: true });
    });
    const bounds = await track.locator('[data-track-line]').boundingBox();
    assert.ok(bounds);
    await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.waitForFunction(() => document.querySelector('[data-track]')?.getAttribute('aria-valuenow') === '0.8');
    const dragPicture = await page.locator('[data-map-canvas]').getAttribute('data-drag-picture');
    assert.ok(dragPicture && dragPicture !== initial, 'The earlier draft should paint while a newer drag position is pending.');
    await page.mouse.up();
    await page.locator('[data-reset]').click();
    await page.waitForFunction((original) => document.querySelector<HTMLCanvasElement>('[data-map-canvas]')?.toDataURL() === original, initial);

    await page.locator('[data-play]').click();
    await page.waitForFunction((original) => document.querySelector<HTMLCanvasElement>('[data-map-canvas]')?.toDataURL() !== original, initial);
    await page.locator('[data-play]').click();
    console.log('Standard map constructor, worker error/messageerror, reconnect, stale-picture, drag, and playback checks passed.');
  } finally {
    await context.close();
    await rm(root, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  await withSiteBrowser(checkStandardMapSafety);
  console.log('Standard map worker failures, reconnect, stale-picture, drag and playback checks passed.');
}
