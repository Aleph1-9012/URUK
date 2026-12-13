import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changedResults } from '../scripts/indexnow';
import { indexNowKey } from '../src/lib/indexnow';

test('IndexNow only emits a single safe root filename for a configured key', () => {
  expect(indexNowKey(undefined)).toBeUndefined();
  expect(indexNowKey('')).toBeUndefined();
  expect(indexNowKey('abcd-1234')).toBe('abcd-1234');

  for (const value of ['short', 'x'.repeat(129), 'a1../45678', 'abcdefgh.txt', '12345678\n']) {
    expect(() => indexNowKey(value)).toThrow();
  }
});

test('IndexNow reports publications, corrections and withdrawals since the last release', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'uruk-indexnow-'));
  const directory = join(cwd, 'src/content/results');
  const git = (...args: string[]) => execFileSync('git', args, { cwd });
  const file = (id: string) => join(directory, `${id}-topic.md`);

  function article(id: string, body: string, draft = false) {
    const fields = { family: id, draft, topic: 'A topic', title: 'Question?', status: 'unreviewed' };

    writeFileSync(file(id), `---\n${JSON.stringify(fields)}\n---\n${body}`);
  }

  function commit(message: string) {
    git('add', '.');
    git('-c', 'user.name=Uruk', '-c', 'user.email=uruk@example.org', '-c', 'commit.gpgsign=false', 'commit', '-m', message);
  }

  try {
    mkdirSync(directory, { recursive: true });
    git('init', '-q');
    article('003', 'First version.');
    article('004', 'Unpublished.', true);
    article('005', 'To withdraw.');
    article('006', 'Future article.', true);
    article('007', 'To delete.');
    article('008', 'To rename.');
    commit('Release');
    article('003', 'Correction.');
    article('004', 'Still a draft.', true);
    renameSync(file('008'), join(directory, '008-renamed.md'));
    commit('Edit');

    expect([...changedResults('HEAD~1', cwd)]).toEqual([['https://uruk.page/results/003/', 'published']]);

    article('005', 'Withdrawn.', true);
    article('006', 'Now ready.');
    rmSync(file('007'));
    article('009', 'New result.');
    commit('Publish');

    expect(changedResults('HEAD~2', cwd)).toEqual(new Map([
      ['https://uruk.page/results/', 'published'],
      ['https://uruk.page/results/003/', 'published'],
      ['https://uruk.page/results/005/', 'removed'],
      ['https://uruk.page/results/006/', 'published'],
      ['https://uruk.page/results/007/', 'removed'],
      ['https://uruk.page/results/009/', 'published'],
    ]));
    expect(changedResults('HEAD', cwd).size).toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
