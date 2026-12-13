import { execFileSync } from 'node:child_process';
import { parseFrontmatter } from 'astro/markdown';
import { z } from 'astro/zod';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import type { Root, RootContent } from 'mdast';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { digResult } from '../components/dig/content';
import type { result } from './schema';

const pages = new Map([
  ['src/pages/index.astro', '/'],
  ['src/components/hero/Hero.astro', '/'],
  ['src/components/dig/Dig.astro', '/'],
  ['src/components/dig/content.ts', '/'],
  ['src/pages/results/index.astro', '/results/'],
  ['src/pages/how-we-check.astro', '/how-we-check/'],
  ['src/pages/about.astro', '/about/'],
]);

const featured = new Set<string>([digResult.family, ...digResult.related.map(({ family }) => family)]);

// Historical drafts and retired films need not match today's article schema.
const publishedArticle = z.object({
  draft: z.literal(false),
  topic: z.string(),
  title: z.string(),
  paperTitle: z.string().optional(),
  claim: z.string(),
  status: z.string(),
  link: z.string().optional(),
  papers: z.array(z.string()),
  visual: z.string().optional(),
});

interface Revision {
  file: string;
  blob: string;
  date: string;
}

type ArticleDates = Pick<z.output<typeof result>, 'family' | 'publishedAt' | 'updatedAt'>;

// Read first-parent history in bulk. A shallow boundary looks like one commit
// creating every page, so even the apparent first publication is unreliable.
function revisions(cwd: string) {
  const options = { cwd, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 } as const;
  const entries: Revision[] = [];
  let date = '';

  try {
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], options);

    if (shallow.toString().trim() !== 'false') return [];

    const log = execFileSync('git', [
      'log', '--first-parent', '--reverse', '--format=%cI', '--raw', '--no-abbrev', '--find-renames', '--no-color',
      '--', ...pages.keys(), 'src/content/results/*.md',
    ], options);

    for (const line of log.toString().split('\n')) {
      if (!line) continue;

      if (!line.startsWith(':')) {
        date = new Date(line).toISOString();
        continue;
      }

      const [info, ...paths] = line.split('\t');
      const file = paths.at(-1);
      const blob = info?.split(' ')[3];

      if (file && blob) entries.push({ file, blob, date });
    }

    const input = entries.flatMap(({ blob }) => /^0+$/.test(blob) ? [] : [blob]).join('\n');
    const batch = execFileSync('git', ['cat-file', '--batch'], { ...options, input });
    let offset = 0;

    return entries.map(({ file, blob, date }) => {
      if (/^0+$/.test(blob)) return { file, date, source: '' };

      // Git gives byte lengths, so split before decoding UTF-8 text.
      const end = batch.indexOf(10, offset);
      const size = Number(batch.toString('ascii', offset, end).split(' ')[2]);

      if (end < 0 || !Number.isSafeInteger(size)) throw new Error('Missing Git blob.');

      const source = batch.toString('utf8', end + 1, end + 1 + size);
      offset = end + size + 2;

      return { file, date, source };
    });
  } catch {
    console.warn('Article history unavailable. Using only explicit publication and update dates.');

    return [];
  }
}

function text(node: DefaultTreeAdapterMap['node']): string {
  if ('value' in node) return node.value;
  if (!('childNodes' in node) || node.nodeName === 'style' || node.nodeName === 'script') return '';

  const link = 'attrs' in node && node.attrs.find(({ name }) => name === 'href');

  return (link ? link.value : '') + node.childNodes.map(text).join(' ');
}

const markdown = unified().use(remarkParse).use(remarkMath);

function words(node: Root | RootContent): string {
  if ('value' in node) return node.value;

  const target = 'url' in node ? node.url : '';
  const children = 'children' in node ? node.children.map(words).join('') : '';

  return target + children + (node.type === 'paragraph' || node.type === 'heading' ? ' ' : '');
}

function normalize(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function history(cwd: string) {
  const dates = new Map<string, { published: string; modified: string }>();
  const previous = new Map<string, { fields: string; prose: string }>();

  for (const { file, date, source } of revisions(cwd)) {
    const family = /\/(\d{3})-/.exec(file)?.[1];

    function record(path: string, content = '', prose = '') {
      const key = path + (family ?? file);
      const fields = normalize(content);
      const before = previous.get(key) ?? { fields: '', prose: '' };

      if (before.fields === fields) {
        if (normalize(before.prose) === normalize(prose)) return;

        // Parse only changed bodies to distinguish emphasis edits from changes to math or links.
        if (normalize(words(markdown.parse(before.prose))) === normalize(words(markdown.parse(prose)))) return;
      }

      previous.set(key, { fields, prose });
      dates.set(path, { published: dates.get(path)?.published ?? date, modified: date });
    }

    const page = pages.get(file);

    if (page) {
      const body = source.replace(/^---[\s\S]*?^---/m, '');

      record(page, file.endsWith('.astro') ? text(parseFragment(body)) : body);
      continue;
    }

    if (!family) continue;

    const { frontmatter, content } = parseFrontmatter(source);
    const article = publishedArticle.safeParse(frontmatter).data;

    // Compare the fields each page actually renders. Review search dates,
    // editorial notes and publication metadata do not change the article.
    if (featured.has(family)) record('/', article?.status);

    record('/results/', article && JSON.stringify([article.topic, article.title, article.paperTitle, article.status]));

    if (article) {
      const prose = content.replace(/<!--[\s\S]*?-->/g, '');

      record(`/results/${family}/`, JSON.stringify(article), prose);
    }
  }

  return dates;
}

export function loadPageDates(cwd: string) {
  const dates = history(cwd);

  return function pageDates(path: string, data?: ArticleDates) {
    const inferred = dates.get(path);
    const published = data?.publishedAt?.toISOString() ?? inferred?.published;
    const modified = data?.updatedAt?.toISOString() ?? inferred?.modified;

    // Prefer a supplied date when its inferred counterpart contradicts it.
    if (published && modified && modified < published) {
      if (data?.publishedAt) return { published, modified: undefined };

      return { published: undefined, modified };
    }

    return { published, modified };
  };
}

export const pageDates = loadPageDates(process.cwd());
