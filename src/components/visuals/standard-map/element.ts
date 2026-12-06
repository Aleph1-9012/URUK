import { createPlayer, type Player } from '../../plate/player';
import { swingAt, swingPeriod, swingTimeOf } from '../../plate/swing';
import { bindTrack, wake, type Track } from '../../plate/track';
import { describeK, formatK } from './labels';
import { FILM, K_MAX, K_MIN, K_START } from './orbits';
import type { OrbitJob, OrbitPicture } from './worker';

const SETTLE_AFTER = 250;

class UrukStandardMap extends HTMLElement {
  private worker: Worker | undefined;
  private track: Track | undefined;
  private player: Player | undefined;
  private observer: ResizeObserver | undefined;
  private canvas: HTMLCanvasElement | null = null;
  private k = K_START;
  private busy = false;
  private waiting: OrbitJob | undefined;
  private sequence = 0;
  private minAccepted = 0;
  private settle: number | undefined;

  private readonly onPicture = (event: MessageEvent<OrbitPicture>) => {
    const picture = event.data;
    this.busy = false;

    if (picture.id >= this.minAccepted && this.canvas && picture.width === this.canvas.width && picture.height === this.canvas.height) {
      this.canvas.getContext('2d')?.putImageData(new ImageData(picture.pixels, picture.width, picture.height), 0, 0);
      this.querySelector('[data-plate-loader]')?.setAttribute('hidden', '');
    }

    this.sendWaiting();
  };

  private readonly onClick = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest('[data-reset]')) {
      this.track?.glide(K_START);
      this.change(K_START, true);
      this.player?.seek(swingTimeOf(FILM, K_START));
    }
  };

  private readonly onWorkerError = (event: ErrorEvent) => {
    event.preventDefault();
    this.fail(event.message || 'The standard map calculation could not finish.');
  };

  private readonly onMessageError = () => {
    this.fail('The standard map picture could not be transferred.');
  };

  connectedCallback(): void {
    this.canvas = this.querySelector<HTMLCanvasElement>('[data-map-canvas]');
    const figure = this.querySelector<HTMLElement>('[data-map-figure]');
    const track = this.querySelector<HTMLElement>('[data-track]');

    if (!this.canvas || !figure || !track) {
      return;
    }

    this.removeAttribute('data-numerics-error');
    this.querySelector('[data-plate-loader]')?.removeAttribute('hidden');
    try {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.fail('The standard map worker could not start.');

      return;
    }

    this.worker.addEventListener('message', this.onPicture);
    this.worker.addEventListener('error', this.onWorkerError);
    this.worker.addEventListener('messageerror', this.onMessageError);
    this.track = bindTrack(track, {
      min: K_MIN,
      max: K_MAX,
      step: 0.01,
      page: 0.1,
      value: this.k,
      describe: describeK,
      onInput: (k, settled) => {
        this.player?.pause();
        this.change(k, settled);
        this.player?.seek(swingTimeOf(FILM, k));
      },
    });
    this.player = createPlayer(this, {
      period: swingPeriod(FILM),
      start: swingTimeOf(FILM, this.k),
      onFrame: (time) => {
        const k = swingAt(FILM, time);
        this.track?.glide(k);

        // Playback samples a new orbit only when the worker can accept it.
        // Explicit slider and reset requests can supersede an in-flight orbit.
        if (!this.busy && k !== this.k) {
          this.change(k, false);
        }
      },
    });
    this.addEventListener('click', this.onClick);
    this.observer = new ResizeObserver(() => this.resize(figure));
    this.observer.observe(figure);
    wake(this);
    this.resize(figure, true);
  }

  disconnectedCallback(): void {
    this.stopWorker();
    this.track?.destroy();
    this.track = undefined;
    this.player?.destroy();
    this.player = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.canvas = null;
    this.removeEventListener('click', this.onClick);
    this.removeAttribute('data-numerics-error');
  }

  private stopWorker(): void {
    this.worker?.removeEventListener('message', this.onPicture);
    this.worker?.removeEventListener('error', this.onWorkerError);
    this.worker?.removeEventListener('messageerror', this.onMessageError);
    this.worker?.terminate();
    this.worker = undefined;
    this.busy = false;
    this.waiting = undefined;
    window.clearTimeout(this.settle);
    this.settle = undefined;
    this.minAccepted = ++this.sequence;
  }

  private fail(reason: string): void {
    this.stopWorker();
    this.player?.pause();
    this.observer?.disconnect();

    if (this.canvas) {
      this.canvas.getContext('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    this.setAttribute('data-numerics-error', reason);
    this.querySelector('[data-plate-loader]')?.setAttribute('hidden', '');
    const controls = this.querySelector('[data-plate-controls]');
    controls?.setAttribute('inert', '');
    controls?.removeAttribute('data-waiting');
  }

  private change(k: number, settled: boolean): void {
    this.k = k;
    const readout = this.querySelector('[data-readout]');

    if (readout) {
      readout.textContent = `k = ${formatK(k)}`;
    }

    this.canvas?.setAttribute('aria-label', `Orbits of the standard map at ${describeK(k)}.`);
    this.draw(!settled);
    window.clearTimeout(this.settle);

    if (!settled && this.worker) {
      this.settle = window.setTimeout(() => this.draw(false), SETTLE_AFTER);
    }
  }

  private resize(figure: HTMLElement, force = false): void {
    if (!this.canvas) {
      return;
    }

    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(figure.clientWidth * ratio);
    const height = Math.round(figure.clientHeight * ratio);

    if (width === 0 || height === 0 || (!force && width === this.canvas.width && height === this.canvas.height)) {
      return;
    }

    this.canvas.width = width;
    this.canvas.height = height;
    this.draw(false);
  }

  private draw(draft: boolean): void {
    if (!this.worker || !this.canvas || this.canvas.width === 0) {
      return;
    }

    const dot = Math.max(1, Math.round(window.devicePixelRatio || 1));
    this.waiting = { id: ++this.sequence, k: this.k, canvas: { width: this.canvas.width, height: this.canvas.height, dot }, draft };

    if (!draft) {
      this.minAccepted = this.sequence;
    }

    this.sendWaiting();
  }

  private sendWaiting(): void {
    if (this.busy || !this.waiting || !this.worker) {
      return;
    }

    this.busy = true;
    const job = this.waiting;
    this.waiting = undefined;

    try {
      this.worker.postMessage(job);
    } catch {
      this.fail('The standard map calculation could not start.');
    }
  }
}

if (!customElements.get('uruk-standard-map')) {
  customElements.define('uruk-standard-map', UrukStandardMap);
}
