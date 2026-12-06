import { mix, progress, smooth } from '../../../lib/animation';
import type { FilmData, Matrix, OrbitPair, Stretch, SweepFrame } from './math';
import { K_SEA, RATE_THRESHOLD, TAU, step } from './math';
import type { Layout } from './layout';
import { arrow, circle, clip, hatch, interpolateBox, interpolatePoint, PointRaster, sample, segment, strokeBox, tag, tagRows, torusPoint, type Box, type Colors, type Point } from './drawing';

function at(box: Box, points: Float32Array, index: number): Point {
  return torusPoint(box, sample(points, index * 2), sample(points, index * 2 + 1));
}

export function sweepSample(data: FilmData, time: number): SweepFrame {
  const index = Math.round(smooth(time, 11500, 22400) * (data.frames.length - 1));
  const frame = data.frames[index];

  if (!frame) throw new Error('Missing a kick-sweep frame.');

  return frame;
}

export function pairStep(time: number): number {
  const revealed = time < 53200 ? progress(time, 49200, 53200) * 16 : 16 + progress(time, 53200, 55000) * 48;

  return Math.min(64, Math.floor(revealed));
}

function outlineIsland(pen: CanvasRenderingContext2D, box: Box, outer: FilmData['island']['outer'], colors: Colors, size: number, tall: boolean, narrow: boolean): void {
  const spot = torusPoint(box, ...outer);
  const left = Math.max(size * 1.8, box.x - 19);

  if (tall && narrow) {
    // On the smallest phones the two vertical names would meet in the gutter.
    // Bring this leader up from the bottom-left instead, next to ANGLE.
    const x = Math.max(3, box.x - 20);
    const y = box.y + box.h;
    segment(pen, { x: box.x + 3, y: y + 1 }, spot, colors.muted, .7);
    tag(pen, 'ISLAND', x, y + 9, size, colors.ink, 'left');
  } else if (narrow) {
    segment(pen, { x: box.x - 4, y: spot.y }, spot, colors.muted, .7);
    pen.save();
    pen.translate(box.x - 11, spot.y);
    pen.rotate(-Math.PI / 2);
    tag(pen, 'ISLAND', 0, 0, size, colors.ink);
    pen.restore();
  } else {
    segment(pen, { x: left + size * 1.8, y: spot.y }, spot, colors.muted, .7);
    tag(pen, 'ISLAND', left, spot.y, size, colors.ink);
  }
}

function drawAxisNames(pen: CanvasRenderingContext2D, map: Box, colors: Colors, tall: boolean): void {
  const font = tall ? 9.5 : 11;

  tag(pen, 'ANGLE →', map.x + map.w / 2, map.y + map.h + 9, font, colors.ink);
  pen.save();
  pen.translate(map.x - 11, map.y + Math.max(18, map.h * .25));
  pen.rotate(-Math.PI / 2);
  tag(pen, 'SPEED ↑', 0, 0, font, colors.ink);
  pen.restore();
}

function drawOpeningEdges(pen: CanvasRenderingContext2D, map: Box, time: number, colors: Colors, tall: boolean): void {
  const middleX = map.x + map.w / 2;
  const middleY = map.y + map.h / 2;
  const span = smooth(time, 1800, 4600) * 13;
  const font = tall ? 9.5 : 11;

  if (span > 0) {
    arrow(pen, { x: middleX - span, y: map.y + 4 }, { x: middleX + span, y: map.y + 4 }, colors.muted, .8, 4);
    arrow(pen, { x: middleX - span, y: map.y + map.h - 4 }, { x: middleX + span, y: map.y + map.h - 4 }, colors.muted, .8, 4);
    arrow(pen, { x: map.x + 4, y: middleY + span }, { x: map.x + 4, y: middleY - span }, colors.muted, .8, 4);
    arrow(pen, { x: map.x + map.w - 4, y: middleY + span }, { x: map.x + map.w - 4, y: middleY - span }, colors.muted, .8, 4);
  }

  if (time >= 3800) tag(pen, 'EDGES GLUED: A TORUS', middleX, map.y - 10, font, colors.ink);
}

