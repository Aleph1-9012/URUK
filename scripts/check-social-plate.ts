import assert from 'node:assert/strict';
import { createCanvas, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { plateBox } from '../src/lib/social/plate';

const { width, height } = plateBox;
const cellSize = 8;

/** Look for ink inside the title and badge, and for overflow into the crop margins. */
export function checkTrenchLayout(card: Image) {
  const { width, height } = card;
  const ctx = createCanvas(width, height).getContext('2d');
  ctx.drawImage(card, 0, 0);

  const { data } = ctx.getImageData(0, 0, width, height);
  let title = 0;
  let badge = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[4 * (y * width + x) + 1]! > 128) continue;

      if (x < 48 || y < 48 || x >= width - 48 || y >= height - 48) {
        throw new Error('Ink outside the social card safe area');
      }

      if (x >= 580) continue;

      if (y > 140 && y < 455) {
        if (x >= 565 || y < 155 || y > 445) throw new Error('Headline overflows its panel');
        title++;
      }

      if (y >= 455) badge++;
    }
  }

  assert.ok(title > 1000 && badge > 500, 'Missing social headline or status badge');
}

// Ignore the paper grain. Count dark pixels in small cells so JPEG noise and
// subpixel rounding of thin curves don't require a pixel-perfect match.
function ink(ctx: SKRSContext2D) {
  const { data } = ctx.getImageData(0, 0, width, height);
  const columns = Math.ceil(width / cellSize);
  const cells = new Uint8Array(columns * Math.ceil(height / cellSize));
  let dark = 0;
  let paper = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);

      if (data[i + 3]! < 230) continue;

      const light = (data[i]! + data[i + 1]! + data[i + 2]!) / 3;

      if (light > 205) paper++;
      if (light >= 170) continue;

      cells[Math.floor(y / cellSize) * columns + Math.floor(x / cellSize)]!++;
      dark++;
    }
  }

  assert.ok(Math.min(dark, paper) >= width * height * 0.005, 'Blank or low-contrast social plate');

  return cells;
}

export function assertPlateInk(still: Image) {
  const ctx = createCanvas(width, height).getContext('2d');
  const scale = Math.min(width / still.width, height / still.height);
  const w = still.width * scale;
  const h = still.height * scale;

  ctx.drawImage(still, (width - w) / 2, (height - h) / 2, w, h);

  return ink(ctx);
}

export function checkSocialPlate(card: Image, still?: Image) {
  const ctx = createCanvas(width, height).getContext('2d');
  ctx.drawImage(card, -plateBox.x, -plateBox.y);

  const actual = ink(ctx);

  // Even the ornament fallback for a newly added film must be visible.
  if (!still) return;

  const expected = assertPlateInk(still);
  let shared = 0;
  let total = 0;

  for (let i = 0; i < expected.length; i++) {
    shared += Math.min(actual[i]!, expected[i]!);
    total += actual[i]! + expected[i]!;
  }

  const overlap = 2 * shared / total;

  assert.ok(overlap >= 0.75, `Social card does not match its plate (${Math.round(overlap * 100)}% overlap)`);

  return Bun.hash.xxHash64(expected);
}
