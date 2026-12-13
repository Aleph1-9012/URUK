import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { expect, test } from 'bun:test';
import { assertPlateInk, checkSocialPlate, checkTrenchLayout } from '../scripts/check-social-plate';
import { renderCard } from '../src/lib/social/card';
import { plateBox, socialPlatePath } from '../src/lib/social/plate';

const { x, y, width, height } = plateBox;

async function still(paper: string, offset?: number) {
  const frame = createCanvas(2 * width, height);
  const ctx = frame.getContext('2d');

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, frame.width, frame.height);

  if (offset !== undefined) {
    ctx.strokeStyle = '#1c1a17';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(offset, height / 2, height / 3, 0, 2 * Math.PI);
    ctx.stroke();
  }

  return loadImage(await frame.encode('webp', 92));
}

async function jpeg(image?: Image) {
  const card = createCanvas(1200, 630);
  const ctx = card.getContext('2d');

  ctx.fillStyle = '#e7e5e0';
  ctx.fillRect(0, 0, card.width, card.height);
  ctx.fillStyle = '#1c1a17';
  ctx.fillRect(60, 200, 380, 100);

  if (image) ctx.drawImage(image, x, y + height / 4, width, height / 2);

  return loadImage(await card.encode('jpeg', 90));
}

test('an empty capture or card plate fails even when the headline is dark', async () => {
  const paper = await still('#e7e5e0');
  const black = await still('#111');
  const source = await still('#e7e5e0', width);
  const blank = await jpeg();

  expect(() => assertPlateInk(paper)).toThrow(/Blank/);
  expect(() => assertPlateInk(black)).toThrow(/Blank/);
  expect(() => checkSocialPlate(blank, source)).toThrow(/Blank/);
  expect(() => checkSocialPlate(blank)).toThrow(/Blank/);
});

test('a compressed social card must show the expected diagram in its plate', async () => {
  const left = await still('#e7e5e0', width / 2);
  const right = await still('#e7e5e0', 1.5 * width);
  const card = await jpeg(left);

  expect(checkSocialPlate(card)).toBeUndefined();
  expect(() => checkSocialPlate(card, left)).not.toThrow();
  expect(() => checkSocialPlate(card, right)).toThrow(/does not match/);
});

test('a long headline and its review badge stay inside the social crop', async () => {
  const image = await renderCard({
    headline: 'The Partition Principle and the Axiom of Choice',
    trench: { family: '244', status: 'unreviewed', still: socialPlatePath('244') },
  });
  const card = await loadImage(image);

  expect(() => checkTrenchLayout(card)).not.toThrow();

  const clipped = createCanvas(1200, 630);
  clipped.getContext('2d').drawImage(card, -40, 0);
  const shifted = await loadImage(await clipped.encode('jpeg', 94));

  expect(() => checkTrenchLayout(shifted)).toThrow(/safe area/);
});

test('a new Trench without a captured still retains visible editorial artwork', async () => {
  const card = await loadImage(await renderCard({
    headline: 'A new topic',
    trench: { family: '999', status: 'unreviewed' },
  }));

  expect([card.width, card.height]).toEqual([1200, 630]);
  expect(() => checkSocialPlate(card)).not.toThrow();
});
