import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseFrontmatter } from 'astro/markdown';
import { z } from 'astro/zod';
import { indexNowKey } from '../src/lib/indexnow';
import { canonical, origin } from '../src/lib/site';

// Historical frontmatter may predate fields required by today's article schema.
const listing = z.object({
  draft: z.boolean().default(true),
  family: z.string().regex(/^\d{3}$/),
  title: z.string(),
  topic: z.string(),
  paperTitle: z.string().optional(),
  status: z.string(),
});

export function changedResults(since: string, cwd = process.cwd()) {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const base = git('rev-parse', '--verify', '--end-of-options', `${since}^{commit}`).trim();

  // Read both sides of the diff so a withdrawal or renumbering includes the old URL.
  function publishedChanges(from: string, to: string) {
    const files = git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', from, to, '--', 'src/content/results/*.md');
    const pages = new Map<string, { source: string; listing: string }>();

    for (const file of files.split('\0')) {
      if (!file) continue;

      const source = git('show', `${to}:${file}`);
      const data = listing.parse(parseFrontmatter(source).frontmatter);

      if (!data.draft) {
        pages.set(canonical(`/results/${data.family}/`), { source, listing: JSON.stringify(data) });
      }
    }

    return pages;
  }

  const before = publishedChanges('HEAD', base);
  const after = publishedChanges(base, 'HEAD');
  const changes = new Map<string, 'published' | 'removed'>();

  for (const url of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(url);
    const current = after.get(url);

    if (previous?.source === current?.source) continue;
    if (previous?.listing !== current?.listing) changes.set(canonical('/results/'), 'published');

    changes.set(url, current ? 'published' : 'removed');
  }

  return changes;
}

async function submit(changes: ReturnType<typeof changedResults>) {
  const key = indexNowKey(process.env.INDEXNOW_KEY);

  if (!key || process.env.URUK_DRAFTS === '1') {
    throw new Error('IndexNow needs INDEXNOW_KEY and a production build without drafts.');
  }

  const request = (url: string, method = 'GET') => fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(15000) });
  const verification = await request(`${origin}/${key}.txt`);

  const mime = verification.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();

  if (verification.status !== 200 || mime !== 'text/plain' || await verification.text() !== key) {
    throw new Error('IndexNow key is missing or incorrect on uruk.page.');
  }

  const sitemap = await request(`${origin}/sitemap.xml`);

  if (sitemap.status !== 200 || await sitemap.text() !== await readFile('dist/sitemap.xml', 'utf8')) {
    throw new Error('The deployed sitemap does not match this build.');
  }

  for (const [url, state] of changes) {
    const { status } = await request(url, 'HEAD');

    if (state === 'removed' ? status !== 404 && status !== 410 : status !== 200) {
      throw new Error(`Unexpected HTTP ${status} for ${url} (${state}).`);
    }
  }

  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(origin).host, key, urlList: [...changes.keys()] }),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });

  if (response.status !== 200 && response.status !== 202) {
    throw new Error(`IndexNow returned HTTP ${response.status}.`);
  }

  console.log(response.status === 202 ? 'IndexNow 202, key validation pending.' : 'IndexNow 200, submission received.');
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { since: { type: 'string' }, submit: { type: 'boolean' } } });

  if (!values.since) throw new Error('Usage: bun run indexnow --since <last-live-commit> [--submit]');

  const changes = changedResults(values.since);

  for (const [url, state] of changes) console.log(state, url);

  if (!changes.size) console.log('No published results changed.');
  else if (values.submit) await submit(changes);
  else console.log('Dry run. Add --submit after deploying this build.');
}
