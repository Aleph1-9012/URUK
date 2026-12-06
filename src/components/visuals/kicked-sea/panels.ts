import { mix, smooth } from '../../../lib/animation';
import { drawText } from '../../plate/canvas/wrapped-text';
import type { FilmLabels } from '../../plate/labels';
import type { FilmData, SweepFrame } from './math';
import { ceiling, K_SEA, SHORTFALL_STEPS, TAU } from './math';
import { barBox, growthBox, plotBox, rulerTarget, type Layout } from './layout';
import { growthCarryPoint, growthCeilingDraw } from './growth-carry';
import { arrow, circle, clip, hatch, interpolateBox, interpolatePoint, sample, segment, strokeBox, tag, tagRows, type Box, type Colors, type Point } from './drawing';
import { pairStep } from './torus';

const CEILING_TAG = 'MAXIMAL STRETCHING';
const CEILING_GROWTH = Float32Array.from({ length: 65 }, (_, n) => n);

const FILES = ['StandardMapEntropy.lean', 'StandardMapLyapunov.lean', 'StandardMapComponents.lean'] as const;

function bottom(box: Box): number {
  return box.y + box.h;
}

function right(box: Box): number {
  return box.x + box.w;
}

function horizontal(box: Box, fraction: number): number {
  return box.x + box.w * fraction;
}

function vertical(box: Box, fraction: number): number {
  return bottom(box) - box.h * fraction;
}

function graphAxes(pen: CanvasRenderingContext2D, plot: Box, values: readonly number[], min: number, max: number, colors: Colors, font: number, horizontalAxis = true): void {
  segment(pen, { x: plot.x, y: plot.y }, { x: plot.x, y: bottom(plot) }, colors.ink, .9);
  if (horizontalAxis) segment(pen, { x: plot.x, y: bottom(plot) }, { x: right(plot), y: bottom(plot) }, colors.ink, .9);

  for (const value of values) {
    const y = vertical(plot, (value - min) / (max - min));
    segment(pen, { x: plot.x - 4, y }, { x: plot.x, y }, colors.muted, .7);
    tag(pen, value.toString().replace('-', '−'), plot.x - 7, y, font, colors.muted, 'right');
  }
}

function stepTicks(pen: CanvasRenderingContext2D, plot: Box, colors: Colors, font: number): void {
  for (const n of [0, 16, 32, 48, 64]) {
    const x = horizontal(plot, n / 64);
    segment(pen, { x, y: bottom(plot) }, { x, y: bottom(plot) + 3 }, colors.muted, .7);
    tag(pen, String(n), x, bottom(plot) + 10, font, colors.muted);
  }

  tag(pen, 'STEPS', right(plot), bottom(plot) + 22, font, colors.muted, 'right');
}

function lineGraph(pen: CanvasRenderingContext2D, values: Float32Array, limit: number, pointAt: (n: number, value: number) => Point, color: string, dash: readonly number[] = []): void {
  pen.save();
  pen.strokeStyle = color;
  pen.lineWidth = dash.length ? 1.15 : 1.55;
  pen.setLineDash(Array.from(dash));
  pen.beginPath();

  for (let n = 0; n <= limit; n++) {
    const point = pointAt(n, sample(values, n));

    if (n === 0) pen.moveTo(point.x, point.y);
    else pen.lineTo(point.x, point.y);
  }

  pen.stroke();
  pen.restore();
}

function curveKeys(pen: CanvasRenderingContext2D, plot: Box, font: number, colors: Colors, y: number, visits: boolean): void {
  const seaX = plot.x + 4;
  const oneRow = visits && plot.w >= 290;
  const islandX = plot.x + plot.w * (oneRow ? .28 : .43);
  segment(pen, { x: seaX, y }, { x: seaX + 16, y }, colors.ink, 1.5);
  tag(pen, 'SEA', seaX + 20, y, font, colors.ink, 'left');
  segment(pen, { x: islandX, y }, { x: islandX + 16, y }, colors.muted, 1.1, [3, 2]);
  tag(pen, 'ISLAND', islandX + 20, y, font, colors.muted, 'left');

  if (visits) {
    const x = oneRow ? plot.x + plot.w * .58 : seaX;
    const row = oneRow ? y : y + 14;

    segment(pen, { x: x + 4, y: row - 6 }, { x: x + 4, y: row + 6 }, colors.ink, 1);
    tag(pen, 'STRIP VISIT', x + 12, row, font, colors.ink, 'left');
  }
}

