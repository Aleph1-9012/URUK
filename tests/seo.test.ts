import { expect, test } from 'bun:test';
import { canonical, resultTitle } from '../src/lib/site';

test('canonical URLs only retain the public path when navigation state is present', () => {
  expect(canonical('/')).toBe('https://uruk.page/');
  expect(canonical('/results/?status=approved')).toBe('https://uruk.page/results/');
  expect(canonical('/results/074?sources=open#sources')).toBe('https://uruk.page/results/074/');
  expect(canonical('/how-we-check/')).toBe('https://uruk.page/how-we-check/');
});

test('result titles drop qualifiers before sacrificing any of the mathematical topic', () => {
  expect(resultTitle('The Kakeya problem', '074')).toBe('The Kakeya problem Explained — Trench 074 · Uruk');

  const medium = 'Periodic tiling in three dimensions';
  const long = 'The Partition Principle and the Axiom of Choice';

  expect(resultTitle(medium, '155')).toBe(`${medium} — Trench 155 · Uruk`);
  expect(resultTitle(long, '244')).toBe(`${long} · 244 · Uruk`);
  expect(resultTitle('The distribution of prime numbers in exceptional arithmetic progressions', '999'))
    .toBe('The distribution of prime numbers… · 999 · Uruk');
});
