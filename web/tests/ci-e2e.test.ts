import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CI = readFileSync(path.join(WEB, '../.github/workflows/ci.yml'), 'utf8');

/** The e2e job of ci.yml, to the next job. */
const JOB = /\n {2}e2e:\n[\s\S]*?(?=\n {2}\S)/u.exec(CI)?.[0] ?? '';

interface Suite {
  title: string;
  specs?: { file: string; title: string; tests: { projectName: string }[] }[];
  suites?: Suite[];
}

/**
 * Each test by its project, file and names, its describes' and its own; not by its line, which
 * Playwright gives as the source's or as its compiled copy's.
 */
function testsOf(suite: Suite, within = ''): string[] {
  const names = `${within} › ${suite.title}`;
  return [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((test) => `${test.projectName} ${spec.file}${names} › ${spec.title}`),
    ),
    ...(suite.suites ?? []).flatMap((each) => testsOf(each, names)),
  ];
}

/** The tests Playwright runs for a command's arguments, which bash splits as the runner's does. */
function listed(args: string): string[] {
  const out = execFileSync(
    'bash',
    ['-c', `./node_modules/.bin/playwright test --list --reporter=json ${args}`],
    // CI, as on the runner: a stray test.only is an error, not the whole list.
    { cwd: WEB, env: { ...process.env, CI: '1' }, maxBuffer: 64 << 20 },
  );
  const report = JSON.parse(out.toString('utf8')) as { suites: Suite[] };
  return report.suites.flatMap((suite) => testsOf(suite));
}

describe('the e2e parts of ci.yml', () => {
  const parts = [...JOB.matchAll(/^ {10}- part: (.+)\n {12}args: (.+)$/gmu)].map((found) => ({
    part: found[1] ?? '',
    args: found[2] ?? '',
  }));

  it('name a project, files and a share of them, and nothing that could drop a test', () => {
    expect(parts.length).toBeGreaterThan(1);
    // Every row of the matrix was read above.
    expect(JOB.match(/- part:/gu)).toHaveLength(parts.length);
    for (const { args } of parts) {
      expect(args).toMatch(/^--project=(?:desktop|phone)(?: --shard=\d\/\d)?(?: 'e2e\/[^']+')?$/u);
    }
    expect(JOB).toContain('\n      - run: npm run e2e -- --workers=3 ${{ matrix.args }}\n');
    expect(JOB).toContain('\n      fail-fast: false\n');
  });

  it('hold every test once between them, the longest file in halves', () => {
    const lists = parts.map(({ part, args }) => {
      const tests = listed(args);
      expect(tests.length, part).toBeGreaterThan(0);
      return tests;
    });
    // Playwright gives a shard every group of tests that begins in it, whole, so a longer file
    // after app.spec.ts than before it would put both halves in the first part.
    const [first = 0, second = 0] = lists
      .map((tests) => tests.filter((test) => test.startsWith('desktop app.spec.ts')).length)
      .filter((count) => count > 0);
    expect(Math.min(first, second)).toBeGreaterThan(0.4 * (first + second));
    const ran = lists.flat();
    const whole = listed('');
    expect(whole.length).toBeGreaterThan(1000);
    expect(new Set(whole).size).toBe(whole.length);
    expect(ran.sort()).toEqual(whole.sort());
  }, 180_000);
});