function axisTitle(pen: CanvasRenderingContext2D, layout: Layout, plot: Box, label: string, colors: Colors, font: number): void {
  pen.save();
  pen.translate(layout.chart.x + (layout.tall ? -2 : 6), plot.y + plot.h / 2);
  pen.rotate(-Math.PI / 2);
  tag(pen, label, 0, 0, font, colors.ink);
  pen.restore();
}

/** End-aligned annotation just above its own line, leaving the stroke intact. */
function nearLineEnd(pen: CanvasRenderingContext2D, label: string, from: Point, end: Point, color: string, font: number, back: number): void {
  const angle = Math.atan2(end.y - from.y, end.x - from.x);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const clearance = font * .69;

  pen.save();
  pen.translate(end.x - back * dx + clearance * dy, end.y - back * dy - clearance * dx);
  pen.rotate(angle);
  tag(pen, label, 0, 0, font, color, 'right');
  pen.restore();
}

function openingPendulum(layout: Layout, data: FilmData, time: number): { pivot: Point; bob: Point; tail: Point; tip: Point } {
  const box = layout.pendulum;
  const radius = Math.min(box.w * .38, box.h * .35);
  const pivot = { x: box.x + box.w / 2, y: box.y + box.h * .48 };
  const n = Math.max(0, Math.min(data.opening.length / 2 - 1, Math.floor(time / 1000)));
  const x = sample(data.opening, n * 2);
  const y = sample(data.opening, n * 2 + 1);
  const phase = TAU * (x + y * (time % 1000) / 1000);
  // A schematic freely rotating pendulum, while the sample at the kick is the computed map.
  const bob = { x: pivot.x + radius * Math.sin(phase), y: pivot.y + radius * Math.cos(phase) };
  const kick = .05 * Math.sin(TAU * x);
  const pulse = Math.max(0, 1 - (time % 1000) / 380);
  const length = radius * .66 * kick / .05 * pulse;
  const tail = { x: bob.x - Math.cos(phase) * length / 2, y: bob.y + Math.sin(phase) * length / 2 };
  const tip = { x: bob.x + Math.cos(phase) * length / 2, y: bob.y - Math.sin(phase) * length / 2 };

  return { pivot, bob, tail, tip };
}

function rulerBox(layout: Layout, time: number, carry: number): Box {
  const old = { x: layout.dial.x + 10, y: layout.dial.y + 9, w: layout.dial.w - (layout.tall ? 28 : 20), h: 0 };
  const plot = rulerTarget(layout);
  const across = layout.tall ? 0 : smooth(time, 29000, 29450) * (1 - smooth(time, 41550, 42000));
  const rise = layout.tall ? 0 : smooth(time, 29450, 30000) * (1 - smooth(time, 41000, 41550));
  const inPanel = {
    x: mix(old.x, layout.chart.x + 10, across),
    y: mix(old.y, layout.chart.y + layout.chart.h * .44, rise),
    w: mix(old.w, layout.chart.w - 20, across),
    h: 0,
  };

  return interpolateBox(inPanel, { x: plot.x, y: bottom(plot), w: plot.w, h: 0 }, carry);
}

export function drawPendulum(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData, time: number, colors: Colors, place: FilmLabels['place']): void {
  if (time >= 12200) return;

  const move = smooth(time, 10500, 12200);
  const sketch = openingPendulum(layout, data, Math.min(time, 10250));
  const ruler = rulerBox(layout, time, 0);
  const knob = { x: ruler.x + ruler.w * .05 / K_SEA, y: ruler.y - 6 };
  const pivot = interpolatePoint(sketch.pivot, knob, move);
  const bob = interpolatePoint(sketch.bob, knob, move);
  const tail = interpolatePoint(sketch.tail, { x: knob.x, y: ruler.y + 2 }, move);
  const tip = interpolatePoint(sketch.tip, { x: knob.x, y: ruler.y - 9 }, move);
  const radius = Math.max(3, Math.min(layout.pendulum.w, layout.pendulum.h) * .063) * (1 - move);

  segment(pen, pivot, bob, colors.ink, mix(1.35, 1, move));
  circle(pen, pivot, Math.max(1, radius * .24), colors.ink, true);
  circle(pen, bob, Math.max(.8, radius), colors.paper, true);
  circle(pen, bob, Math.max(.8, radius), colors.ink, false, 1.2);
  arrow(pen, tail, tip, colors.ink, 1.4, 5);

  if (time < 10500) {
    const box = layout.pendulum;
    const font = layout.tall ? 10 : 13;
    tag(pen, 'ONE KICK PER BEAT', box.x + box.w / 2, box.y + 4, font, colors.muted);
    tag(pen, 'PENDULUM · SCHEMATIC', box.x + box.w / 2, box.y + box.h, font, colors.muted);
    place('map', layout.tall ? layout.width / 2 : box.x + box.w / 2, layout.tall ? layout.height - 20 : layout.height * .85);
  }
}

