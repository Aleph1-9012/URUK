import type { APIRoute, GetStaticPaths } from 'astro';
import { existsSync } from 'node:fs';
import { publishedResults } from '../../content/results';
import { staticPages } from '../../lib/site';
import { renderCard, type SocialCard } from '../../lib/social/card';
import { socialPlatePath } from '../../lib/social/plate';

export const getStaticPaths: GetStaticPaths = async () => {
  const results = await publishedResults();

  return [
    ...staticPages.map(({ slug, headline }) => ({ params: { slug }, props: { headline } })),
    ...results.map(({ data: { family, topic, status } }) => {
      const still = socialPlatePath(family);
      const trench = existsSync(still) ? { family, status, still } : { family, status };

      return { params: { slug: family }, props: { headline: topic, trench } };
    }),
  ];
};

export const GET: APIRoute<SocialCard> = async ({ props }) => {
  const image = await renderCard(props);

  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg' } });
};
