/**
 * The predictions contract, the web half: the golden file the pipeline's
 * serving pass writes from its SYNTHETIC world and storm
 * (pipeline/tests/predict/golden/synthetic_predictions.json, written by
 * pipeline/tests/predict/test_golden.py) reads here as the page reads it:
 * every forecast's parts with forecastDetail, its why adding up to the chance
 * shown, and a school's outlook with schoolOutlook: a public school's by its
 * district, a private school's by its own entry and the file's shared outlooks.
 * The file leaves every default out (a compact file): a missing part reads as
 * its default.
 *
 * A second one (golden/late_alert_predictions.json, the same test) is a SYNTHETIC
 * morning with two winter alerts that start too late to count for their day, each
 * read through to the words the panel shows.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { chanceView } from '../../app/chance';
import type { WhyView } from '../../app/chance';
import type { PredictionsFile } from '../../types/generated';
import { forecastDetail } from '../forecast-detail';
import { parsePredictions, schoolEntry, schoolOutlook } from '../school-day';

const GOLDENS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../pipeline/tests/predict/golden',
);

function golden(name = 'synthetic_predictions.json'): PredictionsFile {
  const parsed = parsePredictions(
    JSON.parse(readFileSync(path.join(GOLDENS, name), 'utf8')) as unknown,
  );
  if (parsed === null) throw new Error('the golden predictions file does not parse');
  return parsed;
}

describe('the golden predictions file', () => {
  it('parses, and every school day has a forecast whose why adds up to its chance', () => {
    const file = golden();
    expect(file.days).toEqual(['2026-01-06', '2026-01-07']);
    let forecasts = 0;
    for (const entry of file.districts) {
      entry.days.forEach((value, at) => {
        expect(value.state).toBe('forecast');
        if (value.state !== 'forecast') return;
        forecasts += 1;
        const detail = forecastDetail(value, {
          day: file.days[at] ?? '',
          districts: file.directory.districts,
          generatedAt: new Date(file.generated_at),
          neighbors: entry.neighbors ?? [],
          timeZone: entry.time_zone,
        });
        expect(detail.why).not.toBeNull();
        const why = detail.why;
        if (why === null) return;
        const total = why.base.points + why.reasons.reduce((sum, item) => sum + item.points, 0);
        expect(total).toBe(Math.round(value.p_no_school * 100));
        expect(value.p_no_school).toBeGreaterThanOrEqual(0.01);
        // No bus times in any data: no chart, no countdown.
        expect(detail.hours).toBeNull();
        expect(detail.busesAt).toBeNull();
        expect(detail.announcesAt).toBeNull();
      });
    }
    expect(forecasts).toBe(file.districts.length * file.days.length);
  });

  it('says the same of every school with how cold it feels at 7 AM and without it', () => {
    // `feels_7am` is for the app's page of a closed school: no word of the site reads it.
    const file = golden();
    const cold = parsePredictions({
      ...file,
      districts: file.districts.map((entry) => ({
        ...entry,
        days: entry.days.map((day) => (day.state === 'forecast' ? { ...day, feels_7am: -8 } : day)),
      })),
    });
    if (cold === null) throw new Error('the file with it does not parse');
    const said = (predictions: PredictionsFile, unit: { district?: number; school?: number }) =>
      schoolOutlook({
        district: unit.district ?? null,
        school: unit.school ?? null,
        directory: predictions.directory,
        shipped: true,
        predictions,
        now: new Date(file.generated_at),
      });
    const units = [
      ...file.districts.map(({ district }) => ({ district })),
      ...(file.schools ?? []).map(({ school }) => ({ school })),
    ];
    expect(units.length).toBeGreaterThan(5);
    for (const unit of units) {
      expect(said(file, unit)?.today).toMatchObject({ state: 'forecast' });
      expect(said(cold, unit)).toEqual(said(file, unit));
    }
  });

  it('reads the storm district with its own record and the run before', () => {
    const file = golden();
    const entry = file.districts[1];
    const value = entry?.days[1];
    expect(value?.state).toBe('forecast');
    if (entry === undefined || value?.state !== 'forecast') return;
    const detail = forecastDetail(value, {
      day: '2026-01-07',
      districts: file.directory.districts,
      generatedAt: new Date(file.generated_at),
      neighbors: entry.neighbors ?? [],
      timeZone: entry.time_zone,
    });
    expect(detail.why?.base).toMatchObject({ kind: 'alert', alert: 'winter_storm_warning' });
    expect(detail.record?.proves).toBe('base');
    expect(detail.record?.days.every((day) => day.day < '2026-01-07')).toBe(true);
    expect(detail.previous?.noSchool).toBe(0.01);
    expect(detail.previous?.at.getTime()).toBeLessThan(new Date(file.generated_at).getTime());
    expect(value.reasons).toEqual([0]);
  });

  it('gives a clear school day 1% with no weather named, and a school its outlook', () => {
    const file = golden();
    const clear = file.districts[0]?.days[1];
    // A compact file keeps a clear day's empty reasons: the reader before it refused a
    // forecast without them.
    expect(clear).toMatchObject({ state: 'forecast', p_no_school: 0.01, reasons: [] });
    const now = new Date(new Date(file.generated_at).getTime() + 5 * 60_000);
    const outlook = schoolOutlook({
      district: 1,
      directory: file.directory,
      shipped: true,
      predictions: file,
      now,
    });
    // 8:20 PM in Chicago on the 6th: today is the 6th, tomorrow the storm day.
    expect(outlook?.today).toMatchObject({ state: 'forecast', day: '2026-01-06' });
    expect(outlook?.tomorrow).toMatchObject({ state: 'forecast', day: '2026-01-07' });
    const tomorrow = outlook?.tomorrow;
    if (tomorrow?.state === 'forecast') expect(tomorrow.noSchool).toBeGreaterThan(0.3);
    const stale = new Date(new Date(file.generated_at).getTime() + 91 * 60_000);
    expect(
      schoolOutlook({
        district: 1,
        directory: file.directory,
        shipped: true,
        predictions: file,
        now: stale,
      }),
    ).toBeNull();
  });

  it('gives each private school its own chance, through the shared outlooks', () => {
    const file = golden();
    const schools = file.schools ?? [];
    expect(schools.map((entry) => entry.school)).toEqual([7, 8, 9]);
    expect((file.outlooks ?? []).length).toBeLessThan(schools.length * file.days.length);
    expect(schoolEntry(file, 8)?.school).toBe(8);
    expect(schoolEntry(file, 10)).toBeNull();
    const now = new Date(new Date(file.generated_at).getTime() + 5 * 60_000);
    const outlook = (school: number) =>
      schoolOutlook({
        district: null,
        school,
        directory: file.directory,
        shipped: true,
        predictions: file,
        now,
      });
    // Its own record, under the warning: an own base.
    const own = outlook(7)?.tomorrow;
    expect(own?.state).toBe('forecast');
    if (own?.state === 'forecast') {
      expect(own.noSchool).toBeGreaterThan(0.3);
      expect(own.detail?.why?.base.kind).toBe('alert');
      expect(own.detail?.record?.proves).toBe('base');
    }
    // A school that said school is on: the floor, the private schools around it as the base,
    // and the line that takes the rest away.
    const said = outlook(8)?.tomorrow;
    expect(said?.state).toBe('forecast');
    if (said?.state === 'forecast') {
      expect([said.noSchool, said.delay]).toEqual([0.01, 0]);
      const why = said.detail?.why;
      expect(why?.base).toMatchObject({ kind: 'pooled', of: 'private_schools' });
      expect(why?.reasons.map((reason) => reason.kind)).toEqual(['said_open']);
      const total =
        (why?.base.points ?? 0) + (why?.reasons ?? []).reduce((sum, r) => sum + r.points, 0);
      expect(total).toBe(1);
    }
    // Utah's, in its own zone; Alaska's is not in the file.
    expect(outlook(9)?.timeZone).toBe('America/Denver');
    expect(outlook(10)).toBeNull();
    // A school with neither a district nor its own entry has none.
    expect(
      schoolOutlook({
        district: null,
        directory: file.directory,
        shipped: true,
        predictions: file,
        now,
      }),
    ).toBeNull();
  });
});

describe('the golden file of a morning with alerts that start too late', () => {
  const file = golden('late_alert_predictions.json');
  const WHY = 'Most schools decide before then, so it does not raise this chance.';

  /** The why a unit's panel shows at `now`, on the school's own clock. */
  function whyAt(
    unit: { readonly district: number } | { readonly school: number },
    now: string,
    posted = false,
  ): WhyView | null {
    const outlook = schoolOutlook({
      district: 'district' in unit ? unit.district : null,
      ...('school' in unit ? { school: unit.school } : {}),
      directory: file.directory,
      shipped: true,
      predictions: file,
      now: new Date(now),
    });
    if (outlook === null) throw new Error('no outlook');
    const view = chanceView({
      outlook,
      decided: { today: posted, tomorrow: false },
      status: [],
      district: 'Riverside',
      state: null,
      closings: null,
      names: null,
      now: new Date(now),
      timeZone: outlook.timeZone,
    });
    return view?.why ?? null;
  }

  it('reads each day that names one, and only those, and every why still adds up', () => {
    const named: string[] = [];
    for (const entry of file.districts) {
      entry.days.forEach((value, at) => {
        if (value.state !== 'forecast') throw new Error('every day here is a school day');
        const day = file.days[at] ?? '';
        const { why } = forecastDetail(value, {
          day,
          districts: file.directory.districts,
          generatedAt: new Date(file.generated_at),
          neighbors: entry.neighbors ?? [],
          timeZone: entry.time_zone,
        });
        expect(why?.base.points).toBe(Math.round(value.p_no_school * 100));
        // The file names one: it reads, whole.
        expect(why?.alertFrom?.at.toISOString().replace('.000Z', 'Z')).toBe(
          value.why.alert_from?.at,
        );
        expect(why?.alertFrom?.alert).toBe(value.why.alert_from?.alert);
        const late = why?.alertFrom;
        if (late !== undefined) named.push(`${String(entry.district)} ${day} ${late.alert}`);
      });
    }
    expect(named).toEqual([
      '1 2026-01-07 advisory',
      '2 2026-01-07 advisory',
      '3 2026-01-07 advisory',
      '4 2026-01-08 winter_storm_warning',
    ]);
  });

  it('says on the panel which alert, when it starts and why it does not count', () => {
    // 7:05 AM in Chicago on the 7th, five minutes after the pass: the advisory's own day.
    const morning = '2026-01-07T13:05:00Z';
    for (const unit of [{ district: 1 }, { district: 3 }, { school: 7 }]) {
      const why = whyAt(unit, morning);
      expect(why?.headline).toBe(`A winter advisory starts at 10\u00a0AM. ${WHY}`);
      expect(why?.rows[0]?.title).toBe('No winter alert before school');
    }
    // 7:35 AM: the 7th is under way, and the 8th says only that an alert is out. So does the panel
    // from the minute the district posts its word for the 7th, which then has no chance to explain.
    for (const next of [
      whyAt({ district: 1 }, '2026-01-07T13:35:00Z'),
      whyAt({ district: 1 }, morning, true),
    ]) {
      expect(next?.headline).toBeNull();
      expect(next?.rows[0]?.title).toBe('No winter alert for this day');
    }
    // In Denver the warning is the 8th's, at noon: from 7:30 AM on the 7th it is named, with its day.
    for (const unit of [{ district: 4 }, { school: 9 }]) {
      expect(whyAt(unit, '2026-01-07T14:29:00Z')?.headline).toBeNull();
      const why = whyAt(unit, '2026-01-07T14:30:00Z');
      expect(why?.headline).toBe(`A winter storm warning starts at noon on Thursday. ${WHY}`);
      expect(why?.rows[0]?.title).toBe('No winter alert before school');
    }
  });
});
