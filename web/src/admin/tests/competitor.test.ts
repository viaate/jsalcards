import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { accountFormat } from '../../copy-account';
import { createDataFiles } from '../../data/files';
import {
  boardOf,
  dayAhead,
  parseScoreboard,
  relativeGap,
  scoreboardUrl,
  scoresOf,
  verdictOf,
  type DayRow,
  type Scores,
} from '../competitor';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** A SYNTHETIC scoreboard: made-up rows, scored by the pipeline's own scorer. */
const FIXTURE: unknown = JSON.parse(
  readFileSync(path.join(HERE, '../../../e2e/fixtures/competitor-scoreboard.json'), 'utf8'),
);

describe('the competitor scoreboard', () => {
  it('reads both boards, every unit, split, band and day', () => {
    const board = parseScoreboard(FIXTURE);
    expect(board).not.toBeNull();
    const live = board?.live;
    expect(live?.units.school_day?.winner).toBe('theirs');
    expect(live?.units.school_day?.ours.brier).toBeCloseTo(0.15244, 5);
    expect(live?.units.zip_day?.rows).toBe(6);
    expect(live?.units.district_day).toBeDefined();
    expect(live?.splits.alert?.map(([name]) => name)).toEqual(['alert', 'no_alert']);
    expect(live?.splits.season?.map(([name]) => name)).toEqual(['2026-27']);
    // Nothing closed in the upper midwest's rows: no side is called better there.
    const midwest = live?.splits.region?.find(([name]) => name === 'upper_midwest');
    expect(midwest?.[1].winner).toBe('none');
    expect(live?.folds).toEqual({});
    expect(live?.bands.map((band) => band.band)).toEqual([
      'little_or_none',
      'delay_likely',
      'possible_no_school',
      'no_school',
    ]);
    expect(live?.days).toHaveLength(2);
    expect(live?.theirsMost.length).toBeGreaterThan(0);
    expect(live?.worstOurs[0]?.zip).toBe('00001');
    expect(live?.since).toBe('2026-12-03');
    expect(board?.live_winter?.units.school_day?.rows).toBe(5);
    expect(board?.backtest?.units.school_day?.winner).toBe('ours');
    expect(board?.backtest?.gains).toEqual([]);
    expect(board?.backtest?.splits.season?.map(([name, row]) => [name, row.winner])).toEqual([
      ['2020-21', 'theirs'],
      ['2023-24', 'ours'],
    ]);
    expect(board?.backtest?.folds['2020-21']).toEqual({
      trainingRows: 507,
      trainingClosings: 316,
      thin: true,
    });
    expect(board?.backtest?.folds['2023-24']?.thin).toBe(false);
  });

  it('refuses what does not read, and a board that scored nothing', () => {
    expect(parseScoreboard(null)).toBeNull();
    expect(parseScoreboard({ schema_version: 2, generated_at: 'x' })).toBeNull();
    expect(parseScoreboard({ schema_version: 1 })).toBeNull();
    const empty = parseScoreboard({ schema_version: 1, generated_at: 'x', live: { rows: 0 } });
    expect(empty?.live).toBeNull();
    expect(boardOf({ units: { school_day: { rows: 0 } } })).toBeNull();
    expect(scoresOf({ rows: 3, ours: { brier: 1 } })).toBeNull();
    const kept = boardOf({
      units: {
        school_day: {
          rows: 1,
          weight: 1,
          winner: 'tie',
          margin: 0,
          ours: { brier: 0.1, log_loss: 0.3, mean: 0.1, reliability: [{ low: 0 }, 'x'] },
          theirs: { brier: 0.1, log_loss: 0.3, mean: 0.1 },
        },
      },
      days: [{ day: '2026-12-03' }],
      bands: [{ band: 'other', weight: 1 }],
      worst: { ours: [{ day: '2026-12-03' }] },
    });
    expect(kept?.units.school_day?.interval).toBeNull();
    expect(kept?.units.school_day?.ours.reliability).toEqual([]);
    expect(kept?.days).toEqual([]);
    expect(kept?.bands).toEqual([]);
    expect(kept?.worstOurs).toEqual([]);
    const folded = boardOf({
      units: {
        school_day: {
          rows: 1,
          weight: 1,
          winner: 'none',
          margin: 0,
          ours: { brier: 0.1, log_loss: 0.3, mean: 0.1 },
          theirs: { brier: 0.1, log_loss: 0.3, mean: 0.1 },
        },
      },
      folds: { '2020-21': { training_rows: 5, training_closings: 1 }, bad: { thin: true }, x: 3 },
    });
    expect(folded?.units.school_day?.winner).toBe('none');
    expect(folded?.folds).toEqual({
      '2020-21': { trainingRows: 5, trainingClosings: 1, thin: false },
    });
  });

  it('sits beside the chances on the live root', () => {
    const files = createDataFiles(
      ['predictions/latest.json'],
      'https://live.example.test/snowlight/v1/',
    );
    expect(scoreboardUrl(files)).toBe(
      'https://live.example.test/snowlight/v1/competitor/scoreboard.json',
    );
    expect(scoreboardUrl(createDataFiles([], 'https://live.example.test/v1/'))).toBeNull();
  });

  it('words the gap', () => {
    const scores = parseScoreboard(FIXTURE)?.live?.units.school_day;
    expect(scores).toBeDefined();
    if (scores === undefined) return;
    expect(relativeGap(scores)).toBeLessThan(0);
    expect(accountFormat.relative(relativeGap(scores))).toMatch(/^Snowlight \d+\.\d% higher$/u);
    expect(accountFormat.relative(0.25)).toBe('Snowlight 25.0% lower');
    expect(accountFormat.relative(0.0001)).toBe('Even');
    expect(accountFormat.score(0.061234)).toBe('0.0612');
    expect(accountFormat.signedScore(-0.0123)).toBe('−0.0123');
    expect(accountFormat.signedScore(0.004)).toBe('+0.0040');
    expect(accountFormat.signedScore(0)).toBe('0.0000');
    expect(accountFormat.scoreRange(-0.02, 0.01)).toBe('−0.0200 to +0.0100');
    expect(accountFormat.share(0.125)).toBe('12.5%');
    // Past winters span years: a scored day carries its year.
    expect(accountFormat.scoredDay('2024-01-16')).toBe('Tue, Jan 16, 2024');
  });

  it('names a side ahead only when the 95% range of the gap leaves out 0', () => {
    const live = parseScoreboard(FIXTURE)?.live?.units.school_day;
    expect(live).toBeDefined();
    if (live === undefined) return;
    const clear: Scores = { ...live, winner: 'ours', margin: -0.03, interval: [-0.07, -0.01] };
    expect(verdictOf(clear)).toBe('ours');
    expect(verdictOf({ ...clear, winner: 'theirs', interval: [0.01, 0.07] })).toBe('theirs');
    expect(verdictOf({ ...clear, interval: [-0.07, 0.01] })).toBe('unclear');
    expect(verdictOf({ ...clear, interval: [-0.07, 0] })).toBe('unclear');
    expect(verdictOf({ ...clear, interval: null })).toBe('ours');
    expect(verdictOf({ ...clear, winner: 'tie', interval: [-0.07, 0.01] })).toBe('tie');
    expect(verdictOf({ ...clear, winner: 'none', interval: [-0.07, 0.01] })).toBe('none');
  });

  it('marks a day’s lower score only when something closed and the gap is past a tie', () => {
    const day: DayRow = {
      day: '2026-12-03',
      issue: 'morning',
      weight: 10,
      closed: 2,
      ours: 0.05,
      theirs: 0.09,
      oursMean: 0.1,
      theirsMean: 0.2,
    };
    expect(dayAhead(day)).toBe('ours');
    expect(dayAhead({ ...day, ours: 0.2 })).toBe('theirs');
    // Nothing closed: our 1% floor against the competitor's 0 is no call either way.
    expect(dayAhead({ ...day, closed: 0, ours: 0.0001, theirs: 0 })).toBeNull();
    expect(dayAhead({ ...day, ours: 0.09005 })).toBeNull();
  });
});
