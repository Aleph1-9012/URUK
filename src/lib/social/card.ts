import { join } from 'node:path';
import { createCanvas, GlobalFonts, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import type { ReviewStatus } from '../../content/review-status';

export interface SocialCard {
  headline: string;
  trench?: { family: string; status: ReviewStatus };
}

const assets = join(process.cwd(), 'src/assets');

async function preparePlate() {
  const serif = GlobalFonts.registerFromPath(join(assets, 'fonts/alegreya-italic-core.woff2'), 'UrukAlegreya');
  const label = GlobalFonts.registerFromPath(join(assets, 'fonts/special-elite-regular-core.woff2'), 'UrukElite');

  if (!serif || !label) throw new Error('Could not load Uruk preview fonts');

  const [texture, woodcut, water, logo, frame] = await Promise.all([
    loadImage(join(assets, 'hero/texture-desktop-1440.webp')),
    loadImage(join(assets, 'hero/engraving-760.webp')),
    loadImage(join(assets, 'hero/water-1440.webp')),
    loadImage(join(assets, 'logo/uruk.svg')),
    loadImage(join(assets, 'status/stylus-case.png')),
  ]);

  const canvas = createCanvas(1200, 630);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e7e5e0';
  ctx.fillRect(0, 0, 1200, 630);
  ctx.drawImage(texture, 0, 0, 1200, 430);
  // Extend the plain left edge of the reflection to keep the horizon continuous.
  ctx.drawImage(water, 0, 0, 1, 325, 0, 430, 340, 229);
  ctx.drawImage(water, 340, 430, 1016, 229);
  ctx.drawImage(woodcut, 608, 167, 536, 269);
  ctx.drawImage(logo, 60, 55, 180, 61);

  return { canvas, frame };
}

let plate: ReturnType<typeof preparePlate> | undefined;

function drawHeadline(ctx: SKRSContext2D, text: string) {
  ctx.font = 'italic 100px UrukAlegreya';

  const words = text.split(/\s+/u);
  let lines = [text];
  let size = 0;
  let score = 0;

  // Fit the title into 520 × 226 px. Prefer larger type and similar line lengths.
  const leading = 1.08;

  function consider(...candidate: string[]) {
    const widths = candidate.map((line) => ctx.measureText(line).width);
    const longest = Math.max(...widths);
    const fontSize = Math.min(98, 520 * 100 / longest, 226 / (leading * candidate.length));
    const balance = Math.min(...widths) / longest;
    const weight = fontSize * (0.85 + 0.15 * balance);

    if (weight > score) {
      lines = candidate;
      size = fontSize;
      score = weight;
    }
  }

  consider(text);

  for (let i = 1; i < words.length; i++) {
    const first = words.slice(0, i).join(' ');
    consider(first, words.slice(i).join(' '));

    for (let j = i + 1; j < words.length; j++) {
      consider(first, words.slice(i, j).join(' '), words.slice(j).join(' '));
    }
  }

  const lineHeight = size * leading;
  const baseline = 285 + size / 4 - (lines.length - 1) * lineHeight / 2;

  ctx.font = `italic ${size}px UrukAlegreya`;
  lines.forEach((line, i) => ctx.fillText(line, 59, baseline + i * lineHeight));
}

export async function renderCard({ headline, trench }: SocialCard) {
  const background = await (plate ??= preparePlate());
  const canvas = createCanvas(1200, 630);
  const ctx = canvas.getContext('2d');

  ctx.lang = 'en';
  ctx.drawImage(background.canvas, 0, 0);
  ctx.fillStyle = '#1c1a17';
  drawHeadline(ctx, headline);

  if (trench) {
    ctx.font = '26px UrukElite';

    const status = trench.status.toUpperCase();
    const frameWidth = ctx.measureText(status).width + 43;
    const start = 1140 - frameWidth;

    ctx.drawImage(background.frame, start, 53, frameWidth, 66);
    ctx.fillText(status, start + 22, 96);
    ctx.textAlign = 'right';
    ctx.fillText(`TRENCH ${trench.family}`, start - 36, 96);
  }

  return canvas.encode('jpeg', 89);
}