function numericEnd(box: Box): number {
  return box.x + box.w * .70;
}

function drawCriticalTick(pen: CanvasRenderingContext2D, ruler: Box, logarithmic: number, font: number, colors: Colors): void {
  const critical = .1546;
  const x = ruler.x + ruler.w * mix(critical / K_SEA, Math.log(critical) / Math.log(1000) * .70, logarithmic);

  // The critical value travels with the scale and is out of range once its anchor crosses the left end.
  if (x < ruler.x) return;

  const noteY = ruler.y + (font > 10 ? 40 : 35);
  clip(pen, { x: ruler.x, y: ruler.y - 1, w: ruler.w, h: noteY - ruler.y + 10 });
  segment(pen, { x, y: ruler.y }, { x, y: ruler.y + 5 }, colors.ink, .9);
  // Leave the regular tick numbers a clear row even as the critical value passes through zero.
  segment(pen, { x, y: ruler.y + 18 }, { x, y: noteY }, colors.muted, .8);
  segment(pen, { x, y: noteY }, { x: x + 5, y: noteY }, colors.muted, .8);
  tag(pen, '≈0.1546 · LAST CIRCLE BREAKS', x + 8, noteY, font, colors.ink, 'left');
  pen.restore();
}

export function drawDial(pen: CanvasRenderingContext2D, layout: Layout, frame: SweepFrame, time: number, colors: Colors): void {
  if (time < 10500) return;

  const born = smooth(time, 10500, 12200);
  const logarithmic = smooth(time, 35500, 36900);
  const carry = smooth(time, 97500, 98900);
  const ruler = rulerBox(layout, time, carry);
  const font = layout.tall ? 9.5 : time >= 29000 && time < 42000 ? 12 : 11.5;
  const lineStart = { x: ruler.x, y: ruler.y };
  const lineEnd = { x: ruler.x + ruler.w * born * mix(1, .70, logarithmic), y: ruler.y };

  segment(pen, lineStart, lineEnd, colors.ink, 1);
  const ticks: readonly number[] = logarithmic < .5 ? [0, .25, .5, .75, 1] : [1, 10, 100, 1000];

  for (const k of ticks) {
    const fraction = logarithmic < .5 ? k / K_SEA : Math.log(k) / Math.log(1000);
    const x = ruler.x + ruler.w * fraction * mix(1, .70, logarithmic);

    if (x > lineEnd.x + 1) continue;

    segment(pen, { x, y: ruler.y }, { x, y: ruler.y + 4 }, colors.muted, .8);
    tag(pen, String(k), x, ruler.y + 11, font, colors.muted);

    if (time >= 29000 && time < 35500 && born === 1 && time - 29000 > fraction * 650) {
      tag(pen, '?', x, ruler.y - (layout.tall ? 8 : 14), font + 2, colors.ink);
    }
  }

  const k = frame.k;
  const x = ruler.x + ruler.w * mix(k / K_SEA, Math.log(k) / Math.log(1000) * .70, logarithmic);
  const knob = { x, y: ruler.y - 6 };
  const stem = Math.min(1, born * 2);
  segment(pen, { x, y: ruler.y + 2 }, { x, y: ruler.y - stem * 8 }, colors.ink, 1.5);
  circle(pen, knob, 2.7 * born, colors.paper, true);
  circle(pen, knob, 2.7 * born, colors.ink, false, 1.1);

  // The claim ray starts only after the moving numerical ticks clear its space.
  if (time >= 36900) {
    const amount = smooth(time, 36900, 37400);
    const startX = ruler.x + ruler.w * .79;
    const endX = mix(startX, right(ruler), amount);
    tag(pen, '≈', ruler.x + ruler.w * .744, ruler.y, font + 1, colors.muted);
    arrow(pen, { x: startX, y: ruler.y }, { x: endX, y: ruler.y }, colors.blue, 1.4, 5);

    if (amount > .8 && time < 42000) {
      const y = ruler.y + (layout.tall ? 24 : 28);
      tagRows(pen, 'CLAIMED: EVERY k ≥ k₀ · k₀ NOT GIVEN', ruler.x + ruler.w / 2, y - 5, ruler.w + 12, font, colors.blue);
    } else if (amount > .8 && (carry < .12 || carry >= .85)) {
      tagRows(pen, 'k₀ NOT\nGIVEN', ruler.x + ruler.w * .88, ruler.y + 5, ruler.w * .23, font, colors.blue);
    }
  }

  if (carry < .1 && time < 35500 && time >= 12200) {
    tag(pen, `k = ${k.toFixed(2)}`, ruler.x + ruler.w / 2, ruler.y + 24, font + 1, colors.ink);
  }

  if (time >= 12200 && time < 36900) drawCriticalTick(pen, ruler, logarithmic, font, colors);
}

