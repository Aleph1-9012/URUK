import { getCollection, type CollectionEntry } from 'astro:content';
import { validateResultIdentities } from './identity';

export type ResultEntry = CollectionEntry<'results'>;

export const paperBase = 'https://github.com/openai/math/blob/4eaee87548250b2682affda7d05d947c05554bae/';

async function results(includeDrafts: boolean): Promise<ResultEntry[]> {
  const entries = await getCollection('results');
  validateResultIdentities(entries);

  return entries.filter(({ data }) => includeDrafts || !data.draft).sort((a, b) => a.data.family.localeCompare(b.data.family));
}

export function visibleResults(): Promise<ResultEntry[]> {
  return results(import.meta.env.DEV || process.env.URUK_DRAFTS === '1');
}

export function publishedResults(): Promise<ResultEntry[]> {
  return results(false);
}

export function checkedDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}
