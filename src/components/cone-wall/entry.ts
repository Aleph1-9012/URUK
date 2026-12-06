import type { installSource } from './source';
import { firstStrike } from './cold';
import { blankLayout } from './material';
import { coneArrivalScripts } from './arrival-assets';
import { conePacks } from './arrival-packs';
const cover = document.querySelector<HTMLElement>('[data-cone-routes]');
const families = new Set(cover?.dataset.coneRoutes?.split(' '));
const root = document.documentElement;
const labels = new Map([
  ['/', 'URUK'], ['/about', 'ABOUT'], ['/how-we-check', 'HOW WE CHECK'],
  ['/results', 'ALL RESULTS'], ['/404', 'ERROR 404'], ['/404.html', 'ERROR 404'],
]);

function pathOf(url: URL) {
  return url.pathname.replace(/\/$/, '') || '/';
}

function journey(event: Event) {
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;

  if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute('download')
    || (anchor.target && anchor.target !== '_self')) return;

  const url = new URL(anchor.href);
  const path = pathOf(url);
  const from = pathOf(new URL(location.href));

  if (url.origin !== location.origin || (path === from && url.search === location.search)) return;

  const family = /^\/results\/(\d{3})$/.exec(path)?.[1];
  if (family && families.has(family)) {
    if (from === '/results' || /^\/results\/\d{3}$/.test(from)) return { owner: 'count' as const, url };
    return { owner: 'cone' as const, url, name: 'ALL RESULTS / ' + family };
  }

  const name = labels.get(path);
  if (name) return { owner: 'cone' as const, url, name };
  return undefined;
}

const atlas = cover?.querySelector<HTMLImageElement>('[data-cone-atlas]');
let source: ReturnType<typeof installSource> | undefined;
let sharedPrefetch: ((url: string) => void) | undefined;
let pending: {url:URL;name:string} | undefined;
let pressing = false;
let pendingTimer = 0;
let corner: HTMLCanvasElement | undefined;
function refresh() {
  if (pressing || !cover || !atlas) return;
  const next = firstStrike(blankLayout(),atlas);
  if (corner) corner.replaceWith(next); else cover.after(next);
  corner=next;
}
refresh();
atlas?.addEventListener('load',refresh);
if (window.ResizeObserver) {
  const observer=new ResizeObserver(([entry])=>{
    const width=root.clientWidth;
    const pixels=entry?.devicePixelContentBoxSize?.[0]?.inlineSize;
    if (!pixels || width<=0) return;
    const prior=window.urukConePixels;
    window.urukConePixels={width,pixels};
    if (prior?.width!==width || prior.pixels!==pixels) {refresh();source?.invalidate();}
  });
  try { observer.observe(root,{box:'device-pixel-content-box'}); } catch { observer.disconnect(); }
}
function show() { if (corner) corner.style.visibility = 'visible'; }
function hide() { if (corner) corner.style.visibility = 'hidden'; }
function reset() {
  clearTimeout(pendingTimer);
  pressing = false;
  pending = undefined;
  pointer = undefined;
  hide();
}
window.urukConeEntry={
  show,hide,reset,arrivalScripts,
  install(controller, prefetch) {
    source=controller;
    sharedPrefetch=prefetch;
    if (pending) {
      clearTimeout(pendingTimer);
      const {url,name}=pending;pending=undefined;source.close(url,name);
    }
  }
};
window.addEventListener('pagehide', () => clearTimeout(pendingTimer));
window.addEventListener('pageshow',event=>{if(event.persisted) reset();});
function decision(owner: string, reason: string) {
  if (cover?.dataset.coneDebug==='true') console.info('[cone] ' + owner + ': ' + reason);
}

function arrivalScripts(): string[] {
  const assets = document.getElementById('cone-config')?.dataset.coneAssets;
  return assets ? coneArrivalScripts(assets, conePacks, true) : [];
}

function preloadArrivalScripts(): void {
  for (const url of arrivalScripts()) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'script';
    link.href = url;
    document.head.append(link);
  }
}

