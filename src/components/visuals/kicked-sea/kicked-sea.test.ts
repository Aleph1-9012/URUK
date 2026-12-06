import { expect, test } from 'bun:test';
import { computeFilmData, derivative, ISLAND_RING_OFFSETS, ISLAND_X, islandExcursion, K_SEA, operatorGrowth, SHORTFALL_STEPS, step, torusDistance, transferMatrix, wrap, type Matrix, type Point } from './math';
import { CUES, FILM_DURATION, SCENES, TIMELINE } from './story';
import { barBox, filmLayout, growthBox, rulerTarget } from './layout';
import { growthCarryPoint, growthCeilingDraw } from './growth-carry';

test('146: successive kicks wrap both torus coordinates and the inverse recovers the start', () => {
  for (const k of [0.05, K_SEA, 10, 1000]) {
    let point: Point = [0.15, 0.87];

    for (let n = 0; n < 64; n++) {
      const [x, y] = step(...point, k);

      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(1);

      const previousX = wrap(x - y);
      const previousY = wrap(y - k * Math.sin(2 * Math.PI * previousX));
      expect(torusDistance(point, [previousX, previousY])).toBeLessThan(1e-10);
      point = [x, y];
    }
  }
});

test('146: transfer growth agrees with independent singular values and never exceeds its ceiling', () => {
  for (const k of [0.05, K_SEA, 10, 1000]) {
    let point: Point = [0.17, 0.15];
    let product: Matrix = [1, 0, 0, 1];
    const growth = operatorGrowth(...point, k, 64);
    const logM = Math.log(2 * Math.PI * k + 4);

    for (let n = 1; n <= 8; n++) {
      const [a, b, c, d] = transferMatrix(point[0], k);
      expect(a * d - b * c).toBeCloseTo(1, 12);

      const native = derivative(point[0], k);
      expect(native[0] * native[3] - native[1] * native[2]).toBeCloseTo(1, 10);

      const [p, q, r, s] = product;
      product = [a * p + b * r, a * q + b * s, c * p + d * r, c * q + d * s];
      const [m, j, h, l] = product;
      const first = m * m + h * h;
      const second = j * j + l * l;
      const cross = m * j + h * l;
      const norm = Math.sqrt((first + second + Math.hypot(first - second, 2 * cross)) / 2);

      expect(growth[n]).toBeCloseTo(Math.log(norm) / logM, 10);
      point = step(...point, k);
    }

    for (const [n, value] of growth.entries()) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(n + 1e-10);
    }
  }
});

test('146: a start inside the elliptic island remains close and the outside start escapes', () => {
  const center: Point = [ISLAND_X, 0];
  let inner: Point = [ISLAND_X + 0.005, 0];
  let outer: Point = [ISLAND_X + 0.02, 0];
  let outerDistance = 0;

  expect(torusDistance(step(...center, K_SEA), center)).toBeLessThan(1e-12);

  for (let n = 0; n < 1000; n++) {
    expect(Math.abs(wrap(inner[0] - ISLAND_X + 0.5) - 0.5)).toBeLessThan(0.01);
    outerDistance = Math.max(outerDistance, torusDistance(outer, center));
    inner = step(...inner, K_SEA);
    outer = step(...outer, K_SEA);
  }

  expect(outerDistance).toBeGreaterThan(0.1);
});

test('146: computed shortfalls decrease with kick strength and an actual strip visit contracts', () => {
  const data = computeFilmData();

  for (const [index, sample] of data.statistics.entries()) {
    expect(sample.maxGrowthRate).toBeLessThanOrEqual(1);
    const previous = data.statistics[index - 1];

    for (const [scaleIndex, shortfall] of sample.shortfalls.entries()) {
      expect(shortfall).toBeGreaterThan(0);
      expect(shortfall).toBeLessThan(1);

      if (previous) expect(shortfall).toBeLessThan(previous.shortfalls[scaleIndex] ?? 0);
    }
  }

  const longest = SHORTFALL_STEPS.length - 1;
  expect(data.growth.islandShortfalls[longest]).toBeGreaterThan(0.99);

  const visit = data.strip.visitIndex;
  expect(visit).toBeGreaterThanOrEqual(0);
  const x = data.strip.points[2 * visit];
  if (x === undefined) throw new Error('The selected strip visit has no orbit point.');
  expect(Math.abs(2 * Math.PI * K_SEA * Math.cos(2 * Math.PI * x))).toBeLessThan(2);
  expect(data.strip.logs[visit]).toBeLessThan(0);
  expect(data.strip.nativeLogs[visit]).toBeLessThan(0);
});