function drawEarlyNote(pen: CanvasRenderingContext2D, layout: Layout, time: number, colors: Colors): void {
  const box = layout.note;
  const font = layout.tall ? 10.5 : 14;

  if (time >= 12200 && time < 22500) {
    const ruler = rulerBox(layout, time, 0);
    const x = layout.tall ? ruler.x + ruler.w / 2 : box.x + box.w / 2;
    const top = layout.tall ? ruler.y + 47 : box.y + box.h * .12;
    tagRows(pen, 'THE MAP PRESERVES AREA', x, top, box.w - 8, font, colors.ink);
  } else if (time >= (layout.tall ? 24000 : 23500) && time < 28000) {
    const chart = layout.chart;
    const x = chart.x + chart.w * (layout.tall ? .74 : .5);
    const top = layout.tall ? chart.y + 10 : chart.y + chart.h - 32;
    const text = layout.tall && layout.width < 300
      ? 'POSITIVE AREA\nMEANS A RANDOM\nSTART HAS\nA REAL CHANCE\nOF LANDING IN\nTHE SEA'
      : 'POSITIVE AREA MEANS A RANDOM START HAS A REAL CHANCE OF LANDING IN THE SEA';
    tagRows(pen, text, x, top, chart.w * (layout.tall ? .43 : .98), font, colors.ink);
  } else if (time >= 29000 && time < 35500) {
    const ruler = rulerBox(layout, time, 0);
    tag(pen, 'SINAI, 1994', ruler.x + ruler.w / 2, ruler.y + (layout.tall ? 58 : 64), font, colors.ink);
  }
}

function distanceBox(layout: Layout, time: number): Box {
  // Reserve the title's second row before the formula arrives, and the key's
  // second row before the narrow strip-visit panel arrives.
  const formula = smooth(time, 55500, 56000) * (1 - smooth(time, 63000, 63500));
  const visits = smooth(time, 71500, 72000);
  const keyRow = layout.chart.w - (layout.tall ? 23 : 37) - 15 < 290 ? visits : 0;
  const header = (layout.tall ? 19 + visits * 3 : 30) + formula * (layout.tall ? 20 : 28);

  return plotBox(layout, header, (layout.tall ? 35 : 53) + keyRow * 14);
}

function distanceTitle(pen: CanvasRenderingContext2D, layout: Layout, time: number, colors: Colors, place: FilmLabels['place']): void {
  const chart = layout.chart;
  const font = layout.tall ? 10 : 13;
  const x = chart.x + chart.w / 2;

  if (time >= 56000 && time < 63000) {
    place('entropy', x, chart.y + 9);
  }

  const titleExtra = smooth(time, 55500, 56000) * (1 - smooth(time, 63000, 63500));
  tag(pen, 'LOG10 DISTANCE', x, chart.y + 7 + (layout.tall ? 20 : 28) * titleExtra, font, colors.ink);
}

