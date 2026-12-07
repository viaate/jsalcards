import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { accountFormat } from '../../copy-account';
import { createDataFiles } from '../../data/files';
import { boardOf, parseScoreboard, relativeGap, scoreboardUrl, scoresOf } from '../competitor';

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
    expect(live?.units.school_day?.ours.brier).toBeCloseTo(0.15729, 5);
    expect(live?.units.zip_day?.rows).toBe(6);
    expect(live?.units.district_day).toBeDefined();
    expect(live?.splits.alert?.map(([name]) => name)).toEqual(['alert', 'no_alert']);
    expect(live?.bands.map((band) => band.band)).toEqual([
      'little_or_none',
      'delay_likely',
      'possible_no_school',
      'no_school',
    ]);
    expect(live?.days).toHaveLength(2);
    expect(live?.theirsMost.length).toBeGreaterThan(0);
    expect(live?.worstOurs[0]?.zip).toBe('00002');
    expect(live?.since).toBe('2026-12-03');
    expect(board?.live_winter?.units.school_day?.rows).toBe(5);
    expect(board?.backtest?.units.school_day?.winner).toBe('ours');
    expect(board?.backtest?.gains).toEqual([]);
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
    expect(accountFormat.relative(relativeGap(scores))).toMatch(/^Ours \d+\.\d% higher$/u);
    expect(accountFormat.relative(0.25)).toBe('Ours 25.0% lower');
    expect(accountFormat.relative(0.0001)).toBe('Even');
    expect(accountFormat.score(0.061234)).toBe('0.0612');
    expect(accountFormat.signedScore(-0.0123)).toBe('−0.0123');
    expect(accountFormat.signedScore(0.004)).toBe('+0.0040');
    expect(accountFormat.signedScore(0)).toBe('0.0000');
    expect(accountFormat.scoreRange(-0.02, 0.01)).toBe('−0.0200 to +0.0100');
    expect(accountFormat.share(0.125)).toBe('12.5%');
  });
});
