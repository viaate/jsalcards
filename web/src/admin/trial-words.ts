/**
 * The lines the pass and the score job write into the scoreboard about the test version (codes and
 * terse lines with the data's own letters: "switch.json says A", "key +1.24 over +1.0"), put in
 * words for the page. Each line's source is named beside it; a line this file does not know reads
 * as "a reason this page has no words for", never as the raw line.
 */

import { accountFormat, adminCopy, type CheckedOn } from '../copy-account';

const words = adminCopy.competitor.trial.reasons;
const because = adminCopy.competitor.trial.parity.because;

type Line = readonly [RegExp, string | ((found: RegExpExecArray) => string)];

/** One failed check of a state: "advisory_mean 1.19 > 1 and > A 0.35" (_clauses_why). */
const CHECK =
  /^(advisory_mean|advisory_p99|advisory_warning_mean) ([\d.]+) > ([\d.]+) and > A ([\d.]+)$/u;

const at = (found: RegExpExecArray, i: number): string => found[i] ?? '';
const nth = (found: RegExpExecArray, i: number): number => Number(at(found, i));

/** pipeline/snowlight/predict/trial_serve.py, but where a line says otherwise. */
const LINES: readonly Line[] = [
  // What the switch file says (_could_serve, plan).
  [/^switch\.json says A$/u, words.switchOff],
  [/^switch\.json none$/u, words.noSwitch],
  [/^switch\.json of another rule$/u, words.otherRule],
  [/^switch\.json of another model$/u, words.otherVersion],
  [/^switch\.json of another winter$/u, words.otherWinter],
  [/^switch\.json checked through no day$/u, words.neverChecked],
  [/^switch\.json unreadable\b/u, words.switchUnread],
  [
    /^checked through (\d{4}-\d{2}-\d{2}), over (\d+) school days$/u,
    (found) => accountFormat.switchStale(at(found, 1), nth(found, 2)),
  ],
  // The parity gate (parity_gate).
  [
    /^parity: (\d+) faults? in the newest (\d+) issues \((\d{4}-\d{2}-\d{2}) \w+\)$/u,
    (found) => accountFormat.parityFaults(nth(found, 1), nth(found, 2), at(found, 3)),
  ],
  [/^parity: only (\d+) compared issues$/u, (found) => accountFormat.parityFew(nth(found, 1))],
  // The run (_first_reason, _fit_says, plan).
  [/^kill switch off$/u, words.killed],
  [/^publishing is not on$/u, words.notPublishing],
  [/^a trial step failed this run$/u, words.stepFailed],
  [/^the trial did not load\b/u, words.notLoaded],
  [/^fits\.json unreadable$/u, words.fitsUnread],
  [/^no in-season fit$/u, words.noFit],
  [/^the fit has no state days$/u, words.noStateDays],
  [/^the blend read was not ready\b/u, words.late],
  [/^no blend\b/u, words.noForecast],
  [/^the serving model is of another directory content$/u, words.otherDistricts],
  [/^the held set failed$/u, words.checkFailed],
  // Which states pass (held_of, _none_serve), a run's line or a state's.
  [/^no state has \d+ alert days and an effective count of \d+ this winter$/u, words.noState],
  [/^no state with the evidence passes\b/u, words.nonePass],
  [/^C fails plausibility on the states that would serve, together\b/u, words.together],
  [
    /^(\d+) alert days? of (\d+)$/u,
    (found) => accountFormat.alertDays(nth(found, 1), nth(found, 2)),
  ],
  [/^no effective count in the fit$/u, words.noCount],
  [
    /^an effective count of ([\d.]+) of (\d+)$/u,
    (found) => accountFormat.effectiveDays(nth(found, 1), nth(found, 2)),
  ],
  [
    /^key ([+-][\d.]+) over ([+-][\d.]+)$/u,
    (found) => accountFormat.keyOver(nth(found, 1), nth(found, 2)),
  ],
  [/^no district with known exposure$/u, words.noDays],
  [
    /^every district over (\d+) days off a winter$/u,
    (found) => accountFormat.allOver(nth(found, 1)),
  ],
  [/^C's plausibility cannot be judged \(no adjusted means\)$/u, words.notJudged],
  [/^A's own plausibility check fails: C is not judged$/u, words.usualFails],
  [/^A does not serve its adjusted means this pass: C is not judged$/u, words.usualOff],
  [/^the serving model's arrays are not of this directory$/u, words.otherDistricts],
  [/^not judged this pass: every district kept at A$/u, words.notChecked],
  [/^no district that can take C$/u, words.noDistrict],
  // The file (predict/cli.py).
  [/^the C file is over the size budget\b/u, words.tooBig],
  [/^the C file did not build$/u, words.notBuilt],
  [/^the projection failed$/u, words.notBuilt],
];

/** What the score job says explains an issue (pipeline/snowlight/competitor/trial_issue.py parity). */
const CAUSES: readonly Line[] = [
  [/^model$/u, because.version],
  [/^the record is of another file$/u, because.otherFile],
  [/^the pass made no C of its own for this file$/u, because.notMade],
  [/^the record(?:'s)? /u, because.unread],
  // The forecast bucket: no read, another run's, or the error's own name.
  [/^no blend read for the record's cycle$/u, because.forecast],
  [/^the bucket gave /u, because.forecast],
  [/^[A-Z]\w*$/u, because.forecast],
];

function said(line: string, lines: readonly Line[], other: string): string {
  for (const [pattern, text] of lines) {
    const found = pattern.exec(line);
    if (found !== null) return typeof text === 'string' ? text : text(found);
  }
  return other;
}

/** A state's failed checks, each in words, or null where the line is not one. */
function checksSaid(line: string): string | null {
  const parts: string[] = [];
  for (const part of line.split(', ')) {
    const found = CHECK.exec(part);
    if (found === null) return null;
    parts.push(
      accountFormat.tooMany(at(found, 1) as CheckedOn, nth(found, 2), nth(found, 3), nth(found, 4)),
    );
  }
  return parts.join(' · ');
}

/** Why a pass, or one state in it, kept the site's usual chance, in words. */
export function reasonSaid(line: string): string {
  return checksSaid(line) ?? said(line, LINES, words.other);
}

/** What explains an issue the job did not compare, in words. */
export function causeSaid(cause: string): string {
  return said(cause, CAUSES, because.other);
}