test('146: the film follows the length rule and every subtitle remains readable', () => {
  expect(FILM_DURATION).toBeGreaterThanOrEqual(45000);
  expect(FILM_DURATION).toBeLessThanOrEqual(120000);

  for (const [index, cue] of CUES.entries()) {
    const letters = cue.text.replace(/\$[^$]+\$/g, 'xxxxx').length;
    const readThrough = cue.at + letters / 17 * 1000;

    if (index < CUES.length - 1) expect(TIMELINE.cueEnd(index)).toBeGreaterThanOrEqual(readThrough);

    // The paused closing picture retains its subtitle after the clock ends.
    expect(TIMELINE.cueAt(readThrough - 1)).toBe(index);
  }

  expect(SCENES.at(-1)?.title).toBe('Where it stands');
  expect(CUES.at(-1)?.text).toContain('"unreviewed"');
  expect(TIMELINE.cueAt(FILM_DURATION + 5000)).toBe(CUES.length - 1);
});

test('146: plotted panels stay in the stage and the closing cards clear the chart', () => {
  for (const [width, height] of [[248, 310], [318, 397.5], [599, 748.75], [600, 450], [880, 550], [1100, 687.5]] as const) {
    const compactMap = filmLayout(width, height, 81500).map;

    for (let time = 0; time <= FILM_DURATION; time += 250) {
      const layout = filmLayout(width, height, time);
      const { tall, map, dial, chart, cards } = layout;

      for (const box of [map, dial, chart, cards]) {
        expect(box.w).toBeGreaterThan(0);
        expect(box.h).toBeGreaterThan(0);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(width + 1e-9);
        expect(box.y + box.h).toBeLessThanOrEqual(height + 1e-9);
      }

      if (time >= 110500) expect(chart.y + chart.h).toBeLessThanOrEqual(cards.y);

      if (tall && time >= 81500) {
        expect(map.w).toBe(compactMap.w);
        expect(map.h).toBe(compactMap.h);

        // Both endpoints must have enough room during a plot carry: the
        // renderer interpolates between these same boxes.
        const plots = time < 86500 ? [growthBox(layout)]
          : time < 88600 ? [growthBox(layout), barBox(layout)]
          : time < 97500 ? [barBox(layout)]
          : time < 98900 ? [barBox(layout), rulerTarget(layout)]
          : [rulerTarget(layout)];

        for (const plot of plots) expect(plot.h).toBeGreaterThanOrEqual(90);
      }
    }
  }
});

test('146: the drawn ceiling stays above the computed growth points from its first stroke through the bracket carry', () => {
  const data = computeFilmData();
  const first = data.statistics[0];
  const shortfall = first?.shortfalls.at(-1);

  if (shortfall === undefined) throw new Error('The starting shortfall is missing.');

  for (const plot of [{ x: 36, y: 90, w: 195, h: 100 }, { x: 500, y: 52, w: 340, h: 370 }]) {
    for (let time = 81500; time <= 88600; time += 50) {
      for (const trace of [data.growth.sea, data.growth.island]) {
        for (const [n, value] of trace.entries()) {
          const point = growthCarryPoint(plot, time, n, value, shortfall);
          const ceiling = growthCarryPoint(plot, time, n, n, shortfall);

          expect(point.x).toBe(ceiling.x);
          expect(point.y).toBeGreaterThanOrEqual(ceiling.y - 1e-9);
        }

        // The visible ceiling's tip can lie between two sampled time indices.
        // Interpolate the same line segment the renderer draws at that abscissa.
        const through = 64 * growthCeilingDraw(time);
        const left = Math.floor(through);
        const right = Math.ceil(through);
        const a = trace[left];
        const b = trace[right];

        if (a === undefined || b === undefined) throw new Error('Growth sample at the ceiling tip is missing.');

        const estimate = a + (b - a) * (through - left);
        const point = growthCarryPoint(plot, time, through, estimate, shortfall);
        const ceiling = growthCarryPoint(plot, time, through, through, shortfall);

        expect(point.y).toBeGreaterThanOrEqual(ceiling.y - 1e-9);
      }
    }
  }
});

test('146: every magnified island orbit stays inside its measured extent over 20,000 kicks', () => {
  for (const offset of ISLAND_RING_OFFSETS) {
    const { maxDx, maxDy } = islandExcursion(offset, 20000);

    expect(maxDx).toBeLessThanOrEqual(0.051);
    expect(maxDy).toBeLessThanOrEqual(0.063);
  }

  const escaped = islandExcursion(0.020, 20000);
  expect(Math.max(escaped.maxDx, escaped.maxDy)).toBeGreaterThan(0.07);
});