function paintRates(pen: CanvasRenderingContext2D, map: Box, data: FilmData['rates'], time: number, colors: Colors): void {
  const cell = map.w / data.size;
  const shown = smooth(time, 56000, 57700);
  clip(pen, { ...map, w: map.w * shown });
  pen.fillStyle = colors.ink;
  pen.globalAlpha = .13;
  pen.beginPath();

  for (let row = 0; row < data.size; row++) {
    for (let column = 0; column < data.size; column++) {
      if (sample(data.values, row * data.size + column) < RATE_THRESHOLD) continue;

      pen.rect(map.x + column * cell, map.y + map.h - (row + 1) * cell, cell + .05, cell + .05);
    }
  }

  pen.fill();
  pen.restore();
}

function drawStarts(pen: CanvasRenderingContext2D, map: Box, starts: Float32Array, time: number, colors: Colors): void {
  for (let index = 0; index < starts.length / 2; index++) {
    const elapsed = time - 23500 - index * 260;

    if (elapsed < 0) continue;

    let x = sample(starts, index * 2);
    let y = sample(starts, index * 2 + 1);
    const length = Math.min(18, Math.floor(elapsed / 155));
    let current = torusPoint(map, x, y);

    for (let n = 0; n < length; n++) {
      [x, y] = step(x, y, K_SEA);
      current = torusPoint(map, x, y);
      circle(pen, current, 1.2, colors.ink, true);
    }

    circle(pen, current, 3.4, colors.paper, true);
    circle(pen, current, 3.4, colors.ink, false, 1.1);
  }
}

function drawPair(pen: CanvasRenderingContext2D, map: Box, pair: OrbitPair, n: number, colors: Colors, island: boolean): void {
  const first = at(map, pair.first, n);
  const second = at(map, pair.second, n);
  const gap = Math.hypot(first.x - second.x, first.y - second.y);

  if (gap < map.w * .35) segment(pen, first, second, colors.ink, .8, island ? [2, 2] : []);

  circle(pen, first, island ? 4.8 : 4.1, colors.paper, true);
  circle(pen, first, island ? 4.8 : 4.1, colors.ink, false, 1.25);
  circle(pen, second, 2, colors.ink, true);
}

function multiply(first: Matrix, second: Matrix): Matrix {
  return [
    first[0] * second[0] + first[1] * second[2],
    first[0] * second[1] + first[1] * second[3],
    first[2] * second[0] + first[3] * second[2],
    first[2] * second[1] + first[3] * second[3],
  ];
}

function stretchCorners(stretch: Stretch, map: Box): Point[][] {
  const product = multiply(stretch.second, stretch.first);
  const matrices: Matrix[] = [[1, 0, 0, 1], stretch.first, product];
  const centers = [stretch.center, stretch.next, stretch.after];
  const radius = .21 / Math.max(...matrices.map(matrix => Math.max(Math.abs(matrix[0]) + Math.abs(matrix[1]), Math.abs(matrix[2]) + Math.abs(matrix[3]))));
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

  return matrices.map((matrix, index) => {
    const center = centers[index];

    if (!center) throw new Error('Missing a linearized patch centre.');

    const base = torusPoint(map, ...center);

    return corners.map(([u, v]) => ({
      x: base.x + radius * (matrix[0] * u + matrix[1] * v) * map.w,
      y: base.y - radius * (matrix[2] * u + matrix[3] * v) * map.h,
    }));
  });
}

function drawStretch(pen: CanvasRenderingContext2D, map: Box, stretch: Stretch, time: number, colors: Colors): void {
  const frames = stretchCorners(stretch, map);
  const first = frames[0];
  const second = frames[1];
  const third = frames[2];

  if (!first || !second || !third) throw new Error('Missing the linearized patches.');

  const move = time < 67700 ? smooth(time, 64400, 66400) : smooth(time, 68300, 70300);
  const from = time < 67700 ? first : second;
  const to = time < 67700 ? second : third;
  const current = from.map((point, index) => {
    const destination = to[index];

    if (!destination) throw new Error('Missing the next patch corner.');

    return interpolatePoint(point, destination, move);
  });
  pen.beginPath();

  for (const [index, point] of current.entries()) {
    if (index === 0) pen.moveTo(point.x, point.y);
    else pen.lineTo(point.x, point.y);
  }

  pen.closePath();
  pen.fillStyle = colors.paper;
  pen.strokeStyle = colors.paper;
  pen.lineWidth = 3.8;
  pen.fill();
  pen.stroke();
  pen.strokeStyle = colors.ink;
  pen.lineWidth = 1.45;
  pen.stroke();

  if (move < .1 && time < 67700) {
    const point = torusPoint(map, ...stretch.center);
    circle(pen, point, 5, colors.ink, false, .85);
  }
}