function drawDistanceAndGrowth(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData, time: number, colors: Colors, place: FilmLabels['place']): void {
  const font = layout.tall ? 9.5 : 11;
  const move = smooth(time, 80000, 81500);
  const from = distanceBox(layout, Math.min(time, 79999));
  const to = growthBox(layout);
  const plot = interpolateBox(from, to, move);
  const minDistance = Math.floor(Math.min(...data.seaPair.logDistances, ...data.islandPair.logDistances));
  const grown = move === 1;
  const moving = move > 0 && !grown;
  const max = grown ? 64 : 0;
  const min = grown ? 0 : minDistance;

  if (move === 0) distanceTitle(pen, layout, Math.min(time, 79999), colors, place);
  else if (grown) {
    place('growth', layout.chart.x + layout.chart.w / 2, layout.chart.y + (layout.tall ? 17 : 20));
  }

  // The interpolating distance curve is not growth data. Only give it growth
  // units and the mathematical ceiling once every point has reached its value.
  const ordinateTicks = moving ? [] : grown ? [0, 32, 64] : [minDistance, -3, 0];
  graphAxes(pen, plot, ordinateTicks, min, max, colors, font);
  if (grown) axisTitle(pen, layout, plot, 'g(0, n)', colors, font);
  stepTicks(pen, plot, colors, font);
  const count = pairStep(time);

  const position = (n: number, distance: number, growth: number): Point => {
    if (grown) return growthCarryPoint(plot, time, n, growth, 0);

    return {
      x: horizontal(plot, n / 64),
      y: vertical(plot, mix((distance - minDistance) / -minDistance, growth / 64, move)),
    };
  };

  clip(pen, plot);
  const sea = data.seaPair.logDistances;
  const island = data.islandPair.logDistances;
  lineGraph(pen, sea, count, (n, value) => position(n, value, sample(data.growth.sea, n)), colors.ink);
  lineGraph(pen, island, count, (n, value) => position(n, value, sample(data.growth.island, n)), colors.muted, [3, 2]);

  const ceilingDraw = growthCeilingDraw(time);
  if (grown && ceilingDraw > 0) {
    const a = growthCarryPoint(plot, time, 0, 0, 0);
    const through = 64 * ceilingDraw;
    const b = growthCarryPoint(plot, time, through, through, 0);
    segment(pen, a, b, colors.muted, .85, [4, 3]);
  }

  pen.restore();

  if (time >= 72000 && time < 80000) {
    for (let n = 0; n < count; n++) {
      const x = sample(data.strip.points, 2 * n);

      if (Math.abs(TAU * K_SEA * Math.cos(TAU * x)) >= 2) continue;

      const point = position(n, sample(sea, n), sample(data.growth.sea, n));
      segment(pen, { x: point.x, y: point.y - 6 }, { x: point.x, y: point.y + 6 }, colors.ink, 1);
    }

    if (time >= 75000) {
      const n = data.strip.visitIndex;
      const point = position(n, sample(sea, n), sample(data.growth.sea, n));
      circle(pen, point, 3, colors.ink, false, 1);
    }
  }

  curveKeys(pen, plot, font, colors, bottom(plot) + 22, time >= 72000 && time < 80000);

  if (ceilingDraw === 1) {
    nearLineEnd(pen, CEILING_TAG, { x: plot.x, y: bottom(plot) }, { x: right(plot), y: plot.y }, colors.ink, font, 7);
  }

  if (ceilingDraw === 1) {
    const x = right(plot) + 6;
    const top = plot.y;
    const lower = vertical(plot, sample(data.growth.sea, 64) / 64);
    const shown = smooth(time, 82100, 82500);
    const end = mix(top, lower, shown);
    segment(pen, { x, y: top }, { x, y: end }, colors.ink, 1);
    segment(pen, { x: x - 3, y: top }, { x: x + 3, y: top }, colors.ink, 1);
    segment(pen, { x: x - 3, y: end }, { x: x + 3, y: end }, colors.ink, 1);

    if (shown > .97) {
      pen.save();
      pen.translate(x + 12, (top + end) / 2);
      pen.rotate(Math.PI / 2);
      tag(pen, 'SHORTFALL', 0, 0, font, colors.ink);
      pen.restore();
    }
  }
}

function barCenter(plot: Box, index: number): number {
  return horizontal(plot, (index + .5) / 4);
}

function shortfalls(data: FilmData): number[] {
  return data.statistics.map(statistic => sample(statistic.shortfalls, SHORTFALL_STEPS.length - 1));
}

function drawBar(pen: CanvasRenderingContext2D, x: number, top: number, y: number, width: number, colors: Colors, round = 0): void {
  const height = Math.max(.8, y - top);
  pen.beginPath();
  pen.roundRect(x - width / 2, top, width, height, Math.min(round, width / 2, height / 2));
  pen.fillStyle = colors.ink;
  pen.fill();
}

function islandBar(pen: CanvasRenderingContext2D, plot: Box, data: FilmData, colors: Colors, font: number): void {
  const value = sample(data.growth.islandShortfalls, SHORTFALL_STEPS.length - 1);
  const centre = barCenter(plot, 0);
  const y = vertical(plot, value);
  const width = plot.w * .15 + 5;
  const end = centre + width / 2;

  pen.save();
  pen.setLineDash([3, 2]);
  strokeBox(pen, { x: centre - width / 2, y, w: width, h: bottom(plot) - y }, colors.muted, 1.1);
  pen.restore();
  segment(pen, { x: end + 1, y: y + 4 }, { x: end + 8, y: y + 4 }, colors.muted, .8);
  tag(pen, `ISLAND ORBIT ${value.toFixed(3)}`, end + 12, y + 4, font, colors.ink, 'left');
}

