class UrukFormula extends HTMLElement {
  private disconnect: (() => void) | undefined;

  connectedCallback(): void {
    if (this.disconnect) return;

    let frame: number | undefined;
    let connected = true;
    const schedule = () => {
      if (!connected || frame !== undefined) return;

      frame = requestAnimationFrame(() => {
        frame = undefined;
        this.fit();
      });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(this);
    this.fit();
    void document.fonts.ready.then(schedule);

    this.disconnect = () => {
      connected = false;
      observer.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }

  disconnectedCallback(): void {
    this.disconnect?.();
    this.disconnect = undefined;
  }

  private fit(): void {
    const single = this.querySelector<HTMLElement>('.formula-single');
    const broken = this.querySelector<HTMLElement>('.formula-broken');
    const viewport = this.querySelector<HTMLElement>('.formula-viewport');
    const hint = this.querySelector<HTMLElement>('.formula-hint');

    if (!single || !broken || !viewport || !hint) {
      return;
    }

    single.hidden = false;
    broken.hidden = true;

    if (single.scrollWidth > viewport.clientWidth) {
      single.hidden = true;
      broken.hidden = false;
    }

    const overflowing = viewport.scrollWidth > viewport.clientWidth;
    viewport.tabIndex = overflowing ? 0 : -1;
    hint.hidden = !overflowing;
  }
}

if (!customElements.get('uruk-formula')) {
  customElements.define('uruk-formula', UrukFormula);
}

function setInlineOverflow(viewport: Element, overflowing: boolean): void {
  viewport.parentElement?.toggleAttribute('data-overflow', overflowing);

  if (overflowing) {
    viewport.setAttribute('tabindex', '0');
    viewport.setAttribute('aria-description', 'Scroll horizontally to read the full formula.');
  } else {
    viewport.removeAttribute('tabindex');
    viewport.removeAttribute('aria-description');
  }
}

function fitInlineFormula(math: Element): void {
  setInlineOverflow(math, math.scrollWidth > math.clientWidth + 1);
}

function fitArticleFormula(formula: Element): void {
  const viewport = formula.querySelector('.formula-inline__viewport');
  if (!viewport) return;

  const width = formula.getBoundingClientRect().width;
  const overflowing = Array.from(viewport.children).some(piece => piece.getBoundingClientRect().width > width + 1);
  viewport.toggleAttribute('data-scroller', overflowing);
  setInlineOverflow(viewport, overflowing);
}

function watchInlineFormulas(): () => void {
  const inline = new Set<Element>();
  const articles = new Set<Element>();
  let frame: number | undefined;
  let active = true;

  function flush(): void {
    frame = undefined;

    for (const math of inline) {
      if (math.isConnected) fitInlineFormula(math);
      else observer.unobserve(math);
    }

    for (const formula of articles) {
      if (formula.isConnected) fitArticleFormula(formula);
    }

    inline.clear();
    articles.clear();
  }

  function schedule(): void {
    if (active && frame === undefined) frame = requestAnimationFrame(flush);
  }

  const observer = new ResizeObserver((entries) => {
    if (!active) return;

    for (const { target } of entries) {
      if (!target.isConnected) {
        observer.unobserve(target);
        continue;
      }

      const formula = target.closest('.formula-inline--article');
      if (formula) articles.add(formula);
      else inline.add(target);
    }

    schedule();
  });

  for (const math of document.querySelectorAll('.formula-inline:not(.formula-inline--article) math')) {
    observer.observe(math);
    fitInlineFormula(math);
  }

  for (const part of document.querySelectorAll('.formula-inline--article, .formula-inline__piece')) {
    observer.observe(part);
    if (part.matches('.formula-inline--article')) fitArticleFormula(part);
  }

  void document.fonts.ready.then(() => {
    if (!active) return;

    for (const math of document.querySelectorAll('.formula-inline:not(.formula-inline--article) math')) inline.add(math);
    for (const formula of document.querySelectorAll('.formula-inline--article')) articles.add(formula);
    schedule();
  });

  return () => {
    active = false;
    observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
    inline.clear();
    articles.clear();
  };
}

let stopWatching = watchInlineFormulas();
window.addEventListener('pagehide', () => stopWatching());
window.addEventListener('pageshow', (event) => {
  if (event.persisted) stopWatching = watchInlineFormulas();
});
