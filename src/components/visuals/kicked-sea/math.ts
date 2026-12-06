// The exact torus map and its derivative in the transfer coordinates of the paper, Section 2.
export type Point = [number, number];

export type Matrix = [number, number, number, number];

type Samples = Float32Array<ArrayBuffer>;

export const TAU = 2 * Math.PI;

export const K_SEA = 1.05;

export const ISLAND_X = 0.5 - Math.asin(1 / K_SEA) / TAU;

export const ISLAND_RING_OFFSETS = [.001, .002, .003, .004, .005, .0055, .007, .0085, .010, .012, .014, .0165, .0185] as const;

const ISLAND_WINDOW = { x: ISLAND_X - .07, y: .43, w: .14, h: .14 };

export const SHORTFALL_STEPS = [16, 64, 256, 1024] as const;

export const STATISTIC_STARTS = 2000;

export const STATISTIC_STEPS = 1000;

export const RATE_STEPS = 1000;

export const RATE_THRESHOLD = 0.05;

const SEED = 146;

const TRACE_STEPS = 64;

const ZOOM_BOX = { x: 0.46, y: 0.72, w: 0.125, h: 0.125 };

export function wrap(value: number): number {
  const remainder = value - Math.floor(value);

  return remainder === 1 ? 0 : remainder;
}

export function step(x: number, y: number, k: number): Point {
  const speed = wrap(y + k * Math.sin(TAU * x));

  return [wrap(x + speed), speed];
}

/** Coordinate excursions from the elliptic accelerator-mode fixed point. */
export function islandExcursion(offset: number, steps = 20000): { maxDx: number; maxDy: number } {
  let x = ISLAND_X + offset;
  let y = 0;
  let maxDx = 0;
  let maxDy = 0;

  for (let n = 0; n <= steps; n++) {
    maxDx = Math.max(maxDx, Math.abs(wrap(x - ISLAND_X + .5) - .5));
    maxDy = Math.max(maxDy, Math.abs(wrap(y + .5) - .5));
    [x, y] = step(x, y, K_SEA);
  }

  return { maxDx, maxDy };
}

export function torusDistance(a: Point, b: Point): number {
  return Math.hypot(wrap(a[0] - b[0] + 0.5) - 0.5, wrap(a[1] - b[1] + 0.5) - 0.5);
}

// The conjugated pair is (x_n, x_n − y_n) = (x_n, x_{n−1}).
export function transferMatrix(x: number, k: number): Matrix {
  return [2 + TAU * k * Math.cos(TAU * x), -1, 1, 0];
}

export function derivative(x: number, k: number): Matrix {
  const kick = TAU * k * Math.cos(TAU * x);

  return [1 + kick, 1, kick, 1];
}

export function ceiling(k: number): number {
  return Math.log(TAU * k + 4);
}

