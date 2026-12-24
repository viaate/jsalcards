// The lines the pass and the score job write about the test version, in words (trial-words.ts): each
// line the pipeline can write reads as a person's words, with no letter, code or raw number of it,
// and a line the pipeline adds without words here fails the guard at the end.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { adminCopy } from '../../copy-account';
import { causeSaid, reasonSaid } from '../trial-words';
import { oldNames } from './names';

const copy = adminCopy.competitor.trial;
const PIPELINE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../pipeline/snowlight',
);

/** Each kind of line, as the pipeline writes it, and what the page says for it. */
const SAID: Readonly<Record<string, string>> = {
  'switch.json says A': 'The switch was off',
  'switch.json none': 'There was no switch file',
  'switch.json of another model': 'The switch file was of another test version',
  'switch.json unreadable (TimeoutException)': 'The switch file did not read',
  'checked through 2026-12-17, over 3 school days':
    'The switch file was checked through Thu, Dec 17, 2026 only, more than 3 school days before',
  'parity: 2 faults in the newest 10 issues (2027-01-07 morning)':
    '2 faults in the newest 10 compared issues, the last on Thu, Jan 7, 2027',
  'parity: 1 fault in the newest 4 issues (2027-01-07 evening)':
    '1 fault in the newest 4 compared issues, the last on Thu, Jan 7, 2027',
  'parity: only 3 compared issues': 'Only 3 compared issues',
  'parity: only 1 compared issues': 'Only 1 compared issue',
  'kill switch off': 'The kill switch kept the test version off',
  'the trial did not load (TrialError: x)': 'The test version did not load',
  'no in-season fit': 'No fit from this winter yet',
  'the blend read was not ready in 4 s':
    'The forecast the test version reads was not ready in time',
  'no blend (the directory changed since the read)':
    'The forecast the test version reads was missing',
  'no state has 3 alert days and an effective count of 20 this winter':
    'No state had enough alert days and districts yet',
  'no state with the evidence passes (KY: advisory_mean 1.19 > 1 and > A 0.35; and 2 more)':
    'No state with enough alert days passed its checks',
  'C fails plausibility on the states that would serve, together (advisory_mean)':
    'Taken together, the states that pass would have too many closings a winter',
  '0 alert days of 3': '0 alert days so far, and it takes 3',
  '1 alert day of 3': '1 alert day so far, and it takes 3',
  'an effective count of 14.2 of 20': '14.2 effective district days so far, and it takes 20',
  'key +1.24 over +1.0': 'Its key of +1.24 is over the bound of +1.00',
  'every district over 6 days off a winter':
    'Every district would be off more than 6 days a winter',
  'advisory_mean 1.19 > 1 and > A 0.35':
    'Too many closings a winter on advisory days: 1.19, where the most allowed is 1 and the site’s usual chance has 0.35',
  'advisory_p99 3.40 > 3 and > A 0.88, advisory_warning_mean 2.41 > 2 and > A 1.00':
    'Too many closings a winter on advisory days in the districts that close most: 3.40, where the most allowed is 3 and the site’s usual chance has 0.88 · Too many closings a winter on advisory and warning days: 2.41, where the most allowed is 2 and the site’s usual chance has 1.00',
  'the C file is over the size budget (projected, gzip)':
    'The file with the test version was too big',
};

describe('the names a person must never read', () => {
  it('finds a letter wherever it stands as a name, and no article', () => {
    const old = [
      'A',
      'A · B',
      'The newest issue served A',
      'switch.json says A',
      'Kept at A: 3',
      'A’s own check failed',
      'A starts at 25%',
      'A is behind',
      'Brier score: A lower',
      'C',
      'served C on 12',
      'W3',
      'Ours',
      'Why not the trial',
      'The chance without the test step',
    ];
    expect(oldNames(old)).toEqual(old);
    expect(
      oldNames([
        'Who won. A lower score is better.',
        'A district picked here that no list showed counts as open.',
        'Snowlight · Competitor · Snowlight test',
        '6 AM ET',
        'Back to the map',
      ]),
    ).toEqual([]);
  });
});

describe('the lines of a pass, in words', () => {
  it('says each kind of line', () => {
    const said = Object.keys(SAID).map((line) => [line, reasonSaid(line)]);
    expect(Object.fromEntries(said)).toEqual(SAID);
  });

  it('keeps the page’s names (src/copy.test.ts holds its house style)', () => {
    expect(oldNames(Object.keys(SAID).map(reasonSaid))).toEqual([]);
  });

  it('never shows a line it does not know as it is', () => {
    for (const line of ['A new line of C', '', 'advisory_mean 1.19 > 1', 'serves'])
      expect(reasonSaid(line)).toBe(copy.reasons.other);
    expect(causeSaid('something else')).toBe(copy.parity.because.other);
  });

  it('says what explains an issue the job did not compare', () => {
    const { because } = copy.parity;
    for (const [cause, words] of [
      ['model', because.version],
      ['the record is of another file', because.otherFile],
      ['the pass made no C of its own for this file', because.notMade],
      ['the record does not read: KeyError', because.unread],
      ["the record's held list is not a list of rows", because.unread],
      ["the record holds columns ['k']", because.unread],
      ["no blend read for the record's cycle", because.forecast],
      ['the bucket gave 2026-12-17T01:00:00Z', because.forecast],
      ['TimeoutException', because.forecast],
    ] as const)
      expect(causeSaid(cause), cause).toBe(words);
  });
});