function stripBands(map: Box): [Box, Box] {
  const half = Math.asin(2 / (TAU * K_SEA)) / TAU;
  const width = half * 2 * map.w;
  return [
    { x: map.x + (.25 - half) * map.w, y: map.y, w: width, h: map.h },
    { x: map.x + (.75 - half) * map.w, y: map.y, w: width, h: map.h },
  ];
}

function drawStripBands(pen: CanvasRenderingContext2D, map: Box, time: number, colors: Colors): void {
  const height = map.h * smooth(time, 72000, 72800);

  for (const band of stripBands(map)) {
    const box = { ...band, h: height };
    pen.fillStyle = colors.paper;
    pen.globalAlpha = .56;
    pen.fillRect(box.x, box.y, box.w, box.h);
    pen.globalAlpha = 1;
    hatch(pen, box, colors.muted, 5, .65);
    strokeBox(pen, box, colors.muted, .7);
  }
}

function drawStripMotion(pen: CanvasRenderingContext2D, map: Box, trace: FilmData['strip'], time: number, colors: Colors): void {
  const first = Math.max(0, trace.visitIndex - 3);
  const visit = trace.visitIndex;
  const local = time < 76200 ? progress(time, 72800, 75000) * (visit - first) : (visit - first) + progress(time, 76200, 77400);
  const index = first + local;
  const n = Math.min(visit + 1, Math.floor(index));
  const from = at(map, trace.points, n);
  const next = at(map, trace.points, Math.min(visit + 1, n + 1));
  const fraction = index - n;
  // A torus jump is discrete; the arrow is carried continuously only inside one unwrapped patch.
  const center = Math.hypot(from.x - next.x, from.y - next.y) < map.w * .3 ? interpolatePoint(from, next, fraction) : from;
  const ux = sample(trace.vectors, 2 * n);
  const uy = sample(trace.vectors, 2 * n + 1);
  const nextUx = sample(trace.vectors, 2 * Math.min(n + 1, visit + 1));
  const nextUy = sample(trace.vectors, 2 * Math.min(n + 1, visit + 1) + 1);
  let peak = 0;
  let growth = 0;
  let current = 0;

  for (let step = first; step <= visit; step++) {
    if (step < n) current += sample(trace.nativeLogs, step);
    growth += sample(trace.nativeLogs, step);
    peak = Math.max(peak, growth);
  }

  if (n <= visit) current += fraction * sample(trace.nativeLogs, n);

  const length = map.w * .18 * Math.exp(current - peak);
  const vx = mix(ux, nextUx, fraction);
  const vy = mix(uy, nextUy, fraction);
  const norm = Math.max(1e-9, Math.hypot(vx, vy));
  const tip = { x: center.x + length * vx / norm, y: center.y - length * vy / norm };
  circle(pen, center, 3.3, colors.paper, true);
  circle(pen, center, 3.3, colors.ink, false, 1.15);
  // The tangent arrow wraps at the same identified edges as the orbit.
  for (const dx of [-map.w, 0, map.w]) {
    for (const dy of [-map.h, 0, map.h]) {
      const start = { x: center.x + dx, y: center.y + dy };
      const end = { x: tip.x + dx, y: tip.y + dy };
      arrow(pen, start, end, colors.paper, 3.6, 5);
      arrow(pen, start, end, colors.ink, 1.7, 5);
    }
  }

  if (n >= visit) {
    const visitSpot = at(map, trace.points, visit);
    circle(pen, visitSpot, 6.5, colors.ink, false, .9);
  }
}

export function insetSource(map: Box, data: Pick<FilmData['inset'], 'box'>): Box {
  const source = data.box;
  return {
    x: map.x + source.x * map.w,
    y: map.y + (1 - source.y - source.h) * map.h,
    w: source.w * map.w,
    h: source.h * map.h,
  };
}

