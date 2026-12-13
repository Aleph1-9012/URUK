import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { DOMParser, onWarningStopParsing } from '@xmldom/xmldom';
import { parseFrontmatter } from 'astro/markdown';
import { z } from 'astro/zod';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';
import { pageDates } from '../src/content/dates';
import { result } from '../src/content/schema';
import { indexNowKey } from '../src/lib/indexnow';
import { socialPlatePath } from '../src/lib/social/plate';
import { checkSocialPlate, checkTrenchLayout } from './check-social-plate';
import { socialMoments } from './social-moments';

const site = 'https://uruk.page';
const requireDates = process.argv.includes('--require-dates');
const dist = 'dist';
const files = await readdir(dist, { recursive: true, withFileTypes: true });
const assets = files.filter((file) => file.isFile());
const sizes = await Promise.all(assets.map(async (file) => (await stat(join(file.parentPath, file.name))).size));
const largest = Math.max(...sizes);

assert.ok(assets.length <= 20000 && largest <= 25 * 1024 ** 2, 'Workers Free static asset limit exceeded');

const robots = await readFile(join(dist, 'robots.txt'), 'utf8');

assert.match(robots, /^User-agent:\s*\*\s*Allow:\s*\/\s*$/im);
assert.match(robots, /^Sitemap: https:\/\/uruk\.page\/sitemap\.xml$/m);
assert.doesNotMatch(robots, /^Disallow:\s*\//im);
assert.doesNotMatch(await readFile(join(dist, '_headers'), 'utf8'), /x-robots-tag:.*noindex/i);

const key = indexNowKey(process.env.INDEXNOW_KEY);
const drafts = process.env.URUK_DRAFTS === '1';
const token = drafts ? undefined : process.env.CLOUDFLARE_ANALYTICS_TOKEN?.trim();

if (key && !drafts) assert.equal(await readFile(join(dist, `${key}.txt`), 'utf8'), key);

const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
const xml = new DOMParser({ onError: onWarningStopParsing }).parseFromString(sitemap, 'application/xml');
const dates = new Map<string, string | undefined>();

assert.equal(xml.documentElement?.namespaceURI, 'http://www.sitemaps.org/schemas/sitemap/0.9');
assert.equal(xml.documentElement.tagName, 'urlset');

for (const entry of Array.from(xml.getElementsByTagName('url'))) {
  const loc = entry.getElementsByTagName('loc')[0]?.textContent;
  const lastmod = entry.getElementsByTagName('lastmod')[0]?.textContent ?? undefined;

  assert.ok(loc && !dates.has(loc), `Missing or duplicate URL: ${loc}`);
  if (requireDates) assert.ok(lastmod, `Missing lastmod for ${loc}`);
  if (lastmod !== undefined) z.iso.datetime().parse(lastmod);

  dates.set(loc, lastmod);
}

const articles = new Map<string, z.output<typeof result>>();
const directory = 'src/content/results';
const excluded = ['404.html'];

for (const file of await readdir(directory)) {
  if (!file.endsWith('.md')) continue;

  const { frontmatter } = parseFrontmatter(await readFile(join(directory, file), 'utf8'));
  const data = result.parse(frontmatter);

  const route = `/results/${data.family}/`;

  if (data.draft) {
    const document = `results/${data.family}/index.html`;

    assert.equal(await Bun.file(join(dist, document)).exists(), drafts);
    assert.ok(!await Bun.file(join(dist, 'social', data.family + '.jpg')).exists());
    if (drafts) excluded.push(document);
  } else {
    articles.set(route, data);
  }
}

const paths = ['/', '/about/', '/how-we-check/', '/results/', ...articles.keys()];

assert.deepEqual([...dates.keys()].sort(), paths.map((path) => site + path).sort());

const structured = z.object({
  '@context': z.literal('https://schema.org'),
  '@graph': z.tuple([
    z.object({
      '@type': z.enum(['Article', 'WebPage', 'AboutPage', 'CollectionPage']),
      headline: z.string().optional(),
      url: z.url(),
      description: z.string(),
      image: z.url(),
      datePublished: z.iso.datetime().optional(),
      dateModified: z.iso.datetime().optional(),
      mainEntity: z.object({
        '@type': z.literal('ItemList'),
        itemListElement: z.array(z.object({ url: z.url() })),
      }).optional(),
    }),
    z.discriminatedUnion('@type', [
      z.object({ '@type': z.literal('WebSite'), url: z.url() }),
      z.object({ '@type': z.literal('BreadcrumbList'), itemListElement: z.array(z.object({ position: z.number(), item: z.url() })) }),
    ]),
  ]),
});

function* elements(parent: Html.ParentNode): Generator<Html.Element> {
  for (const child of parent.childNodes) {
    if (!('tagName' in child)) continue;

    yield child;
    yield* elements(child);
  }
}

function text(element: Html.Element): string {
  return element.childNodes.map((node) => 'value' in node ? node.value : '').join('');
}

function attr(element: Html.Element, name: string) {
  return element.attrs.find((entry) => entry.name === name)?.value;
}

const titles = new Set<string>();
const descriptions = new Set<string>();
const images = new Set<string>();
const plates = new Map<bigint, string>();

for (const file of excluded) {
  const html = await readFile(join(dist, file), 'utf8');
  const nodes = Array.from(elements(parse(html)));

  assert.ok(nodes.some((node) => node.tagName === 'meta' && attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex'), file);
  assert.ok(!nodes.some((node) => attr(node, 'rel') === 'canonical'), file);
}

async function checkPage(path: string) {
  const url = site + path;
  const article = articles.get(path);
  const html = await readFile(join(dist, path, 'index.html'), 'utf8');
  const nodes = Array.from(elements(parse(html, { scriptingEnabled: false })));
  const tags = (name: string) => nodes.filter((node) => node.tagName === name);
  const meta = new Map<string, string>();

  for (const node of tags('meta')) {
    const name = attr(node, 'name') ?? attr(node, 'property');

    if (!name) continue;

    assert.ok(!meta.has(name) && node.parentNode?.nodeName === 'head', name);
    meta.set(name, attr(node, 'content') ?? '');
  }

  for (const key of ['robots', 'googlebot', 'bingbot', 'yandex']) {
    assert.doesNotMatch(meta.get(key) ?? '', /noindex|nofollow|none/i);
  }
  assert.equal(tags('main').length, 1);
  assert.equal(tags('h1').length, 1);
  assert.ok(tags('img').every((img) => attr(img, 'alt') !== undefined));

  let level = 0;

  for (const node of nodes) {
    if (!/^h[1-6]$/.test(node.tagName)) continue;

    const next = Number(node.tagName[1]);

    assert.ok(next <= level + 1, `Skipped heading level before ${text(node)}`);
    level = next;
  }

  const links = new Set(tags('a').map((link) => attr(link, 'href')));

  assert.ok(links.has('/results/') && links.has('/how-we-check/'));
  if (path === '/') assert.equal(nodes.filter((node) => attr(node, 'class') === 'dig__answer').length, 4);

  const title = tags('title').filter((node) => node.parentNode?.nodeName === 'head');
  const description = meta.get('description');
  const canonical = tags('link').filter((link) => attr(link, 'rel') === 'canonical');

  assert.equal(title.length, 1);
  assert.equal(canonical.length, 1);
  assert.equal(attr(canonical[0]!, 'href'), url);
  assert.equal(meta.get('og:url'), url);
  assert.equal(meta.get('og:type'), article ? 'article' : 'website');
  assert.ok(description && !descriptions.has(description));
  descriptions.add(description);

  const name = text(title[0]!);

  assert.ok(name && name.length <= 60 && !titles.has(name), name);
  titles.add(name);

  const image = meta.get('og:image');
  const slug = article?.family ?? (path === '/' ? 'home' : path.slice(1, -1));
  const jpeg = await readFile(join(dist, 'social', slug + '.jpg'));
  const version = createHash('sha256').update(jpeg).digest('hex').slice(0, 8);

  assert.ok(jpeg.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), 'Social image must be a JPEG');
  assert.equal(image, `${site}/social/${slug}.jpg?v=${version}`);
  assert.equal(meta.get('og:image:type'), 'image/jpeg');
  assert.ok(!images.has(image));
  images.add(image);
  assert.ok(meta.get('og:image:alt'));
  assert.equal(meta.get('twitter:card'), 'summary_large_image');
  assert.equal(meta.get('twitter:image:alt'), meta.get('og:image:alt'));

  for (const prefix of ['twitter', 'og']) {
    assert.equal(meta.get(prefix + ':title'), name);
    assert.equal(meta.get(prefix + ':description'), description);
    assert.equal(meta.get(prefix + ':image'), image);
  }

  const card = await loadImage(jpeg);
  const { width, height } = card;

  assert.deepEqual([width, height], [1200, 630]);
  assert.equal(meta.get('og:image:width'), String(width));
  assert.equal(meta.get('og:image:height'), String(height));

  if (article) {
    const source = socialPlatePath(article.family);
    const captured = await Bun.file(source).exists();

    if (!captured) {
      const advice = `Missing ${source}. Run bun run generate:social-plates ${article.family}.`;

      assert.ok(!socialMoments.has(article.family), advice);
      console.warn(`Using the ornament for ${path}. ${advice}`);
    }

    const signature = checkSocialPlate(card, captured ? await loadImage(source) : undefined);

    if (signature !== undefined) {
      checkTrenchLayout(card);
      assert.ok(!plates.has(signature), `Duplicate social plate from ${plates.get(signature)}`);
      plates.set(signature, path);
    }
  }

  const scripts = tags('script');
  const ld = scripts.filter((el) => attr(el, 'type') === 'application/ld+json');
  const analytics = scripts.filter((el) => attr(el, 'src') === 'https://static.cloudflareinsights.com/beacon.min.js');

  assert.equal(analytics.length, token ? 1 : 0);
  if (token) assert.deepEqual(JSON.parse(attr(analytics[0]!, 'data-cf-beacon') ?? ''), { token });
  assert.equal(ld.length, 1);

  const [page, secondary] = structured.parse(JSON.parse(text(ld[0]!)))['@graph'];
  const expected = pageDates(path, article);

  assert.equal(page.url, url);
  assert.equal(page.description, description);
  assert.equal(page.image, image);
  assert.equal(page.dateModified, dates.get(url));
  assert.equal(page.dateModified, expected.modified);

  if (article) {
    if (requireDates) assert.ok(page.datePublished, `Missing datePublished for ${url}`);
    assert.equal(page['@type'], 'Article');
    assert.equal(page.headline, text(tags('h1')[0]!));
    assert.equal(page.datePublished, expected.published);
    assert.equal(page.datePublished, meta.get('article:published_time'));
    assert.equal(page.dateModified, meta.get('article:modified_time'));
    if (page.datePublished && page.dateModified) assert.ok(page.datePublished <= page.dateModified);
    assert.equal(tags('article').length, 1);
    assert.ok(tags('section').some((node) => attr(node, 'id') === 'the-problem'));
    assert.ok(tags('section').some((node) => attr(node, 'id') === 'sources'));
  }

  if (path === '/') {
    assert.equal(secondary['@type'], 'WebSite');
    assert.equal(secondary.url, url);
    assert.equal(meta.get('google-site-verification'), process.env.GOOGLE_SITE_VERIFICATION?.trim() || undefined);
    assert.equal(meta.get('msvalidate.01'), process.env.BING_SITE_VERIFICATION?.trim() || undefined);
    assert.equal(meta.get('yandex-verification'), process.env.YANDEX_SITE_VERIFICATION?.trim() || undefined);
  } else {
    assert.equal(secondary['@type'], 'BreadcrumbList');

    const trail = article ? [site + '/', site + '/results/', url] : [site + '/', url];

    assert.deepEqual(secondary.itemListElement, trail.map((item, index) => ({ item, position: index + 1 })));
  }

  if (path === '/results/') {
    assert.equal(page['@type'], 'CollectionPage');
    assert.deepEqual(page.mainEntity?.itemListElement.map((item) => item.url).sort(), [...articles.keys()].map((key) => site + key).sort());

    for (const key of articles.keys()) assert.ok(links.has(key), key);
  }
}

for (const path of paths) {
  try {
    await checkPage(path);
  } catch (error) {
    throw new Error(`SEO check failed for ${path}`, { cause: error });
  }
}

const dated = [...dates.values()].filter(Boolean).length;

console.log(`Checked ${paths.length} public URLs (${dated} dated), ${articles.size} articles, ${images.size} social images (${plates.size} matched plates) and ${assets.length} static files (largest ${largest} bytes).`);