// --- the guard ------------------------------------------------------------------------------------

/** What stands in a line's f-string for each value it writes, by the expression that writes it. */
function sample(expression: string): string {
  if (expression.startsWith("'s' *")) return '';
  if (/through|'day'/u.test(expression)) return '2026-12-17';
  if (expression.includes("'issue'")) return 'morning';
  if (expression.includes('_key')) return expression.includes('_over(') ? '+1.24' : '+1.0';
  return '3';
}

/** A function's body in a Python source: from its `def` to the next line indented no deeper. */
function bodyOf(source: string, name: string): string {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.trim().startsWith(`def ${name}(`));
  if (start === -1) throw new Error(`no ${name}`);
  const indent = (lines[start] ?? '').search(/\S/u);
  const opened = lines.findIndex((line, i) => i >= start && line.trimEnd().endsWith(':'));
  const end = lines.findIndex(
    (line, i) => i > opened && line.trim() !== '' && line.search(/\S/u) <= indent,
  );
  return lines.slice(opened + 1, end === -1 ? undefined : end).join('\n');
}

/** The lines a stretch of Python writes: its strings of two words and more, each value a sample. */
function linesOf(python: string): string[] {
  const code = python
    .replaceAll(/"""[\s\S]*?"""/gu, '')
    .replaceAll(/#[^"\n]*$/gmu, '')
    // Strings side by side are one string.
    .replaceAll(/"\s*\n\s*f?"/gu, '');
  return [...code.matchAll(/"([^"\n]*)"/gu)]
    .map(([, text = '']) => text.replaceAll(/\{([^{}]*)\}/gu, (_, found: string) => sample(found)))
    .filter((text) => /^\S+ \S/u.test(text));
}

describe('every line the pass can write has words', () => {
  const serve = readFileSync(path.join(PIPELINE, 'predict/trial_serve.py'), 'utf8');
  /** Strings there that are no line of their own: a step's name, and what a line says in brackets. */
  const NO_LINE = new Set([
    'the held set',
    'not ready',
    'the directory changed since the read',
    // A state and its line, and how many states more, inside "no state with the evidence passes".
    '3: 3',
    '; and 3 more',
  ]);

  it('in the plan, the gates and the held set (predict/trial_serve.py)', () => {
    const lines = new Set<string>();
    for (const name of [
      'parity_gate',
      '_evidence',
      'held_of',
      '_none_serve',
      '_could_serve',
      '_fit_says',
      'plan',
      '_first_reason',
      'projected',
    ])
      for (const line of linesOf(bodyOf(serve, name))) lines.add(line);
    for (const name of [
      'NOT_JUDGED',
      'A_FAILS',
      'A_NOT_ADJUSTED',
      'OTHER_DIRECTORY',
      'OTHER_ARRAYS',
      'NO_FIT',
      'HELD_FAILED',
      'NOT_JUDGED_HERE',
    ]) {
      const line = new RegExp(`^${name}: Final = "([^"]+)"$`, 'mu').exec(serve)?.[1];
      if (line === undefined) throw new Error(`no ${name}`);
      lines.add(line);
    }
    // Enough of them are read for the guard to mean something.
    expect(lines.size).toBeGreaterThan(35);
    const unsaid = [...lines].filter(
      (line) => !NO_LINE.has(line) && reasonSaid(line) === copy.reasons.other,
    );
    expect(unsaid).toEqual([]);
    expect([...NO_LINE].filter((line) => !lines.has(line))).toEqual([]);
  });

  it('for each check a state is judged on (STATE_CLAUSES, _clauses_why)', () => {
    const clauses = /^STATE_CLAUSES: Final = \(([^)]*)\)$/mu.exec(serve)?.[1] ?? '';
    const names = [...clauses.matchAll(/"([^"]+)"/gu)].map(([, name = '']) => name);
    expect(names.length).toBeGreaterThan(0);
    // The line as the pass writes it, so a change to its shape is seen here too.
    expect(bodyOf(serve, '_clauses_why')).toContain(
      `f"{clause} {said_c.get(clause, 0.0):.2f} > {bars.of(clause):g} and > A "`,
    );
    for (const name of names)
      expect(reasonSaid(`${name} 1.19 > 1 and > A 0.35`), name).not.toBe(copy.reasons.other);
  });

  it('where the file with it is made (predict/cli.py)', () => {
    const cli = readFileSync(path.join(PIPELINE, 'predict/cli.py'), 'utf8');
    const lines = [
      ...bodyOf(cli, '_ladder').matchAll(/\b(?:why|refused)(?:: str \| None)? = "([^"]+)"/gu),
    ].map(([, line = '']) => line);
    expect(lines).toHaveLength(3);
    expect(lines).toContain('the C file is over the size budget');
    expect(lines.filter((line) => reasonSaid(line) === copy.reasons.other)).toEqual([]);
  });
});