function drawBars(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData, time: number, colors: Colors): void {
  const font = layout.tall ? 9.5 : 12;
  const old = growthBox(layout);
  const target = barBox(layout);
  const carry = smooth(time, 86500, 88600);
  const plot = interpolateBox(old, target, carry);
  const values = shortfalls(data);
  const landed = time >= 88600;

  // The carried curves have no ordinate units until the shortfall bar lands.
  tag(pen, landed ? 'MEAN SHORTFALL · n = 1024' : 'ONE ORBIT → 2,000 STARTS', layout.chart.x + layout.chart.w / 2, layout.chart.y + 7, font, colors.ink);
  graphAxes(pen, plot, landed ? [0, .5, 1] : [], 0, 1, colors, font);

  if (carry < .9) {
    const first = sample(values, 0);
    const pointAt = (n: number, value: number) => growthCarryPoint(plot, time, n, value, first);
    lineGraph(pen, CEILING_GROWTH, 64, pointAt, colors.muted, [4, 3]);
    lineGraph(pen, data.growth.sea, 64, pointAt, colors.ink);
    lineGraph(pen, data.growth.island, 64, pointAt, colors.muted, [3, 2]);
  }

  if (time >= 90600) islandBar(pen, plot, data, colors, font);

  const braceX = mix(right(old) + 6, barCenter(plot, 0), carry);
  const oldSea = vertical(old, sample(data.growth.sea, 64) / 64);
  const braceTop = mix(old.y, vertical(plot, sample(values, 0)), carry);
  const braceBottom = mix(oldSea, bottom(plot), carry);
  drawBar(pen, braceX, braceTop, braceBottom, mix(1, plot.w * .15, carry), colors);

  if (carry < .6) {
    segment(pen, { x: braceX - 3, y: braceTop }, { x: braceX + 3, y: braceTop }, colors.ink, 1);
    segment(pen, { x: braceX - 3, y: braceBottom }, { x: braceX + 3, y: braceBottom }, colors.ink, 1);
  }

  for (const [index, value] of values.entries()) {
    if (index > 0) {
      const amount = smooth(time, 87800 + index * 280, 89400 + index * 280);

      if (amount > 0) drawBar(pen, barCenter(plot, index), vertical(plot, value * amount), bottom(plot), plot.w * .15, colors);
    }

    if (carry > .9 && time > 89300) {
      const x = barCenter(plot, index);
      tag(pen, value.toFixed(2), x, vertical(plot, value) - 9, font, colors.ink);
      const statistic = data.statistics[index];
      if (!statistic) throw new Error('Missing a shortfall statistic.');

      tag(pen, String(statistic.k), x, bottom(plot) + 9, font, colors.muted);
    }
  }

  if (time >= 90600) {
    tagRows(pen, 'THE CLAIMED PROOF: IT CANNOT CLIMB FROM NEAR 0 TO NEAR 1', layout.chart.x + layout.chart.w / 2, bottom(plot) + 23, layout.chart.w, layout.tall ? 9 : 12, colors.ink);
  }
}

function bandDiagram(pen: CanvasRenderingContext2D, plot: Box, amount: number, colors: Colors): void {
  const a = plot.x + plot.w * .795;
  const b = right(plot);
  const left = { x: a, y: plot.y + plot.h * .22 };
  const rightPoint = { x: mix(a, b, amount), y: mix(left.y, plot.y + plot.h * .06, amount) };
  const gap = Math.max(7, plot.h * .18);
  const path = new Path2D();
  path.moveTo(left.x, left.y);
  path.lineTo(rightPoint.x, rightPoint.y);
  path.lineTo(rightPoint.x, rightPoint.y + gap);
  path.lineTo(left.x, left.y + gap);
  path.closePath();
  pen.save();
  pen.clip(path);
  hatch(pen, { x: a, y: plot.y, w: b - a, h: plot.h }, colors.blue, 4, .9);
  pen.restore();
  segment(pen, left, rightPoint, colors.ink, 1.1);
  segment(pen, { x: left.x, y: left.y + gap }, { x: rightPoint.x, y: rightPoint.y + gap }, colors.blue, 1.2);
}

type NoticePart = { text: string; math?: boolean; raised?: boolean };

function noticeLine(pen: CanvasRenderingContext2D, parts: readonly NoticePart[], x: number, y: number, size: number, color: string): void {
  const widths = parts.map(part => {
    pen.save();
    const font = part.math || part.raised ? '"Garamond Math", serif' : '"Special Elite", serif';
    pen.font = `${part.raised ? size * .7 : size}px ${font}`;
    const width = pen.measureText(part.text).width;
    pen.restore();
    return width;
  });
  let cursor = x - widths.reduce((sum, width) => sum + width, 0) / 2;

  for (const [index, part] of parts.entries()) {
    drawText(pen, part.text, cursor, y - (part.raised ? size * .38 : 0), {
      size: part.raised ? size * .7 : size, color, align: 'left', family: part.math || part.raised ? 'math' : 'type',
    });
    cursor += sample(widths, index);
  }
}

