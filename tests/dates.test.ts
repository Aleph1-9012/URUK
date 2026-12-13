import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPageDates } from '../src/content/dates';
import { result } from '../src/content/schema';

const article = {
  family: '003',
  topic: 'Zeros',
  title: 'How close?',
  paperTitle: 'A zero-free region',
  claim: 'The zeros stay away.',
  status: 'under review',
  checked: '2024-01-01',
  papers: ['preprints/paper.pdf'],
};

test('publication and update overrides accept ISO dates and enforce their order', () => {
  const data = result.parse({ ...article, publishedAt: '2023-12-01', updatedAt: '2024-02-01T02:00:00+02:00' });

  expect(data.publishedAt?.toISOString()).toBe('2023-12-01T00:00:00.000Z');
  expect(data.updatedAt?.toISOString()).toBe('2024-02-01T00:00:00.000Z');
  expect(result.safeParse({ ...data, updatedAt: '2023-11-01' }).success).toBe(false);
  expect(result.safeParse({ ...data, publishedAt: null }).success).toBe(false);
  expect(result.safeParse({ ...data, updatedAt: '2024-02-31' }).success).toBe(false);
});

test('article and index dates follow public content across real Git commits and shallow clones', () => {
  const root = mkdtempSync(join(tmpdir(), 'uruk-dates-'));
  const cwd = join(root, 'project');
  const path = '/results/003/';
  const about = join(cwd, 'src/pages/about.astro');
  const file = join(cwd, 'src/content/results/003-zeros.md');

  function commit(date: string, body?: string, draft = false, checked = article.checked) {
    if (body) {
      writeFileSync(file, `---\n${JSON.stringify({ ...article, draft, checked })}\n---\n${body}\n`);
    }

    execFileSync('git', ['add', '.'], { cwd });
    execFileSync('git', ['-c', 'user.name=Uruk', '-c', 'user.email=test@example.com', 'commit', '--no-gpg-sign', '-qm', 'Edit'], {
      cwd,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    });
  }

  try {
    mkdirSync(join(cwd, 'src/content/results'), { recursive: true });
    mkdirSync(join(cwd, 'src/pages'), { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd });
    writeFileSync(about, '<p>About Uruk</p>');
    commit('2024-01-01T12:00:00Z', 'Draft only.', true);
    commit('2024-01-02T12:00:00Z', 'First publication.');
    commit('2024-01-03T12:00:00Z', 'Updated explanation.');
    writeFileSync(about, '---\nimport Test from "./Test.astro";\n---\n<p class="new">About Uruk</p><style>p { color: black; }</style>');
    commit('2024-01-04T12:00:00Z', 'Updated\n   explanation.\n<!-- uruk:visual-note\nA note.\n-->', false, '2024-01-04');
    commit('2024-01-04T13:00:00Z', '**Updated** explanation.');

    renameSync(file, join(cwd, 'src/content/results/003-new-slug.md'));
    commit('2024-01-05T12:00:00Z');

    const dates = loadPageDates(cwd);
    const overrides = result.parse({ ...article, publishedAt: '2023-11-01', updatedAt: '2023-12-01' });
    const explicit = { published: '2023-11-01T00:00:00.000Z', modified: '2023-12-01T00:00:00.000Z' };

    expect(dates(path)).toEqual({ published: '2024-01-02T12:00:00.000Z', modified: '2024-01-03T12:00:00.000Z' });
    expect(dates('/results/').modified).toBe('2024-01-02T12:00:00.000Z');
    expect(dates('/about/').modified).toBe('2024-01-01T12:00:00.000Z');
    expect(dates(path, overrides)).toEqual(explicit);
    expect(dates(path, { family: '003', publishedAt: new Date('2024-02-01') }).modified).toBeUndefined();

    const shallow = join(root, 'shallow');

    execFileSync('git', ['clone', '-q', '--depth=1', pathToFileURL(cwd).href, shallow]);

    const partial = loadPageDates(shallow);

    expect(partial(path, result.parse(article))).toEqual({ published: undefined, modified: undefined });
    expect(partial('/about/').modified).toBeUndefined();
    expect(partial(path, overrides)).toEqual(explicit);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
