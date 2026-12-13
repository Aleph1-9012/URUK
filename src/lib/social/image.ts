import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { ReviewStatus } from '../../content/review-status';
import { origin } from '../site';
import { renderCard, type SocialCard } from './card';
import { socialPlatePath } from './plate';

export type SocialSource =
  | { slug: string; headline: string }
  | { family: string; topic: string; status: ReviewStatus };

function cardFor(source: SocialSource): SocialCard {
  if ('slug' in source) return { headline: source.headline };

  const { family, topic, status } = source;
  const still = socialPlatePath(family);
  const trench = existsSync(still) ? { family, status, still } : { family, status };

  return { headline: topic, trench };
}

async function encode(source: SocialSource, slug: string) {
  const jpeg = await renderCard(cardFor(source));
  const version = createHash('sha256').update(jpeg).digest('hex').slice(0, 8);

  return { jpeg, url: `${origin}/social/${slug}.jpg?v=${version}` };
}

// Astro can render the HTML or the JPEG first. Share one encoding per slug
// during the static build and always pick up edits on the dev server.
const images = new Map<string, ReturnType<typeof encode>>();

export function socialImage(source: SocialSource) {
  const slug = 'family' in source ? source.family : source.slug;

  if (!import.meta.env.PROD) return encode(source, slug);

  const cached = images.get(slug);

  if (cached) return cached;

  const image = encode(source, slug);
  images.set(slug, image);

  return image;
}
