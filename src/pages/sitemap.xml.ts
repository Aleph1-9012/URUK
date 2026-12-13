import type { APIRoute } from 'astro';
import { pageDates } from '../content/dates';
import { publishedResults, type ResultEntry } from '../content/results';
import { canonical, staticPages } from '../lib/site';

function entry(path: string, article?: ResultEntry['data']) {
  const { modified } = pageDates(path, article);
  const lastmod = modified ? `<lastmod>${modified}</lastmod>` : '';

  return `  <url><loc>${canonical(path)}</loc>${lastmod}</url>`;
}

export const GET: APIRoute = async () => {
  const urls = staticPages.map(({ path }) => entry(path));

  for (const { data } of await publishedResults()) {
    urls.push(entry(`/results/${data.family}/`, data));
  }

  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