function drawBoundNotice(pen: CanvasRenderingContext2D, layout: Layout, plot: Box, time: number, colors: Colors): void {
  const x = layout.tall ? layout.note.x + layout.note.w / 2 : right(plot) - Math.min(78, plot.w * .25);
  const y = layout.tall ? layout.note.y + 4 : plot.y + plot.h * .44;
  const size = layout.tall ? 9.3 : 11.5;
  const first = [{ text: 'CLAIMED: WITHIN ' }, { text: '2', math: true }, { text: '430', raised: true }];
  const error = [{ text: 'OF THE CEILING,' }];
  const threshold = [{ text: 'FOR ' }, { text: 'k ≥ exp(2', math: true }, { text: '50000', raised: true }, { text: ')', math: true }];
  const ending = [{ text: 'SCHEMATIC, NOT TO SCALE' }];
  const row = layout.tall ? size * 1.16 : size * 1.28;

  [first, error, threshold, ending].forEach((parts, i) => noticeLine(pen, parts, x, y + row * i, size, colors.blue));

  if (time >= 103500) {
    tag(pen, 'AI-ASSISTED PREPRINT', x, y + row * 4 + 2, layout.tall ? 9.5 : 12.5, colors.ink);
    tag(pen, 'NOT REFEREED', x, y + row * 5 + 2, layout.tall ? 9.5 : 12.5, colors.ink);
  }
}

function drawEntropy(pen: CanvasRenderingContext2D, layout: Layout, data: FilmData, time: number, colors: Colors): void {
  const font = layout.tall ? 9.5 : 11.5;
  const carry = smooth(time, 97500, 98900);
  const old = barBox(layout);
  const target = rulerTarget(layout);
  const plot = interpolateBox(old, target, carry);
  const values = shortfalls(data);
  const titleX = layout.chart.x + layout.chart.w / 2;

  if (carry < .5) {
    if (carry === 0) tag(pen, 'MEAN SHORTFALL', layout.chart.x + layout.chart.w / 2, layout.chart.y + 7, font, colors.ink);
    graphAxes(pen, plot, [0, .5, 1], 0, 1, colors, font, carry === 0);
  } else {
    tagRows(pen, 'SIMULATED, 1000 STEPS · NOT A PROOF', titleX, layout.chart.y + 1, layout.chart.w, font, colors.ink);
    graphAxes(pen, { ...plot, w: plot.w * .70 }, [0, 4, 8], 0, 9, colors, font, false);
    if (carry >= .99) axisTitle(pen, layout, plot, 'RATE', colors, font);
  }

  const numericW = numericEnd(plot) - plot.x;
  const naturalX = (k: number) => plot.x + Math.log(k) / Math.log(1000) * numericW;
  const rateY = (rate: number) => vertical(plot, rate / 9);

  if (carry > .5) {
    const amount = smooth(time, 98500, 100900);
    const curve: Point[] = [];

    for (let i = 0; i <= Math.floor(48 * amount); i++) {
      const k = Math.exp(Math.log(1000) * i / 48);
      curve.push({ x: naturalX(k), y: rateY(ceiling(k)) });
    }

    pen.beginPath();

    for (const [index, point] of curve.entries()) {
      if (index === 0) pen.moveTo(point.x, point.y);
      else pen.lineTo(point.x, point.y);
    }

    pen.strokeStyle = colors.muted;
    pen.lineWidth = .95;
    pen.stroke();
    if (amount >= .99) {
      nearLineEnd(
        pen, 'log(2πk+4)',
        { x: naturalX(100), y: rateY(ceiling(100)) },
        { x: naturalX(1000), y: rateY(ceiling(1000)) },
        colors.muted, font, layout.tall ? 15 : 5,
      );
    }
  }

  for (const [index, statistic] of data.statistics.entries()) {
    const x = mix(barCenter(old, index), naturalX(statistic.k), carry);
    const top = mix(vertical(old, sample(values, index)), rateY(statistic.meanRate) - 2.3, carry);
    const y = mix(bottom(old), rateY(statistic.meanRate) + 2.3, carry);
    drawBar(pen, x, top, y, mix(old.w * .15, 4.6, carry), colors, carry * 2.3);

    if (carry >= .99) {
      // Four readouts occupy a row beneath the corresponding four log-spaced axis ticks.
      tag(pen, statistic.meanRate.toFixed(2), naturalX(statistic.k), bottom(plot) + 23, font, colors.ink);
    }
  }

  if (carry >= .99) {
    const keyX = plot.x - (layout.tall ? 14 : 20);
    tag(pen, 'k', keyX, bottom(plot) + 11, font, colors.muted, 'right');
    tag(pen, 'RATE', keyX, bottom(plot) + 23, font, colors.muted, 'right');
  }

  if (time >= 100000) {
    bandDiagram(pen, plot, smooth(time, 100000, 101600), colors);
  }

  if (time >= 101000) {
    drawBoundNotice(pen, layout, plot, time, colors);
  }
}

