import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CI = readFileSync(path.join(WEB, '../.github/workflows/ci.yml'), 'utf8');
const { scripts } = JSON.parse(readFileSync(path.join(WEB, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
};

/** The commands of a job of ci.yml, in order. */
function commandsOf(job: string): string[] {
  const text = new RegExp(`\\n {2}${job}:\\n[\\s\\S]*?(?=\\n {2}\\S)`, 'u').exec(CI)?.[0] ?? '';
  return [...text.matchAll(/^ {6}- run: (.+)$/gmu)].map((found) => found[1] ?? '');
}

/** What a command comes to, each "npm run" in it opened up. */
function opened(command: string): string[] {
  return command.split(' && ').flatMap((each) => {
    const name = /^npm run (\S+)$/u.exec(each)?.[1];
    return name === undefined ? [each] : opened(scripts[name] ?? `no script ${name}`);
  });
}
const vitests = (commands: string[]): string[] =>
  commands.flatMap(opened).filter((command) => command.includes('vitest'));

/** The test files Vitest runs for a "vitest run …", which the shell splits as npm's does. */
function listed(command: string): string[] {
  const args = command.replace(/^vitest run/u, '');
  const out = execFileSync(
    'sh',
    ['-c', `./node_modules/.bin/vitest list --filesOnly --json ${args}`],
    { cwd: WEB, maxBuffer: 64 << 20 },
  );
  return (JSON.parse(out.toString('utf8')) as { file: string }[]).map(({ file }) =>
    path.relative(WEB, file),
  );
}

/**
 * Every test file on disk, web/ itself included. bench/ has its own commands and is no part of the
 * site's tests; e2e/'s .spec files are the browser tests, which ci-e2e.test.ts holds.
 */
const onDisk = readdirSync(WEB, { withFileTypes: true })
  .filter(({ name }) => !['node_modules', 'bench', 'dist'].includes(name))
  .flatMap((entry) =>
    entry.isDirectory()
      ? readdirSync(path.join(WEB, entry.name), { recursive: true, encoding: 'utf8' }).map((file) =>
          path.join(entry.name, file),
        )
      : [entry.name],
  )
  .filter((file) => /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file))
  .filter((file) => !/^e2e\/.*\.spec\./u.test(file))
  .sort();

describe('the web jobs of ci.yml', () => {
  const jobs = ['web-checks', 'web-tests'].map((job) => ({ job, runs: vitests(commandsOf(job)) }));

  it('name whole files, and nothing that could drop a test', () => {
    for (const { job, runs } of jobs) {
      expect(runs.length, job).toBeGreaterThan(0);
      for (const run of runs) {
        // No test's name (-t), no "only what changed", no "pass with no tests".
        expect(run, job).toMatch(
          /^vitest run(?: --root src --no-cache --exclude '\*\*\/tests\/\*\*' copy\.test\.ts)?(?: --shard=\d\/\d)?$/u,
        );
      }
    }
  });

  it('hold every test file once between them, as npm run test does by itself', () => {
    const files = (runs: string[]) => runs.flatMap(listed).sort();
    expect(onDisk.length).toBeGreaterThan(200);
    // A file in both is there twice; a test file where no command looks for one is only on disk.
    expect(files(jobs.flatMap(({ runs }) => runs))).toEqual(onDisk);
    expect(files(vitests(['npm run test']))).toEqual(onDisk);
  }, 60_000);
});
