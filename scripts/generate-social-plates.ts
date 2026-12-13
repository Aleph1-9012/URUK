import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Page } from 'playwright-core';
import { canonical } from '../src/lib/site';
import { plateBox, socialPlateDirectory, socialPlatePath } from '../src/lib/social/plate';
import { assertPlateInk } from './check-social-plate';
import { filmRoutes, waitForNumerics, withSiteBrowser } from './site-browser';
import { socialMoments } from './social-moments';

const density = 3;

async function capture(page: Page, family: string) {
  const [ms, panel] = socialMoments.get(family) ?? [];

  await waitForNumerics(page);

  const time = await page.evaluate(async (override) => {
    const range = document.querySelector<HTMLInputElement>('[data-film-range]');

    if (!range) throw new Error('Missing film timeline');

    const duration = Number(range.max);
    const position = override ?? duration * 0.68;

    if (position <= 0 || position > duration) throw new Error('Selected frame outside the film');

    range.valueAsNumber = position;
    range.dispatchEvent(new Event('input', { bubbles: true }));
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

    return range.valueAsNumber;
  }, ms);

  // The stage includes the canvas and the overlaid formula labels, without the controls or subtitles.
  const stage = await loadImage(await page.locator('[data-film-viewport]').screenshot());
  const [left, top, right, bottom] = panel ?? [0, 0, stage.width / density, stage.height / density];

  if (left < 0 || top < 0 || right * density > stage.width || bottom * density > stage.height || left >= right || top >= bottom) {
    throw new Error('Panel outside the film stage');
  }

  const width = right - left;
  const height = bottom - top;
  const scale = Math.min(density, 2 * plateBox.width / width, 2 * plateBox.height / height);
  const plate = createCanvas(Math.round(width * scale), Math.round(height * scale));
  const ctx = plate.getContext('2d');

  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(stage, left * density, top * density, width * density, height * density, 0, 0, plate.width, plate.height);

  const still = await plate.encode('webp', 94);
  assertPlateInk(await loadImage(still));

  await writeFile(socialPlatePath(family), still);
  console.log(`Trench ${family} · ${time} ms · ${Math.round(still.length / 1024)} KiB`);
}

const requested = new Set(process.argv.slice(2));
const sitemap = await readFile('dist/sitemap.xml', 'utf8');
const routes = new Map<string, string>();

for (const route of await filmRoutes()) {
  const family = route.split('/')[2];

  if (family && sitemap.includes(`<loc>${canonical(route)}</loc>`) && (!requested.size || requested.has(family))) {
    routes.set(family, route);
  }
}

if (!routes.size || (requested.size && requested.size !== routes.size)) {
  throw new Error('Build the site first and select published film numbers, e.g. bun run generate:social-plates 003 074');
}

await mkdir(socialPlateDirectory, { recursive: true });
await withSiteBrowser(async (browser, origin) => {
  const context = await browser.newContext({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: density });
  await context.route('https://**/*', (route) => route.abort());

  const queue = routes.entries();

  async function worker() {
    const page = await context.newPage();

    for (const [family, route] of queue) {
      try {
        await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
        await capture(page, family);
      } catch (cause) {
        throw new Error(`Could not capture Trench ${family}`, { cause });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(3, routes.size) }, worker));
});