function random(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Product of the transfer matrices, scaled to unit Frobenius norm after each
 * step. Its accumulated scale recovers the Frobenius norm F of the product.
 * Because its determinant is one, the larger singular value squared is
 * (F² + sqrt(F⁴ − 4))/2. Evaluate this in logarithms to avoid overflow.
 */
class Growth {
  private a = 1;
  private b = 0;
  private c = 0;
  private d = 1;
  private logScale = 0;

  constructor(private x: number, private y: number, private readonly k: number) {}

  advance(): number {
    const phase = TAU * this.x;
    const v = 2 + TAU * this.k * Math.cos(phase);
    const a = v * this.a - this.c;
    const b = v * this.b - this.d;
    const c = this.a;
    const d = this.b;
    const scale = Math.sqrt(a * a + b * b + c * c + d * d);
    this.a = a / scale;
    this.b = b / scale;
    this.c = c / scale;
    this.d = d / scale;
    this.logScale += Math.log(scale);
    this.y = wrap(this.y + this.k * Math.sin(phase));
    this.x = wrap(this.x + this.y);

    const discriminant = Math.max(0, 1 - 4 * Math.exp(-4 * this.logScale));

    return Math.max(0, this.logScale + 0.5 * Math.log((1 + Math.sqrt(discriminant)) / 2));
  }
}

/** g(0,n) at every length including zero, using the Euclidean operator norm. */
export function operatorGrowth(x: number, y: number, k: number, steps: number): Float64Array<ArrayBuffer> {
  const product = new Growth(x, y, k);
  const values = new Float64Array(steps + 1);
  const base = ceiling(k);

  for (let n = 1; n <= steps; n++) values[n] = product.advance() / base;

  return values;
}

export function finiteRate(x: number, y: number, k: number, steps: number): number {
  const product = new Growth(x, y, k);
  let logNorm = 0;

  for (let n = 0; n < steps; n++) logNorm = product.advance();

  return logNorm / steps;
}

export type SweepFrame = { k: number; points: Samples };

export type OrbitPair = { first: Samples; second: Samples; logDistances: Samples };

export type Stretch = { center: Point; next: Point; after: Point; first: Matrix; second: Matrix };

export type StripTrace = {
  points: Samples;
  vectors: Samples;
  logs: Samples;
  nativeLogs: Samples;
  visitIndex: number;
};

export type Statistic = { k: number; meanRate: number; shortfalls: number[]; shareBelow: number; maxGrowthRate: number };

export type FilmData = {
  opening: Samples;
  frames: SweepFrame[];
  inset: { box: typeof ZOOM_BOX; points: Samples };
  island: { box: typeof ISLAND_WINDOW; rings: Samples; sea: Samples; outer: Point };
  rates: { size: number; values: Samples };
  starts: Samples;
  seaPair: OrbitPair;
  islandPair: OrbitPair;
  growth: { sea: Samples; island: Samples; islandShortfalls: number[] };
  stretch: Stretch;
  strip: StripTrace;
  statistics: Statistic[];
};

function trace(start: Point, k: number, count: number): Samples {
  const points = new Float32Array(count * 2);
  let [x, y] = start;

  for (let n = 0; n < count; n++) {
    points[2 * n] = x;
    points[2 * n + 1] = y;
    [x, y] = step(x, y, k);
  }

  return points;
}

function sweepFrame(k: number): SweepFrame {
  const next = random(SEED);
  const points: number[] = [];

  for (let index = 0; index < 420; index++) {
    const start: Point = [next(), next()];
    const orderly = finiteRate(...start, k, 120) < 0.055;

    // A long trace exposes a circle; shorter traces fill a chaotic region.
    if (orderly && index % 6 !== 0) continue;

    const samples = trace(start, k, orderly ? 320 : 84);

    for (const coordinate of samples) points.push(coordinate);
  }

  // Include traces close to both accelerator-mode fixed points when they exist.
  if (k > 1) {
    const center = 0.5 - Math.asin(1 / k) / TAU;

    for (const fixed of [center, 1 - center]) {
      for (const offset of [0.002, 0.004, 0.006, 0.008]) {
        const samples = trace([fixed + offset, 0], k, 600);

        for (const coordinate of samples) points.push(coordinate);
      }
    }
  }

  return { k, points: new Float32Array(points) };
}

function denseInset(): FilmData['inset'] {
  const points: number[] = [];
  const next = random(SEED + 1);
  const box = ZOOM_BOX;

  for (let orbit = 0; orbit < 16; orbit++) {
    let x = next();
    let y = next();

    for (let n = 0; n < 100000; n++) {
      const displayed = wrap(y + 0.5);

      if (x >= box.x && x < box.x + box.w && displayed >= box.y && displayed < box.y + box.h) points.push(x, y);

      [x, y] = step(x, y, K_SEA);
    }
  }

  return { box, points: new Float32Array(points) };
}

function islandInset(): FilmData['island'] {
  const rings = new Float32Array(ISLAND_RING_OFFSETS.length * 3000 * 2);
  let outer: Point = [ISLAND_X, 0];
  const sea: number[] = [];
  const next = random(SEED + 41);
  const box = ISLAND_WINDOW;

  for (const [index, offset] of ISLAND_RING_OFFSETS.entries()) {
    let x = ISLAND_X + offset;
    let y = 0;

    for (let n = 0; n < 3000; n++) {
      rings.set([x, y], 2 * (index * 3000 + n));

      if (index === ISLAND_RING_OFFSETS.length - 1 && x < outer[0]) outer = [x, y];

      [x, y] = step(x, y, K_SEA);
    }
  }

  // Sample the sea by actual visits of finite-time chaotic starts, rather than
  // laying random dots around a presumed boundary.
  let accepted = 0;

  for (let attempt = 0; attempt < 64 && accepted < 16; attempt++) {
    let x = next();
    let y = next();

    if (finiteRate(x, y, K_SEA, 1000) < .1) continue;

    accepted++;

    for (let n = 0; n < 50000; n++) {
      const displayed = wrap(y + .5);

      if (x >= box.x && x < box.x + box.w && displayed >= box.y && displayed < box.y + box.h) sea.push(x, y);

      [x, y] = step(x, y, K_SEA);
    }
  }

  if (accepted !== 16) throw new Error('Could not sample sixteen finite-time chaotic starts.');

  return { box, rings, sea: new Float32Array(sea), outer };
}

function rateGrid(): FilmData['rates'] {
  const size = 72;
  const values = new Float32Array(size * size);

  // Rows are in displayed speed coordinates; the map itself uses unshifted y.
  for (let row = 0; row < size; row++) {
    const y = wrap((row + 0.5) / size - 0.5);

    for (let column = 0; column < size; column++) {
      const x = (column + 0.5) / size;
      values[row * size + column] = finiteRate(x, y, K_SEA, RATE_STEPS);
    }
  }

  return { size, values };
}

function randomStarts(seed: number, count: number): Samples {
  const next = random(seed);
  const points = new Float32Array(count * 2);

  for (let index = 0; index < points.length; index++) points[index] = next();

  return points;
}

function orbitPair(start: Point): OrbitPair {
  let first: Point = start;
  let second: Point = [wrap(start[0] + 1e-6), start[1]];
  const firstPoints = new Float32Array((TRACE_STEPS + 1) * 2);
  const secondPoints = new Float32Array(firstPoints.length);
  const logDistances = new Float32Array(TRACE_STEPS + 1);

  for (let n = 0; n <= TRACE_STEPS; n++) {
    firstPoints.set(first, n * 2);
    secondPoints.set(second, n * 2);
    logDistances[n] = Math.log10(Math.max(Number.MIN_VALUE, torusDistance(first, second)));
    first = step(...first, K_SEA);
    second = step(...second, K_SEA);
  }

  return { first: firstPoints, second: secondPoints, logDistances };
}

function stripTrace(start: Point): StripTrace {
  const points = new Float32Array((TRACE_STEPS + 1) * 2);
  const vectors = new Float32Array(points.length);
  const logs = new Float32Array(TRACE_STEPS);
  const nativeLogs = new Float32Array(TRACE_STEPS);
  let [x, y] = start;
  let u = 1;
  let v = 0;
  let visitIndex = -1;

  for (let n = 0; n <= TRACE_STEPS; n++) {
    points.set([x, y], n * 2);
    const length = Math.hypot(u, u - v);
    vectors.set([u / length, (u - v) / length], n * 2);

    if (n === TRACE_STEPS) break;

    const kick = TAU * K_SEA * Math.cos(TAU * x);
    const nextU = (2 + kick) * u - v;
    const nextV = u;
    const norm = Math.hypot(nextU, nextV);
    const growth = Math.log(norm);
    const nativeGrowth = Math.log(Math.hypot(nextU, nextU - nextV) / length);
    logs[n] = growth;
    nativeLogs[n] = nativeGrowth;

    // A genuine step with contraction in both the transfer and display coordinates.
    if (visitIndex < 0 && n >= 3 && n < 28 && Math.abs(kick) < 2 && growth < -0.1 && nativeGrowth < -0.1) visitIndex = n;

    u = nextU / norm;
    v = nextV / norm;
    [x, y] = step(x, y, K_SEA);
  }

  return { points, vectors, logs, nativeLogs, visitIndex };
}

function seaExample(): { start: Point; pair: OrbitPair; strip: StripTrace } {
  const next = random(SEED);
  let best: { score: number; start: Point; pair: OrbitPair; strip: StripTrace } | undefined;

  for (let trial = 0; trial < 256; trial++) {
    const start: Point = [next(), next()];
    const strip = stripTrace(start);

    if (strip.visitIndex < 0) continue;

    const pair = orbitPair(start);

    if (Math.max(...pair.logDistances) < -1) continue;

    const last = operatorGrowth(...start, K_SEA, TRACE_STEPS)[TRACE_STEPS];

    if (last === undefined) throw new Error('Missing the final growth sample.');

    const slope = last / TRACE_STEPS;
    const score = Math.abs(slope - 0.514) + 0.002 * Math.abs(strip.visitIndex - 10);

    if (!best || score < best.score) best = { score, start, pair, strip };
  }

  if (!best) throw new Error('No seeded sea orbit had a measurable strip cancellation.');

  return best;
}

function stretchExample(): Stretch {
  const next = random(SEED + 2);

  for (let trial = 0; trial < 512; trial++) {
    const center: Point = [next(), next()];
    const nextPoint = step(...center, K_SEA);
    const after = step(...nextPoint, K_SEA);
    const interior = [center, nextPoint, after].every(([x, y]) => x > 0.13 && x < 0.87 && wrap(y + 0.5) > 0.13 && wrap(y + 0.5) < 0.87);

    if (!interior) continue;

    const first = derivative(center[0], K_SEA);
    const second = derivative(nextPoint[0], K_SEA);
    const firstLength = Math.hypot(first[0], first[2]);
    const secondLength = Math.hypot(second[0] * first[0] + second[1] * first[2], second[2] * first[0] + second[3] * first[2]);

    if (firstLength > 3 && secondLength > firstLength * 2 && secondLength < 35) return { center, next: nextPoint, after, first, second };
  }

  throw new Error('No interior seeded stretch example was found.');
}

function statistic(k: number): Statistic {
  const next = random(SEED);
  const sums = SHORTFALL_STEPS.map(() => 0);
  const base = ceiling(k);
  const steps = SHORTFALL_STEPS[3];
  let rateSum = 0;
  let below = 0;
  let maxGrowthRate = 0;

  for (let orbit = 0; orbit < STATISTIC_STARTS; orbit++) {
    const product = new Growth(next(), next(), k);
    let index = 0;

    for (let n = 1; n <= steps; n++) {
      const logNorm = product.advance();
      const normalized = logNorm / (base * n);
      maxGrowthRate = Math.max(maxGrowthRate, normalized);

      if (n === SHORTFALL_STEPS[index]) {
        const sum = sums[index];

        if (sum === undefined) throw new Error('Missing a shortfall accumulator.');

        sums[index] = sum + 1 - normalized;
        index++;
      }

      if (n === STATISTIC_STEPS) {
        const rate = logNorm / n;
        rateSum += rate;

        if (rate < RATE_THRESHOLD) below++;
      }
    }
  }

  return { k, meanRate: rateSum / STATISTIC_STARTS, shortfalls: sums.map((sum) => sum / STATISTIC_STARTS), shareBelow: below / STATISTIC_STARTS, maxGrowthRate };
}

export function computeFilmData(): FilmData {
  const example = seaExample();
  const islandStart: Point = [ISLAND_X + 0.005, 0];
  const island = operatorGrowth(...islandStart, K_SEA, 1024);
  const starts = randomStarts(SEED + 3, 10);
  const islandShortfalls = SHORTFALL_STEPS.map((n) => {
    const growth = island[n];

    if (growth === undefined) throw new Error('Missing an island growth sample.');

    return 1 - growth / n;
  });

  return {
    opening: trace([0.17, 0.15], 0.05, 128),
    frames: Array.from({ length: 51 }, (_, index) => sweepFrame(0.05 + index / 50)),
    inset: denseInset(),
    island: islandInset(),
    rates: rateGrid(),
    starts,
    seaPair: example.pair,
    islandPair: orbitPair(islandStart),
    growth: {
      sea: new Float32Array(operatorGrowth(...example.start, K_SEA, TRACE_STEPS)),
      island: new Float32Array(island.slice(0, TRACE_STEPS + 1)),
      islandShortfalls,
    },
    stretch: stretchExample(),
    strip: example.strip,
    statistics: [K_SEA, 10, 100, 1000].map(statistic),
  };
}
