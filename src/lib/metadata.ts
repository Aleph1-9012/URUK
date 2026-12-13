import { pageDates } from '../content/dates';
import { paperBase, type ResultEntry } from '../content/results';
import { approvalScope } from '../content/review-status';
import { canonical, resultTitle, staticPages } from './site';
import { socialImage } from './social/image';

export type SitePage =
  | { kind: 'home' | 'about' | 'how-we-check' | '404' }
  | { kind: 'results'; entries: readonly ResultEntry[] }
  | { kind: 'article'; data: ResultEntry['data'] };

function articlePage(data: ResultEntry['data']) {
  const { family, topic, title, status } = data;
  const note = `See what the AI paper claims and why Uruk labels this result “${status}”.`;
  const shortNote = `Uruk’s review label is “${status}”.`;

  return {
    path: `/results/${family}/`,
    slug: family,
    schema: 'Article',
    headline: title,
    title: resultTitle(topic, family),
    description: `${title} ${title.length + note.length < 160 ? note : shortNote}`,
  };
}

function breadcrumbs(url: string, name: string, article: boolean) {
  const trail = [{ name: 'Uruk', item: canonical('/') }];

  if (article) trail.push({ name: 'All results', item: canonical('/results/') });

  trail.push({ name, item: url });

  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(({ name, item }, index) => ({
      '@type': 'ListItem', position: index + 1, name, item,
    })),
  };
}

function itemList(entries: readonly ResultEntry[]) {
  const itemListElement = [];

  for (const { data } of entries) {
    if (data.draft) continue;

    itemListElement.push({
      '@type': 'ListItem',
      position: itemListElement.length + 1,
      name: data.paperTitle,
      url: canonical(`/results/${data.family}/`),
    });
  }

  return { '@type': 'ItemList', itemListElement };
}

export async function metadata(page: SitePage) {
  if (page.kind === '404') return { title: 'Page not found · Uruk' };

  const article = page.kind === 'article' ? page.data : undefined;
  const info = article ? articlePage(article) : staticPages.find(({ slug }) => slug === page.kind);

  if (!info) throw new Error(`Missing page metadata for ${page.kind}.`);
  if (article?.draft) return { title: info.title };

  const { title, description, headline, path, slug } = info;
  const url = canonical(path);
  const { url: image } = await socialImage(article ?? info);
  const imageAlt = article
    ? ['Uruk', 'Trench ' + slug, article.topic, article.status, approvalScope(slug, article.status)].filter(Boolean).join(' · ')
    : `Uruk · ${headline}`;
  const { published, modified } = pageDates(path, article);
  const common = { '@type': info.schema, url, description, image, inLanguage: 'en', dateModified: modified };
  const site = { '@type': 'WebSite', '@id': canonical('/') + '#website', name: 'Uruk', url: canonical('/') };

  const primary = article ? {
    ...common,
    headline,
    mainEntityOfPage: url,
    datePublished: published,
    author: { '@type': 'Organization', name: 'Uruk', url: canonical('/about/') },
    citation: article.papers.map((paper) => paperBase + paper),
  } : {
    ...common,
    name: title,
    isPartOf: { '@id': site['@id'] },
    mainEntity: page.kind === 'results' ? itemList(page.entries) : undefined,
  };
  const secondary = page.kind === 'home' ? site : breadcrumbs(url, article?.topic ?? headline, !!article);
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': [primary, secondary] });

  return {
    title,
    description,
    url,
    image,
    imageAlt,
    published: article && published,
    modified: article && modified,
    json: json.replaceAll('<', '\\u003c'),
  };
}
