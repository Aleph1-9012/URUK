import { join } from 'node:path';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { approvalScope, statusKind, type ReviewStatus } from '../../content/review-status';
import { plateBox } from './plate';

export interface SocialCard {
  headline: string;
  trench?: { family: string; status: ReviewStatus; still?: string };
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

  const paper = createCanvas(1200, 630);
  const sheet = paper.getContext('2d');

  sheet.fillStyle = '#e7e5e0';
  sheet.fillRect(0, 0, paper.width, paper.height);
  sheet.globalAlpha = 0.72;
  sheet.drawImage(texture, 0, 0, paper.width, paper.height);
  sheet.globalAlpha = 1;
  sheet.drawImage(logo, 58, 74, 146, 49);

  // A clean mount behind the drawing keeps fine ink away from the clay grain.
  sheet.fillRect(590, 54, 554, 522);
  sheet.strokeStyle = '#1c1a17';
  sheet.lineWidth = 2;
  sheet.strokeRect(590, 54, 554, 522);
  sheet.lineWidth = 1;
  sheet.strokeRect(596.5, 60.5, 541, 509);
  sheet.fillStyle = '#5f584d';
  sheet.font = '22px UrukElite';
  sheet.textAlign = 'center';
  sheet.fillText('PLATE I', 867, 102);
  sheet.fillRect(631, 94, 157, 1);
  sheet.fillRect(946, 94, 157, 1);

  return { canvas, paper, frame };
}

let plate: ReturnType<typeof preparePlate> | undefined;

function drawHeadline(ctx: SKRSContext2D, text: string, split: boolean) {
  ctx.font = 'italic 100px UrukAlegreya';

  const words = text.split(/\s+/u);
  let lines = [text];
  let size = 0;
  let score = 0;

  // Prefer larger type and similar line lengths. Allow for italic overhangs.
  const leading = 1.08;
  const width = split ? 482 : 520;
  const height = split ? 262 : 226;

  function consider(...candidate: string[]) {
    const widths = candidate.map((line) => ctx.measureText(line).width);
    const longest = Math.max(...widths);
    const fontSize = Math.min(98, width * 100 / longest, height / (leading * candidate.length));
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
  const baseline = (split ? 305 : 285) + size / 4 - (lines.length - 1) * lineHeight / 2;

  ctx.font = `italic ${size}px UrukAlegreya`;
  lines.forEach((line, i) => ctx.fillText(line, 59, baseline + i * lineHeight));
}

function drawTrench(ctx: SKRSContext2D, trench: NonNullable<SocialCard['trench']>, still: Image, frame: Image) {
  const { family, status } = trench;
  const { x, y, width, height } = plateBox;
  const scale = Math.min(width / still.width, height / still.height);
  const w = scale * still.width;
  const h = scale * still.height;

  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(still, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.font = '30px UrukElite';
  ctx.fillStyle = '#28486e';
  ctx.fillText(`· TRENCH ${family}`, 229, 112);

  const scope = approvalScope(family, status);
  const kind = statusKind(status);
  const center = scope ? 496 : 516;
  const label = status.toUpperCase();

  ctx.font = '27px UrukElite';
  ctx.fillStyle = '#1c1a17';
  ctx.drawImage(frame, 52, center - 35, ctx.measureText(label).width + 82, 70);
  ctx.fillText(label, 106, center + 11);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(83, center, 10, 0, Math.PI * 2);
  ctx.stroke();

  if (kind === 'approved') ctx.fill();

  if (kind === 'under-review') {
    ctx.beginPath();
    ctx.arc(83, center, 10, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();
  }

  if (kind === 'disputed') {
    ctx.beginPath();
    ctx.moveTo(76, center + 7);
    ctx.lineTo(90, center - 7);
    ctx.stroke();
  }

  if (scope) {
    ctx.font = 'italic 28px UrukAlegreya';
    ctx.fillText(scope, 60, 561);
  }
}

export async function renderCard({ headline, trench }: SocialCard) {
  const background = await (plate ??= preparePlate());
  const still = trench?.still && await loadImage(trench.still);
  const canvas = createCanvas(1200, 630);
  const ctx = canvas.getContext('2d');

  ctx.lang = 'en';
  ctx.drawImage(still ? background.paper : background.canvas, 0, 0);
  ctx.fillStyle = '#1c1a17';
  drawHeadline(ctx, headline, Boolean(still));

  if (trench && still) {
    drawTrench(ctx, trench, still, background.frame);
  } else if (trench) {
    ctx.font = '26px UrukElite';

    const status = trench.status.toUpperCase();
    const frameWidth = ctx.measureText(status).width + 43;
    const start = 1140 - frameWidth;

    ctx.drawImage(background.frame, start, 53, frameWidth, 66);
    ctx.fillText(status, start + 22, 96);
    ctx.textAlign = 'right';
    ctx.fillText(`TRENCH ${trench.family}`, start - 36, 96);
  }

  return canvas.encode('jpeg', still ? 94 : 89);
}
