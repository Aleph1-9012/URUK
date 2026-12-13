import { z } from 'astro/zod';

const key = z.string().regex(/^[A-Za-z0-9-]{8,128}$/, 'Invalid INDEXNOW_KEY');

export function indexNowKey(value: string | undefined): string | undefined {
  return value ? key.parse(value) : undefined;
}