const prefetchedPages = new Set<string>();

function prefetchPage(url: URL): void {
  const network: Navigator & { connection?: { saveData?: boolean; effectiveType?: string } } = navigator;
  if (network.connection?.saveData || /2g/.test(network.connection?.effectiveType ?? '')) return;

  const destination = new URL(url);
  destination.hash = '';
  const href = destination.href;
  if (prefetchedPages.has(href)) return;
  prefetchedPages.add(href);

  for (const existing of document.head.querySelectorAll<HTMLLinkElement>('link[rel~="prefetch"][href]')) {
    const target = new URL(existing.href);
    target.hash = '';
    if (target.href === href) return;
  }

  // A pointer or keyboard focus can still have Astro's delayed hover prefetch
  // queued. Use its public API once loaded so both paths share that cache.
  if (sharedPrefetch) {
    sharedPrefetch(href);
    return;
  }

  const link = document.createElement('link');
  if (link.relList?.supports?.('prefetch')) {
    link.rel = 'prefetch';
    link.href = href;
    document.head.append(link);
    return;
  }

  void fetch(href, { credentials: 'same-origin', priority: 'low', headers: { Accept: 'text/html' } })
    .then(response => response.arrayBuffer()).catch(() => {});
}

function cancelDeparture() {
  if (!pressing) return false;
  if (source) return source.cancel();

  reset();
  return true;
}

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (cancelDeparture()) event.preventDefault();
  else if (pointer) cancelPress();
});

window.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
    if (event.target instanceof Element && event.target.closest('a[href]')) decision('native','modified or already handled');
    return;
  }
  const route = journey(event);
  if (!route) { if (event.target instanceof Element && event.target.closest('a[href]')) decision('native', 'outside page routes'); return; }
  if (pressing || root.dataset.countStage === 'closing' || root.dataset.countStage === 'covered') {
    event.preventDefault();
    if (source) source.abandon();
    else reset();
    document.dispatchEvent(new Event('uruk:count-cancel'));
    location.assign(route.url.href);
    return;
  }
  if (root.dataset.countStage || root.dataset.coneStage === 'pressing' || root.dataset.coneStage === 'covered') {
    event.preventDefault();
    return;
  }
  document.dispatchEvent(new Event('uruk:cone-depart'));
  if (route.owner === 'count') {
    source?.releaseForCount();
    const request = new CustomEvent('uruk:count-link', { cancelable: true, detail: route.url });
    if (!document.dispatchEvent(request)) {
      event.preventDefault();
      prefetchPage(route.url);
      decision('count','result journey');
    }
  } else {
    event.preventDefault();
    prefetchPage(route.url);
    decision('wall',source?.ready()?'warm':'cold');
    if (pressing) return;
    pressing=true;show();
    preloadArrivalScripts();
    if (source) source.close(route.url,route.name);
    else {
      pending={url:route.url,name:route.name};
      pendingTimer=window.setTimeout(() => {
        reset();
        location.assign(route.url.href);
      },2500);
    }
  }
});

let pointer: {id:number;x:number;y:number} | undefined;
document.addEventListener('pointerdown', event=>{
  if (event.isPrimary && event.button===0 && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && journey(event)?.owner==='cone') {
    pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
    show();
  }
},{passive:true});
function cancelPress() { pointer=undefined;if (!pressing) hide(); }
document.addEventListener('pointermove',event=>{
  if (pointer?.id===event.pointerId && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)>8) cancelPress();
},{passive:true});
document.addEventListener('pointercancel',cancelPress,{passive:true});
document.addEventListener('pointerup',()=>setTimeout(cancelPress,0),{passive:true});
window.addEventListener('blur',cancelPress);
for (const type of ['pointerover', 'focusin', 'pointerdown', 'touchstart']) {
  document.addEventListener(type, event => { if (journey(event)?.owner === 'cone') source?.interest(); }, { passive: true });
}
