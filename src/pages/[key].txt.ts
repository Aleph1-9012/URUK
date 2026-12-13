import type { APIRoute, GetStaticPaths } from 'astro';
import { indexNowKey } from '../lib/indexnow';

export const getStaticPaths: GetStaticPaths = () => {
  const key = indexNowKey(process.env.INDEXNOW_KEY);

  return key && process.env.URUK_DRAFTS !== '1' ? [{ params: { key } }] : [];
};

export const GET: APIRoute = ({ params }) => new Response(params.key, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
});
