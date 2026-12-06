import { mix } from '../../../lib/animation';
import type { FilmTones } from '../../plate/frame';
import { drawLine, drawText, drawWrappedText } from '../../plate/canvas/wrapped-text';

export type Box = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
export type Colors = FilmTones;

export const UNIT: Box = { x: 0, y: 0, w: 1, h: 1 };

export function sample(values: ArrayLike<number>, index: number): number {
  const value = values[index];

  if (value === undefined) throw new Error('A required numerical sample is missing.');

  return value;
}

export function wrap(value: number): number {
  return value - Math.floor(value);
}

export function displayY(value: number): number {
  return wrap(value + .5);
}

export function torusPoint(box: Box, x: number, y: number): Point {
  return { x: box.x + wrap(x) * box.w, y: box.y + (1 - displayY(y)) * box.h };
}

export function interpolatePoint(from: Point, to: Point, amount: number): Point {
  return { x: mix(from.x, to.x, amount), y: mix(from.y, to.y, amount) };
}

export function interpolateBox(from: Box, to: Box, amount: number): Box {
  return { x: mix(from.x, to.x, amount), y: mix(from.y, to.y, amount), w: mix(from.w, to.w, amount), h: mix(from.h, to.h, amount) };
}

export function center(box: Box): Point {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

export function clip(pen: CanvasRenderingContext2D, box: Box): void {
  pen.save();
  pen.beginPath();
  pen.rect(box.x, box.y, box.w, box.h);
  pen.clip();
}

export function strokeBox(pen: CanvasRenderingContext2D, box: Box, color: string, width = .8): void {
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.strokeRect(box.x, box.y, box.w, box.h);
}

export function tag(pen: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
  drawText(pen, text, x, y, { size, color, align, family: 'type' });
}

export function tagRows(pen: CanvasRenderingContext2D, text: string, x: number, top: number, width: number, size: number, color: string): void {
  drawWrappedText(pen, text, x, top, width, { size, color, family: 'type' });
}

export function segment(pen: CanvasRenderingContext2D, a: Point, b: Point, color: string, width = 1, dash: readonly number[] = []): void {
  drawLine(pen, a.x, a.y, b.x, b.y, color, width, dash);
}

export function arrow(pen: CanvasRenderingContext2D, a: Point, b: Point, color: string, width = 1, head = 5): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);

  if (length < .01) return;

  const back = Math.min(head, .45 * length);
  const ux = dx / length;
  const uy = dy / length;
  const end = { x: b.x - ux * back, y: b.y - uy * back };
  pen.beginPath();
  pen.moveTo(a.x, a.y);
  pen.lineTo(b.x, b.y);
  pen.moveTo(end.x - uy * back * .43, end.y + ux * back * .43);
  pen.lineTo(b.x, b.y);
  pen.lineTo(end.x + uy * back * .43, end.y - ux * back * .43);
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke();
}

export function circle(pen: CanvasRenderingContext2D, point: Point, radius: number, color: string, fill: boolean, width = 1): void {
  pen.beginPath();
  pen.arc(point.x, point.y, radius, 0, Math.PI * 2);

  if (fill) {
    pen.fillStyle = color;
    pen.fill();
  } else {
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.stroke();
  }
}

export function hatch(pen: CanvasRenderingContext2D, box: Box, color: string, stride = 6, strength = 1): void {
  clip(pen, box);
  pen.strokeStyle = color;
  pen.lineWidth = .65;
  pen.globalAlpha = strength;
  pen.beginPath();

  for (let x = box.x - box.h; x < box.x + box.w; x += stride) {
    pen.moveTo(x, box.y + box.h);
    pen.lineTo(x + box.h, box.y);
  }

  pen.stroke();
  pen.restore();
}

/** Integer CSS-pixel marks collected in one raster, with optional finer
 * sampling for magnified orbit detail. */
export class PointRaster {
  private readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;
  private points?: Float32Array;
  private key = '';

  constructor() {
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('The map cannot create a point image.');

    this.context = context;
  }

  draw(pen: CanvasRenderingContext2D, box: Box, points: Float32Array, colors: Colors, window = UNIT, limit = points.length / 2, density = .42, scale = 1): void {
    const side = Math.max(1, Math.round(Math.min(box.w, box.h) * scale));
    const total = Math.min(points.length / 2, Math.floor(limit));
    const key = [side, total, colors.ink, window.x, window.y, window.w, window.h, density].join('/');

    if (this.points !== points || this.key !== key) {
      this.canvas.width = side;
      this.canvas.height = side;
      const image = this.context.createImageData(side, side);
      const available = Math.max(1, Math.floor(side * side * density));
      const count = Math.min(total, available);

      for (let index = 0; index < count; index++) {
        const point = Math.floor(index * total / count) * 2;
        const x = (sample(points, point) - window.x) / window.w;
        const y = (displayY(sample(points, point + 1)) - window.y) / window.h;

        if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;

        const column = Math.floor(x * side);
        const row = side - 1 - Math.floor(y * side);
        image.data[4 * (row * side + column) + 3] = 255;
      }

      this.context.putImageData(image, 0, 0);
      this.context.globalCompositeOperation = 'source-in';
      this.context.fillStyle = colors.ink;
      this.context.fillRect(0, 0, side, side);
      this.context.globalCompositeOperation = 'source-over';
      this.key = key;
      this.points = points;
    }

    pen.save();
    const transform = pen.getTransform();
    pen.imageSmoothingEnabled = scale > 1 && scale > Math.hypot(transform.a, transform.b);
    pen.drawImage(this.canvas, box.x, box.y, box.w, box.h);
    pen.restore();
  }
}