export function drawCards(pen: CanvasRenderingContext2D, layout: Layout, time: number, colors: Colors): void {
  if (time < 108500) return;

  const cards = layout.cards;
  const row = cards.h / FILES.length;
  const stacked = layout.tall || layout.width < 800;
  const font = layout.tall ? 9.5 : 12;
  const stampFont = layout.tall ? 8.5 : 11;

  for (const [index, name] of FILES.entries()) {
    const entered = smooth(time, 108500 + index * 400, 110700 + index * 400);
    const box: Box = {
      x: cards.x + (layout.tall ? 0 : (1 - entered) * (layout.width - cards.x + 10)),
      y: cards.y + row * index + (layout.tall ? (1 - entered) * (layout.height - cards.y + 10) : 0),
      w: cards.w,
      h: row - (layout.tall ? 1.5 : 3),
    };
    pen.fillStyle = colors.paper;
    pen.fillRect(box.x, box.y, box.w, box.h);
    strokeBox(pen, box, colors.muted, .8);
    if (stacked) {
      const stamped = time >= 111000 + index * 450;
      tag(pen, name, box.x + box.w / 2, box.y + (stamped ? box.h * (layout.tall ? .29 : .27) : box.h / 2), font, colors.ink);
      if (stamped) tag(pen, 'ACCEPTED BY COMPARATOR (MATHVET)', box.x + box.w / 2, box.y + box.h * (layout.tall ? .75 : .77), stampFont, colors.ink);
      continue;
    }

    const split = box.x + box.w * .48;
    const nameX = (box.x + split) / 2;
    const stampX = (split + right(box)) / 2;

    tag(pen, name, nameX, box.y + box.h / 2, font, colors.ink);

    if (time >= 111000 + index * 450) {
      segment(pen, { x: split, y: box.y }, { x: split, y: bottom(box) }, colors.muted, .65);
      const stamp = 'ACCEPTED BY COMPARATOR (MATHVET)';
      const mid = box.y + box.h / 2;
      pen.save();
      pen.font = `${stampFont}px "Special Elite", serif`;
      const fits = pen.measureText(stamp).width <= right(box) - split - 7;
      pen.restore();

      if (fits) {
        tag(pen, stamp, stampX, mid, stampFont, colors.ink);
      } else {
        tag(pen, 'ACCEPTED BY COMPARATOR', stampX, mid - 7, stampFont, colors.ink);
        tag(pen, '(MATHVET)', stampX, mid + 7, stampFont, colors.ink);
      }
    }
  }

  const statusX = cards.x + cards.w / 2;

  if (time >= 113000) {
    tag(pen, "NOT A REFEREE'S READING", statusX, layout.height - (layout.tall ? 27 : 37), layout.tall ? 9.5 : 12, colors.muted);
  }

  if (time >= 118000) {
    tag(pen, 'UNREVIEWED', statusX, layout.height - (layout.tall ? 11 : 15), layout.tall ? 20 : 26, colors.blue);
  }
}

export function drawPanels(
  pen: CanvasRenderingContext2D,
  layout: Layout,
  data: FilmData,
  frame: SweepFrame,
  time: number,
  colors: Colors,
  place: FilmLabels['place'],
): void {
  if (time < 12200) drawPendulum(pen, layout, data, time, colors, place);
  if (time >= 10500 && time < 35500) drawEarlyNote(pen, layout, time, colors);
  if (time >= 49200 && time < 86500) drawDistanceAndGrowth(pen, layout, data, time, colors, place);
  else if (time >= 86500 && time < 97500) drawBars(pen, layout, data, time, colors);
  else if (time >= 97500) drawEntropy(pen, layout, data, time, colors);

  drawDial(pen, layout, frame, time, colors);
  drawCards(pen, layout, time, colors);
}
