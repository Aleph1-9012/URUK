import { highlight, matches, queryWords, readSearch, searchText } from './matching';
import { readStatusKind, statusLabel } from '../../content/review-status';

function markKeyboardFocus(input: HTMLInputElement, signal: AbortSignal): void {
  const box = input.closest('.menu-search');

  if (!box) return;

  let tabPressed = false;
  const hideRing = () => box.removeAttribute('data-keyboard-focus');

  document.addEventListener('keydown', (event) => {
    tabPressed = event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey;
  }, { capture: true, signal });
  window.addEventListener('keyup', () => { tabPressed = false; }, { capture: true, signal });
  window.addEventListener('blur', () => { tabPressed = false; }, { signal });
  document.addEventListener('focusin', (event) => {
    if (event.target === input) box.toggleAttribute('data-keyboard-focus', tabPressed);
    tabPressed = false;
  }, { capture: true, signal });
  document.addEventListener('pointerdown', () => {
    tabPressed = false;
    hideRing();
  }, { capture: true, signal });
  input.addEventListener('blur', hideRing, { signal });
  signal.addEventListener('abort', hideRing, { once: true });
}

class UrukMenu extends HTMLElement {
  private events: AbortController | undefined;

  // The roll's script is loaded on its own, so the Menu does not pull in a second file before it can run.
  connectedCallback(): void {
    void customElements.whenDefined('uruk-roll').then(() => this.start());
  }

  disconnectedCallback(): void {
    this.events?.abort();
    this.events = undefined;
  }

  private start(): void {
    const input = this.querySelector<HTMLInputElement>('[data-search]');
    const roll = this.querySelector('uruk-roll');

    if (this.events || !this.isConnected || !input || !roll) {
      return;
    }

    this.events = new AbortController();
    const { signal } = this.events;
    markKeyboardFocus(input, signal);

    const buttons = this.querySelectorAll<HTMLButtonElement>('[data-filter]');
    const liveStatus = this.querySelector<HTMLElement>('[data-result-status]');
    const cards = roll.cards.map(({ dataset: { family, topic, title, paperTitle, status } }) => ({
      indexRow: this.querySelector<HTMLElement>(`[data-index-family="${family}"]`),
      family: family ?? '',
      text: searchText(family, topic, title, paperTitle),
      status: status ?? '',
    }));
    const highlights = Array.from(this.querySelectorAll<HTMLElement>('[data-highlight]'), (node) => ({ node, text: node.textContent ?? '' }));
    let highlightedQuery = this.querySelector('[data-highlight] mark') ? undefined : '';
    let state = readSearch(location.search);
    const availableStatuses = new Set(cards.map(item => item.status));
    let renderedStatus: typeof state.status | undefined;
    let pending: number | undefined;

    const render = () => {
      input.value = state.query;
      const query = state.query.trim();
      const words = queryWords(query);
      const status = statusLabel(state.status);
      const active = query !== '' || status !== '';
      const families = new Set<string>();

      for (const item of cards) {
        const visible = matches(item, words, state.status);

        if (item.indexRow) {
          item.indexRow.hidden = !visible;
        }

        if (visible) {
          families.add(item.family);
        }
      }

      if (highlightedQuery !== query) {
        for (const { node, text } of highlights) {
          node.replaceChildren(highlight(text, words));
        }

        highlightedQuery = query;
      }

      if (renderedStatus !== state.status) {
        for (const button of buttons) {
          const filter = button.dataset.filter ?? '';
          button.setAttribute('aria-pressed', String(filter === state.status));
          button.disabled = filter !== '' && filter !== state.status && !availableStatuses.has(filter);
        }

        renderedStatus = state.status;
      }

      const count = families.size;
      const found = `${count} ${count === 1 ? 'result' : 'results'}`;
      const scope = `${status}${query ? ` for “${query}”` : ''}`.trim();
      const description = count === 0 ? `No matching results ${scope}` : active ? `${found} ${scope}` : `All ${found}`;

      for (const label of this.querySelectorAll<HTMLElement>('[data-result-count]')) {
        label.textContent = description;
      }

      this.querySelector('[data-no-results]')?.toggleAttribute('hidden', count !== 0);
      this.querySelector('[data-result-index]')?.toggleAttribute('hidden', count === 0);
      this.querySelector('[data-clear]')?.toggleAttribute('hidden', state.query === '');

      roll.filterResults(families, {
        active,
        // The empty card already gives the query. Keep the phone heading within its two lines.
        description: count === 0 ? 'No matching results' : description,
        emptyMessage: query ? `No papers on the roll match “${query}”.` : `Nothing on the roll is ${status}.`,
      });

      return description;
    };
    let description = render();

    const announce = () => {
      if (liveStatus && liveStatus.textContent !== description) liveStatus.textContent = description;
    };
    const cancel = () => {
      window.clearTimeout(pending);
      pending = undefined;
    };
    const flush = () => {
      cancel();
      const url = new URL(location.href);

      for (const [key, value] of [['q', state.query], ['status', state.status]] as const) {
        if (value) {
          url.searchParams.set(key, value);
        } else {
          url.searchParams.delete(key);
        }
      }

      try {
        if (url.href !== location.href) history.replaceState(null, '', url);
      } catch {
        // Some browsers limit history writes. Search still works without them.
      }

      announce();
    };
    const flushPending = () => {
      if (pending !== undefined) flush();
    };
    const update = () => {
      description = render();
      flush();
    };
    const clear = () => {
      state.query = '';
      update();
      input.focus();
    };

    announce();

    input.addEventListener('input', () => {
      state.query = input.value;
      description = render();
      cancel();
      pending = window.setTimeout(flush, 250);
    }, { signal });
    input.addEventListener('blur', flushPending, { signal });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing) return;

      event.preventDefault();
      if (input.value !== '') clear();
      else input.blur();
    }, { signal });
    this.querySelector('[data-clear]')?.addEventListener('click', clear, { signal });

    document.addEventListener('keydown', (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || event.isComposing) return;

      const target = event.target;

      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;

      event.preventDefault();
      input.focus();
      input.closest('.menu-search')?.setAttribute('data-keyboard-focus', '');
    }, { signal });

    for (const button of buttons) {
      button.addEventListener('click', () => {
        state.status = readStatusKind(button.dataset.filter ?? '');
        update();
      }, { signal });
    }

    window.addEventListener('popstate', () => {
      cancel();
      state = readSearch(location.search);
      description = render();
      announce();
    }, { signal });
    window.addEventListener('pagehide', flushPending, { signal });
    signal.addEventListener('abort', cancel, { once: true });
  }
}

if (!customElements.get('uruk-menu')) {
  customElements.define('uruk-menu', UrukMenu);
}
