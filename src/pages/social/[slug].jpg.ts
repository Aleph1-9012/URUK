import type { APIRoute, GetStaticPaths } from 'astro';
import { publishedResults } from '../../content/results';
import { staticPages } from '../../lib/site';
import { socialImage, type SocialSource } from '../../lib/social/image';

export const getStaticPaths: GetStaticPaths = async () => {
  const results = await publishedResults();

  return [
    ...staticPages.map(({ slug, headline }) => ({ params: { slug }, props: { slug, headline } })),
    ...results.map(({ data: { family, topic, status } }) => ({
      params: { slug: family },
      props: { family, topic, status },
    })),
  ];
};

export const GET: APIRoute<SocialSource> = async ({ props }) => {
  const { jpeg } = await socialImage(props);

  return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
};