export function drawInset(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData['inset'], time: number, colors: Colors, raster: PointRaster): void {
  const source = insetSource(layout.map, data);
  const chart = layout.chart;
  const show = smooth(time, 42000, 43700) * (1 - smooth(time, 48500, 49200));
  const size = Math.min(chart.w * (layout.tall ? .45 : .84), Math.max(20, chart.h - (layout.tall ? 14 : 68)));
  const destination: Box = {
    x: chart.x + (layout.tall ? 14 : (chart.w - size) / 2),
    y: chart.y + (layout.tall ? 6 : 40),
    w: size,
    h: size,
  };
  const outOfMap = { x: layout.width - 11, y: source.y, w: 7, h: 7 };
  const belowDial = { ...outOfMap, y: destination.y };
  const box = layout.tall
    ? show < .28 ? interpolateBox(source, outOfMap, show / .28)
      : show < .60 ? interpolateBox(outOfMap, belowDial, (show - .28) / .32)
      : interpolateBox(belowDial, destination, (show - .60) / .40)
    : interpolateBox(source, destination, show);

  if (show < .01) return;

  pen.fillStyle = colors.paper;
  pen.fillRect(box.x, box.y, box.w, box.h);
  raster.draw(pen, box, data.points, colors, data.box, data.points.length / 2, .48);
  strokeBox(pen, box, colors.ink, 1);

  if (time >= 43700 && time < 48500) {
    const font = layout.tall ? 10 : 13;
    const textX = layout.tall ? chart.x + chart.w * .73 : chart.x + chart.w / 2;
    const top = layout.tall ? chart.y + Math.min(12, chart.h * .04) : chart.y + 4;
    if (layout.tall) {
      tagRows(pen, '×8 ZOOM\nMORE DOTS DO NOT SETTLE IT', textX, top + size * .19, chart.w * .42, font, colors.ink);
    } else {
      tag(pen, '×8 ZOOM · MORE DOTS DO NOT SETTLE IT', textX, top + 7, font, colors.ink);
    }
  }
}

/** The view of the elliptic core and surrounding chaotic trajectories. */
export function drawIslandInset(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData['island'], time: number, colors: Colors, seaRaster: PointRaster, ringRaster: PointRaster): void {
  const source = insetSource(layout.map, data);
  const chart = layout.chart;
  const show = smooth(time, 22500, 24000) * (1 - smooth(time, 28000, 29000));
  const size = Math.min(chart.w * (layout.tall ? .45 : .94), chart.h - (layout.tall ? 16 : 48));
  const destination: Box = {
    x: chart.x + (layout.tall ? 14 : (chart.w - size) / 2),
    y: chart.y + (layout.tall ? 14 : 24),
    w: size,
    h: size,
  };
  const outOfMap = { x: layout.width - 11, y: source.y, w: 7, h: 7 };
  const belowDial = { ...outOfMap, y: destination.y };
  const box = layout.tall
    ? show < .28 ? interpolateBox(source, outOfMap, show / .28)
      : show < .60 ? interpolateBox(outOfMap, belowDial, (show - .28) / .32)
      : interpolateBox(belowDial, destination, (show - .60) / .40)
    : interpolateBox(source, destination, show);

  if (show < .01) return;

  pen.fillStyle = colors.paper;
  pen.fillRect(box.x, box.y, box.w, box.h);
  seaRaster.draw(pen, box, data.sea, { ...colors, ink: colors.muted }, data.box, data.sea.length / 2, .12);
  ringRaster.draw(pen, box, data.rings, colors, data.box, data.rings.length / 2, .85, layout.tall ? 2 : 1);
  strokeBox(pen, box, colors.ink, 1);

  if (time >= 24000 && time < 28000) {
    const factor = (size / source.w).toFixed(1);
    tag(pen, `ISLAND · ×${factor}`, box.x + box.w / 2, box.y - 7, layout.tall ? 9.5 : 13, colors.ink);
  }
}

function drawStripKey(pen: CanvasRenderingContext2D, layout: Layout, colors: Colors): void {
  const { map, dial, tall } = layout;
  const message = 'STRIPS: |2πk cos 2πx| < 2\nWIDTH CHOSEN FOR THE PICTURE';

  if (tall) {
    const left = map.x + map.w + 4;
    const width = layout.width - left - 4;
    const text = 'STRIPS:\n|2πk cos\n2πx| < 2\nWIDTH CHOSEN\nFOR THE PICTURE';
    tagRows(pen, text, left + width / 2, map.y + 7, width, 9.5, colors.ink);
  } else {
    tagRows(pen, message, map.x + map.w / 2, dial.y + dial.h + 3, map.w + 10, 12, colors.ink);
  }
}

