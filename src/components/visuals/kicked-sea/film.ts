import { PAGE_TONES, type FilmFrame } from '../../plate/frame';
import { FilmLabels } from '../../plate/labels';
import type { FilmData } from './math';
import { filmLayout } from './layout';
import { PointRaster, type Colors } from './drawing';
import { drawInset, drawIslandInset, drawMap, sweepSample } from './torus';
import { drawPanels } from './panels';

export { filmLayout } from './layout';

export class KickedSeaFilm {
  private width = 1;
  private height = 1;
  private density = 1;
  private colors: Colors = PAGE_TONES;
  private readonly labels: FilmLabels;
  private readonly mapRaster = new PointRaster();
  private readonly insetRaster = new PointRaster();
  private readonly islandSeaRaster = new PointRaster();
  private readonly islandRingRaster = new PointRaster();
  private data?: FilmData;

  constructor(root: HTMLElement, private readonly pen: CanvasRenderingContext2D) {
    this.labels = new FilmLabels(root, { horizontal: 6, vertical: 4 });
  }

  setData(data: FilmData): void {
    this.data = data;
  }

  resize({ width, height, density, tones }: FilmFrame): void {
    this.width = width;
    this.height = height;
    this.density = density;
    this.colors = tones;
    this.labels.resize(width, height);
  }

  draw(time: number): void {
    if (!this.data) return;

    const layout = filmLayout(this.width, this.height, time);
    const frame = sweepSample(this.data, time);
    this.labels.beginFrame();
    this.pen.setTransform(this.density, 0, 0, this.density, 0, 0);
    this.pen.clearRect(0, 0, this.width, this.height);
    this.pen.lineCap = 'round';
    this.pen.lineJoin = 'round';
    drawMap(this.pen, layout, this.data, time, frame, this.colors, this.mapRaster, this.islandRingRaster);

    if (time >= 22500 && time < 29000) drawIslandInset(this.pen, layout, this.data.island, time, this.colors, this.islandSeaRaster, this.islandRingRaster);
    if (time >= 42000 && time < 49200) drawInset(this.pen, layout, this.data.inset, time, this.colors, this.insetRaster);

    drawPanels(this.pen, layout, this.data, frame, time, this.colors, this.labels.place);
    this.labels.endFrame();
  }
}