export function drawMap(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData, time: number, frame: SweepFrame, colors: Colors, raster: PointRaster, ringRaster: PointRaster): void {
  const { map, tall } = layout;
  const opening = time < 11500;
  const font = tall ? 9.5 : 11.5;
  const count = Math.min(data.opening.length / 2, 1 + Math.floor(time / 1000));
  clip(pen, map);

  if (opening) {
    raster.draw(pen, map, data.opening, colors, undefined, count);

    for (let index = 0; index < count; index++) {
      const point = at(map, data.opening, index);
      circle(pen, point, 1.5, colors.ink, true);
      if (index === 0) continue;
      const previous = at(map, data.opening, index - 1);
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < map.w * .43) segment(pen, previous, point, colors.muted, .7);
    }

    circle(pen, at(map, data.opening, count - 1), 3, colors.ink, false, .95);
  } else {
    if (time >= 56000 && time < 63000) paintRates(pen, map, data.rates, time, colors);

    const compactSea = tall ? smooth(time, 80000, 81500) : 0;
    raster.draw(pen, map, frame.points, colors, undefined, frame.points.length / 2, mix(.42, .22, compactSea));

    if (compactSea > 0) {
      ringRaster.draw(pen, map, data.island.rings, colors);
      // Reflect the computed left-island trajectories by the map's exact
      // symmetry (x,y) -> (1-x,1-y) for the right island.
      pen.save();
      pen.translate(2 * map.x + map.w, 2 * map.y + map.h);
      pen.rotate(Math.PI);
      ringRaster.draw(pen, map, data.island.rings, colors);
      pen.restore();
    }

    if (time >= 23500 && time < 29000) drawStarts(pen, map, data.starts, time, colors);

    if (time >= 49200 && time < 63000) {
      drawPair(pen, map, data.seaPair, pairStep(time), colors, false);
      drawPair(pen, map, data.islandPair, pairStep(time), colors, true);
    }

    if (time >= 63000 && time < 72000) drawStretch(pen, map, data.stretch, time, colors);

    if (time >= 72000 && time < 80000) {
      drawStripBands(pen, map, time, colors);
      drawStripMotion(pen, map, data.strip, time, colors);
    }

    if (time >= 42000 && time < 49200) strokeBox(pen, insetSource(map, data.inset), colors.ink, 1.15);
    if (time >= 22500 && time < 29000) strokeBox(pen, insetSource(map, data.island), colors.ink, 1.15);
  }

  pen.restore();
  strokeBox(pen, map, colors.ink, 1);
  drawAxisNames(pen, map, colors, tall);

  if (time < 10500) {
    drawOpeningEdges(pen, map, time, colors, tall);
  } else if (time >= 22500 && time < 42000) {
    tag(pen, 'CHAOTIC SEA', map.x + map.w / 2, map.y - 8, font, colors.ink);
    outlineIsland(pen, map, data.island.outer, colors, tall ? 9.5 : 10, tall, tall ? layout.width < 300 : layout.width < 800);
  } else if (time >= 56000 && time < 63000) {
    tag(pen, 'FINITE RATE ≥ 0.05', map.x + map.w / 2, map.y - 8, font, colors.ink);
    outlineIsland(pen, map, data.island.outer, colors, font, tall, tall ? layout.width < 300 : layout.width < 800);
  } else if (time >= 63000 && time < 72000) {
    tag(pen, 'LINEARIZED PATCH · STRETCHED AT EACH STEP', map.x + map.w / 2, map.y - 8, font, colors.ink);
  } else if (time >= 72000 && time < 80000) {
    tag(pen, 'TWO CANCELLATION STRIPS', map.x + map.w / 2, map.y - 8, font, colors.ink);
    drawStripKey(pen, layout, colors);
  } else if (time >= 97500) {
    tag(pen, 'k = 1.05', map.x + map.w / 2, map.y - 6, font, colors.ink);

    if (!tall) outlineIsland(pen, map, data.island.outer, colors, 10, false, layout.width < 800);
  } else if (time >= 49200) {
    tag(pen, 'k = 1.05 · SEA AND ISLAND', map.x + map.w / 2, map.y - 8, font, colors.ink);
  }
}
