/**
 * The district a search pick or a link opens (ui/DistrictPanel.svelte): its
 * name, its state and how many schools it has; its schools' statuses for the
 * day; its chance of no school as a school of it shows it; and every school
 * of it, each a row that opens its own panel.
 *
 * Everything is worked out from the data this build ships and nothing else,
 * the way the school panel works it out (app/school.ts), so the two never
 * disagree:
 *
 * - the district and its schools come from the directory (data/directory.ts);
 *   each school's record, once read, adds what it is ("Public school · K–5");
 * - each school's status lines are its own panel's (school.ts schoolLines),
 *   on its own clock. Where every school says the same, the panel says it once;
 *   where they differ, each school's row says its own, and the counts over the
 *   list say how many hold each status;
 * - the chance is the district's own (its outlook in the predictions file), as
 *   chance.ts makes it for a school of the district, with the district's steps
 *   from the standing file (its past winters among them). A day counts as
 *   decided, and gives no chance, only where every school of the district has
 *   decided it; with no predictions file, a past day on the map or no forecast
 *   for a day not yet decided or under way, there is no chance. Where the file
 *   is fresh but holds no school day ahead yet (chance.ts waitsForNextDay) and
 *   no school of it has a status posted, one line in its place says when the
 *   next chance shows, in the school panel's words; otherwise nothing is said
 *   of one;
 * - each school's glyph is its light, as the map lights it (closings.ts
 *   litStatus), on its own map day.
 *
 * Every word comes from the copy modules (src/copy.ts, src/copy-format.ts,
 * src/copy-area.ts, src/copy-chance.ts); the panel says what the district is
 * in its page's own words (src/copy-pages.ts). How easily the district closes next to those nearby
 * comes with the panel's own late part (ui/HabitCard.svelte); this only says what to ask with.
 */

import { STATUS_KEYS, copy } from '../copy';
import type { StatusKey } from '../copy';
import { areaFormat } from '../copy-area';
import { format } from '../copy-format';
import { litStatus } from '../data/closings';
import type { DetailsSource, SchoolRecord } from '../data/details';
import type { Directory } from '../data/directory';
import type { DataFiles } from '../data/files';
import type { HabitAsk, HabitPlace } from '../data/habit';
import {
  LIVE_POLL_MS,
  LIVE_SIDE_POLL_MS,
  closingsReader,
  dueEvery,
  newerClosings,
  newerPredictions,
  pollWhileVisible,
  toldZones,
  turnTimer,
} from '../data/live';
import { nextTurnOf, schoolZone, unreadZoneOf, zoneOf } from '../data/map-day';
import type { ToldZones } from '../data/map-day';
import type { OpenedDistrict, PredictionsPart } from '../data/open';
import type { ReplayOn } from '../data/replay';
import {
  NO_STATUS,
  postedAny,
  quietDay,
  sameStamp,
  schoolOutlook,
  schoolStatus,
} from '../data/school-day';
import type { Outlook } from '../data/school-day';
import { awaitStanding, heldStanding, readStanding } from '../data/standing';
import { STATES } from '../search/states';
import { parseInstant } from '../state/instant';
import { stateOfId } from '../text/school-names';
import { districtPath } from '../pages/slug';
import { PUBLISHED_PATHS } from '../types/generated';
import type {
  ClosingsFile,
  DirectoryStamp,
  DistrictId,
  LocalDate,
  SchoolId,
  Status,
} from '../types/generated';
import { tallyDay } from './area';
import type { AreaCountView } from './area';
import { chanceView, latestZone, nextTurn, waitLine, waitsForNextDay } from './chance';
import type { ChanceView, Names } from './chance';
import {
  closedNow,
  districtShown,
  earlier,
  habitFits,
  habitsRoot,
  kindOf,
  missingLive,
  namesOf,
  ownDistrict,
  partInUse,
  partStands,
  pastSteps,
  readLiveFiles,
  readPast,
  schoolLines,
  shownName,
  soon,
  stormDay,
  unheard,
  viewerTimeZone,
} from './school';
import type { LiveFiles, LiveRead, LiveSides, StatusLineView } from './school';
import type { StepsSource } from './steps';
import { readAgain, tries } from './tries';
import type { Tries } from './tries';

const DOT = ' · ';

/** A school of the district, as its row shows it. */
export interface DistrictSchoolView {
  readonly id: SchoolId;
  /** Its name as the map shows it. */
  readonly name: string;
  /** "Public school · K–5", once its record is read; null before, or where it cannot be. */
  readonly kind: string | null;
  /** Its status as the map lights it, where the live file states one; null otherwise. */
  readonly tone: StatusKey | null;
  /**
   * Its own status lines, each as one line ("Closed today · Winter storm · Posted 5:10 AM"),
   * where the district's schools differ; only its own rest of a note ("Posted 5:10 AM") where
   * they differ in that alone; empty where they all say the same, or nothing.
   */
  readonly lines: readonly string[];
  /** Where it is, for the map to go there. */
  readonly lon: number;
  readonly lat: number;
}

export interface DistrictView {
  readonly id: DistrictId;
  /** As the school panel names it whole: "Shawnee Mission Public Schools"; '' while it is read. */
  readonly name: string;
  /** Its state's USPS code ("KS"), or null where its id names none. */
  readonly state: string | null;
  /** Its state's name ("Kansas"), or null. */
  readonly stateName: string | null;
  /** How many schools the directory gives it. */
  readonly count: number;
  /** "41 schools", how many the directory gives it, said beside its state; '' while it is read. */
  readonly size: string;
  /** The status lines every school of the district shares; empty where they differ or say nothing. */
  readonly status: readonly StatusLineView[];
  /** "Updated 5:30 AM": when the live file the statuses come from was made; null without one shown. */
  readonly updated: string | null;
  /** The chance section, as a school of the district shows it; null where it shows none. */
  readonly chance: ChanceView | null;
  /**
   * In the chance's place, as the school panel says it (school.ts SchoolView.waitLine): when
   * the next chance shows, where the file holds no school day ahead yet and no school of the
   * district has a status posted; null otherwise.
   */
  readonly waitLine: string | null;
  /** The day the counts are for: "Today", or a past day on the map. */
  readonly tallyLabel: string;
  /** How many of its schools hold each status, as the map lights them. */
  readonly counts: readonly AreaCountView[];
  /** "41 schools", over the list. */
  readonly heading: string;
  /** Every school of the district, by name. */
  readonly schools: readonly DistrictSchoolView[];
  /** True until the directory is read. */
  readonly loading: boolean;
  /**
   * The district's own page ("/districts/ks/…/", src/pages/slug.ts); absent until the directory is
   * read (its first school's record, where its id names no state), and where it has none (no school
   * of its own).
   */
  readonly page?: string;
  /**
   * What the district's habit is asked for with (data/habit.ts), as a school's panel asks: absent on
   * a past day, while the predictions file names no habit files, and on a day the block has no place
   * on (school.ts habitFits).
   */
  readonly habit?: HabitAsk;
  /** The day nothing is posted for, where no school of it has a status line (school.ts `quiet`). */
  readonly quiet?: LocalDate;
}

export interface DistrictInput {
  readonly id: DistrictId;
  /** The directory, once read; null before, or where this build ships none. */
  readonly directory: Directory | null;
  /** Whether reading the directory is done. */
  readonly settled: boolean;
  /**
   * The directory's district names, for what the districts next door said; null until the whole
   * directory is read. Absent: `directory`'s own.
   */
  readonly names?: Names | null;
  /** Its schools' records by id, as read so far (null for one that cannot be); absent before. */
  readonly records?: ReadonlyMap<string, SchoolRecord | null>;
  readonly live: LiveFiles;
  /** Whether this build ships a predictions file. */
  readonly shipped: boolean;
  /**
   * The zones the map lights the schools by (live.ts toldZones): undefined while none can be
   * had. Absent: each school by the day that is today everywhere.
   */
  readonly told?: ToldZones;
  /** The standing file the predictions file names, once read, with the district's steps. */
  readonly steps?: StepsSource | null;
  /** The folder of the habit files, where the predictions file names them (school.ts habitsRoot). */
  readonly habits?: string | null;
  readonly now: Date;
  /** The viewer's time zone, for posted times and the chance's clock. */
  readonly timeZone: string;
  /** A past day on the map: each school's status is that day's, and no chance is given. */
  readonly replay?: ReplayOn | null;
}

function statusKey(status: Status): StatusKey {
  return STATUS_KEYS[status] ?? 'closed';
}

function stampOf(directory: Directory): DirectoryStamp {
  return {
    generated_on: directory.meta.generated_on,
    schools: directory.count,
    districts: directory.meta.districts.ids.length,
  };
}

/** The district's schools, by their positions in the directory. */
function membersOf(directory: Directory, district: number): number[] {
  const members: number[] = [];
  for (let i = 0; i < directory.count; i++) {
    if (directory.district[i] === district) members.push(i);
  }
  return members;
}

/** A school's status line as a row says it: "Delayed start today · 2-hour delay · Posted 5:10 AM". */
function oneLine(line: StatusLineView): string {
  return [line.headline, line.detail, line.note]
    .filter((part): part is string => part !== null)
    .join(DOT);
}

/** What makes two schools' status lines the same lines, whenever each was posted. */
function linesKey(lines: readonly StatusLineView[]): string {
  return JSON.stringify(
    lines.map((line) => [line.tone, line.headline, line.detail, line.said, line.later === true]),
  );
}

/** A status line's note in its parts ("Winter storm", "Posted 5:10 AM"). */
function noteParts(line: StatusLineView | undefined): string[] {
  const note = line?.note ?? null;
  return note === null ? [] : note.split(DOT);
}

/**
 * Lines every school says alike but for their notes: the note parts all of them lead with
 * ("Winter storm"), said once, and each school's own rest ("Posted 5:10 AM"), said in its row.
 */
function splitNotes(lines: readonly (readonly StatusLineView[])[]): {
  shared: StatusLineView[];
  own: string[][];
} {
  const first = lines[0] ?? [];
  const own: string[][] = lines.map(() => []);
  const shared = first.map((line, n) => {
    const parts = lines.map((each) => noteParts(each[n]));
    let common = 0;
    while (
      common < (parts[0]?.length ?? 0) &&
      parts.every((each) => each[common] === parts[0]?.[common])
    ) {
      common += 1;
    }
    parts.forEach((each, k) => {
      const rest = each.slice(common).join(DOT);
      if (rest !== '') own[k]?.push(rest);
    });
    return { ...line, note: common === 0 ? null : (parts[0] ?? []).slice(0, common).join(DOT) };
  });
  return { shared, own };
}

/** The district's outlook in the predictions file, as each of its schools reads it. */
function outlookOf(
  district: number,
  directory: Directory,
  input: Pick<DistrictInput, 'live' | 'shipped' | 'now'>,
): Outlook {
  return schoolOutlook({
    district,
    school: null,
    directory: stampOf(directory),
    shipped: input.shipped,
    predictions: input.live.predictions,
    now: input.now,
  });
}

/** Each school of the district: where it is, and the clocks its lines and its light are told by. */
interface Member {
  readonly index: number;
  readonly id: SchoolId;
  readonly state: string;
  readonly lon: number;
  readonly lat: number;
  /** The clock its status lines are read by, as its own panel's (school.ts watchSchool). */
  readonly zone: string | null;
  /** The clock its light is told by, as the map's (map-day.ts schoolZone). */
  readonly light: string | null;
}

function membersWithClocks(
  directory: Directory,
  district: number,
  told: ToldZones,
  fallbackState: string,
): Member[] {
  return membersOf(directory, district).map((index) => {
    const id = directory.meta.ids[index] ?? '';
    const state = stateOfId(id) ?? fallbackState;
    const lon = directory.lngLat[index * 2] ?? 0;
    const lat = directory.lngLat[index * 2 + 1] ?? 0;
    const zone =
      told === undefined
        ? unreadZoneOf(state)
        : told === null
          ? null
          : zoneOf(told, index, district);
    return { index, id, state, lon, lat, zone, light: schoolZone(told, index, district, lon, lat) };
  });
}

/** The panel's view, or null when the directory has no such district (or there is none). */
export function districtView(input: DistrictInput): DistrictView | null {
  const { id, directory, settled, live, now, timeZone } = input;
  const replay = input.replay ?? null;
  const state = stateOfId(id);
  const reading: DistrictView = {
    id,
    name: '',
    state,
    stateName: null,
    count: 0,
    size: '',
    status: [],
    updated: null,
    chance: null,
    waitLine: null,
    tallyLabel: replay === null ? copy.days.today : format.replayDay(replay.day),
    counts: [],
    heading: '',
    schools: [],
    loading: true,
  };
  if (directory === null) return settled ? null : reading;
  const district = directory.districtIndex(id);
  if (district < 0) return null;
  const raw = directory.meta.districts.names[district] ?? '';
  const name = districtShown(id, raw);
  const stateName = STATES.find(([code]) => code === state)?.[1] ?? null;
  const told = 'told' in input ? input.told : null;
  const members = membersWithClocks(directory, district, told, state ?? '');
  // A district whose id names no state (the Bureau of Indian Education's) has its page under its
  // first school's, as the build files it (src/pages/build.ts).
  const folder = state ?? input.records?.get(members[0]?.id ?? '')?.state ?? null;
  const stamp = stampOf(directory);
  const names = input.names === undefined ? namesOf(directory) : input.names;
  const outlook = outlookOf(district, directory, input);

  const rows = members.map((member) => {
    const status =
      replay === null
        ? schoolStatus({
            school: member.index,
            directory: stamp,
            closings: live.closings,
            covered: live.covered,
            now,
            timeZone: member.zone,
          })
        : NO_STATUS;
    const lines = schoolLines({
      id: member.id,
      status,
      outlook,
      zone: member.zone,
      closings: live.closings,
      names,
      now,
      timeZone,
      replay,
      district,
      state: member.state,
    });
    let tone: StatusKey | null;
    if (replay === null) {
      const lit = litStatus(live.closings, stamp, member.index, member.light, now);
      tone = lit === null ? null : statusKey(lit);
    } else {
      const found = replay.lookup(member.id);
      tone = found === null ? null : statusKey(found.status);
    }
    const record = input.records?.get(member.id) ?? null;
    const kind =
      record !== null && record.index === member.index && sameStamp(record.directory, stamp)
        ? kindOf(record)
        : null;
    return { member, status, lines, tone, kind, posted: postedAny(status) };
  });

  // The same lines at every school: said once, with each school's posted time in its row where
  // those differ. Lines that differ: each school's row says its own.
  const first = rows[0] === undefined ? '' : linesKey(rows[0].lines.status);
  const alike = rows.every((row) => linesKey(row.lines.status) === first);
  const split = alike ? splitNotes(rows.map((row) => row.lines.status)) : null;
  const shared = split?.shared ?? [];
  const anyLines = rows.some((row) => row.lines.status.length > 0);
  const generated = live.closings === null ? null : parseInstant(live.closings.generated_at);
  let updated: string | null = null;
  if (replay === null && anyLines && generated !== null) {
    try {
      updated = format.updatedAt(generated, timeZone, now);
    } catch {
      updated = null;
    }
  }

  // A day is decided for the district only where every one of its schools has decided it.
  const decided = {
    today: rows.length > 0 && rows.every((row) => row.lines.decided.today),
    tomorrow: rows.length > 0 && rows.every((row) => row.lines.decided.tomorrow),
  };
  const statuses = rows.map((row) => row.status);
  const place = habitPlace(input, id);
  const fits =
    place === null || rows.length === 0
      ? false
      : habitFits({
          statuses,
          outlook,
          closings: live.closings,
          names,
          own: district,
          zone: latestZone(state ?? ''),
          now,
        });
  const chance =
    replay !== null || rows.length === 0
      ? null
      : chanceView({
          outlook,
          decided,
          status: [],
          ...ownDistrict(id, raw),
          closings: live.closings,
          names,
          now,
          timeZone,
          steps: pastSteps(input.steps ?? null, place, fits),
        });
  // No chance only because the file holds no school day ahead yet, and no school of it posted.
  const waits =
    replay === null &&
    rows.length > 0 &&
    chance === null &&
    !rows.some((row) => row.posted) &&
    waitsForNextDay(outlook, decided, now);

  const schools: DistrictSchoolView[] = rows
    .map(({ member, lines, tone, kind }, n) => ({
      id: member.id,
      name: shownName(member.id, directory.meta.names[member.index] ?? ''),
      kind,
      tone,
      lines: split === null ? lines.status.map(oneLine) : (split.own[n] ?? []),
      lon: member.lon,
      lat: member.lat,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || (a.id < b.id ? -1 : 1));
  const counts: AreaCountView[] = [];
  for (const status of STATUS_KEYS) {
    const n = rows.filter((row) => row.tone === status).length;
    if (n > 0) counts.push({ status, text: areaFormat.statusCount(status, n) });
  }
  const habit: HabitAsk | null =
    place !== null && fits === true ? { ...place, closedToday: closedNow(statuses) } : null;
  const quiet =
    replay === null && !anyLines && rows[0] !== undefined
      ? quietDay(live.closings, now, rows[0].member.zone)
      : null;
  const count = members.length;
  return {
    id,
    name,
    state,
    stateName,
    count,
    size: format.schools(count),
    status: shared,
    updated,
    chance,
    waitLine: waits ? waitLine(outlook, now) : null,
    tallyLabel:
      replay === null
        ? tallyDay(
            members.map((member) => member.light),
            now,
            timeZone,
          )
        : reading.tallyLabel,
    counts,
    heading: areaFormat.schoolCount(count),
    schools,
    loading: false,
    ...(folder === null || members.length === 0 ? {} : { page: districtPath(folder, name, id) }),
    ...(habit === null ? {} : { habit }),
    ...(quiet === null ? {} : { quiet }),
  };
}

/** Whose row its habit is, or null where the page says nothing of it: no file, or a past day. */
function habitPlace(
  { habits, replay }: Pick<DistrictInput, 'habits' | 'replay'>,
  id: DistrictId,
): HabitPlace | null {
  if (habits === undefined || habits === null || (replay ?? null) !== null) return null;
  return { root: habits, id, whose: 'district', charter: false };
}

/**
 * The next instant the district's view can change by the clock alone: a day of its chance under
 * way (chance.ts nextTurn), or the map's turn (3:30 PM, midnight) of any of its schools' lights
 * and of the visitor's own clock, which the counts' heading names its day against.
 */
export function districtTurn(input: DistrictInput): Date | null {
  const { id, directory, now, timeZone } = input;
  if (directory === null || (input.replay ?? null) !== null) return null;
  const district = directory.districtIndex(id);
  if (district < 0) return null;
  const state = stateOfId(id) ?? '';
  const told = 'told' in input ? input.told : null;
  const members = membersWithClocks(directory, district, told, state);
  const lights = nextTurnOf(now, [...new Set(members.map((member) => member.light)), timeZone]);
  return earlier(nextTurn(outlookOf(district, directory, input), latestZone(state), now), lights);
}

/** A linked district's own small files, on their way (data/open.ts). */
export interface EarlyDistrict {
  readonly district: Promise<OpenedDistrict | null>;
  readonly part: Promise<PredictionsPart | null>;
}

export interface WatchDistrictOptions {
  readonly files: DataFiles;
  /**
   * The directory a stamp names (the one the page reads, for none), or null when the server
   * answers with none. Fails when a file it needs got no answer: the panel asks again then.
   */
  readonly directory: (stamp?: DirectoryStamp) => Promise<Directory | null>;
  /** The school records' reader, for what each school of the list is; none leaves it out. */
  readonly details?: DetailsSource | null;
  /**
   * For the district a link opened the page on: what its own small files say of it (data/open.ts),
   * read ahead of the whole ones so its panel answers first (app/opener.ts). One that did not come
   * (null) is read from the whole files, as for any other district.
   */
  readonly early?: EarlyDistrict | null;
  /** What the answer does not need waits for this (app/opening.ts near). By default nothing does. */
  readonly later?: Promise<void>;
  /** Hears, once, that the view given last says all the first read of the day brought. */
  readonly onAnswer?: () => void;
  readonly id: DistrictId;
  /** Called with each new view; null when there is no such district. */
  readonly onView: (view: DistrictView | null) => void;
  readonly now?: () => Date;
  readonly timeZone?: () => string;
  /** How often to read the live files again. Default LIVE_POLL_MS. */
  readonly pollMs?: number;
  /** A past day on the map: the panel shows that day's statuses, and reads no live file. */
  readonly replay?: ReplayOn | null;
}

/** Reads a district and its day, and keeps its view current. Returns the function that stops it. */
export function watchDistrict(options: WatchDistrictOptions): () => void {
  const { files, id, onView } = options;
  const now = options.now ?? (() => new Date());
  const timeZone = options.timeZone ?? viewerTimeZone;
  const replay = options.replay ?? null;
  let stopped = false;
  let directory: Directory | null = null;
  /** Whether `directory` holds this district alone (data/open.ts): the whole one is on its way. */
  let alone = false;
  /** The directory, once read: the panel's (`directory`) from when it settles. */
  let read: Directory | null = null;
  /** A linked district's own small file, once in: shown where the closings point into its directory. */
  let ownFile: Awaited<EarlyDistrict['district']> = null;
  let settled = false;
  const later = options.later ?? Promise.resolve();
  /** The district's part of the chances, until the whole file is read (school.ts partInUse). */
  let part: PredictionsPart | null = null;
  const records = new Map<string, SchoolRecord | null>();
  // The page's one reader of the closings file: the panel's first read gets at least the file
  // the map holds, and never one older than it. A past day takes none.
  const reader = replay === null ? closingsReader(files) : null;
  const live: LiveFiles = { closings: null, covered: null, predictions: null };
  const turn = turnTimer(
    () => {
      show();
    },
    () => now().getTime(),
  );

  /** The district's steps in the standing file its predictions file names, once read. */
  const stepsOf = (found: Directory): StepsSource | null => {
    const predictions = part ?? live.predictions;
    const stamp = predictions?.standing ?? null;
    if (predictions === null || stamp === null) return null;
    const file = heldStanding(files, stamp);
    if (file === null || !sameStamp(file.directory, predictions.directory)) return null;
    const index = found.districtIndex(id);
    if (index < 0) return null;
    return {
      file,
      unit: { kind: 'district', index },
      forecastCheck: predictions.forecast_check ?? [],
    };
  };

  const inputOf = (found: Directory | null, at: Date): DistrictInput => {
    if (part !== null && !partInUse(part, live.predictions)) part = null;
    const predictions = part ?? live.predictions;
    return {
      id,
      directory: found,
      settled,
      records,
      ...(found !== null && found === ownFile?.directory ? { names: null } : {}),
      live: { ...live, predictions: unheard(live, reader) ? null : predictions },
      shipped: files.has(PUBLISHED_PATHS.predictions),
      told: found === null ? null : toldZones(files, stampOf(found), predictions),
      steps: found === null ? null : stepsOf(found),
      habits: habitsRoot(files, predictions),
      now: at,
      timeZone: timeZone(),
      replay,
    };
  };

  const show = (): void => {
    if (stopped) return;
    const at = now();
    const input = inputOf(directory, at);
    const steps = input.steps ?? null;
    const predictions = part ?? live.predictions;
    onView(districtView(input));
    if (replay !== null || directory === null) return;
    // A storm day's why: the standing file its predictions file names, read once.
    const named = predictions?.standing ?? null;
    const district = directory.districtIndex(id);
    const storm = district >= 0 && stormDay(outlookOf(district, directory, input));
    if (steps === null && named !== null && storm && awaitStanding(files, named)) {
      void readStanding(files, named).then((found) => {
        if (found !== null && !stopped) show();
      });
    }
    // The counts its own row can show, where a day of it has one.
    if (storm) {
      readPast(steps, habitPlace(input, id), () => {
        if (!stopped) show();
      });
    }
    turn.set(districtTurn(input), at);
  };

  const pollMs = options.pollMs ?? LIVE_POLL_MS;
  // Covered and predictions are read as often as the school panel reads them.
  const sidesDue = dueEvery(LIVE_SIDE_POLL_MS);
  let readOnce = false;
  let heardAnswer = false;
  /** Says once that the panel shows all its first read of the day brought. */
  const answer = (): void => {
    if (heardAnswer || stopped) return;
    heardAnswer = true;
    options.onAnswer?.();
  };
  /**
   * Shows what is read: the directory, and its schools' records after it. `own`: it is the
   * district's own small file's, whose records came with it.
   */
  const settle = (found: Directory | null, own: boolean): void => {
    const fresh = found !== null && directory !== found;
    directory = found;
    alone = own;
    settled = true;
    show();
    if (fresh && !own) {
      void readRecords(found).then(() => {
        if (!stopped) show();
      });
    }
  };
  /** The own small file's directory, its records kept, where the closings point into it. */
  const ownDirectory = (): Directory | null => {
    if (ownFile === null || live.closings === null) return null;
    if (!sameStamp(live.closings.directory, stampOf(ownFile.directory))) return null;
    for (const [school, record] of ownFile.records) records.set(school, record);
    return ownFile.directory;
  };
  /**
   * Shows the panel before its chance is in, once the directory and the closings are, where they
   * post a status for a school of the district, as a school's panel does.
   */
  const showPosted = (): void => {
    if (stopped || settled || live.closings === null) return;
    const found = read ?? ownDirectory();
    if (found === null) return;
    const view = districtView(inputOf(found, now()));
    if (view === null) return;
    if (
      view.status.length > 0 ||
      view.counts.length > 0 ||
      view.schools.some((each) => each.lines.length > 0)
    ) {
      settle(found, read === null);
    }
  };
  /** What a read brought: a read that fails keeps what was read before. */
  const take = (read: LiveFiles): void => {
    // What was read before is still true as of its own time.
    live.closings = newerClosings(live.closings, read.closings);
    live.covered = read.covered ?? live.covered;
    live.predictions = newerPredictions(live.predictions, read.predictions);
  };
  /** The closings, as soon as a read has them: they name the directory to read. */
  const heard = (file: ClosingsFile): void => {
    live.closings = newerClosings(live.closings, file);
    void readOnceNamed();
    showPosted();
  };
  const readLive = async (): Promise<LiveRead> => {
    const due = sidesDue();
    // The first read of a panel just opened reads its chance afresh; later ones share the page's.
    const predictions = due && !readOnce ? 'fresh' : due;
    readOnce = true;
    const read = await readLiveFiles(files, pollMs, { covered: due, predictions }, heard);
    take(read);
    return read;
  };
  const readingAgain: (() => void)[] = [];
  /** The first read, and a few more soon after of a file it got no answer for, as a school's. */
  const readFirst = async (): Promise<void> => {
    const missing = missingLive(live, await readLive());
    if (missing !== null) retry(missing);
  };
  /** Reads what is `missing` a few more times. */
  const retry = (first: LiveSides): void => {
    if (stopped) return;
    let missing: LiveSides | null = first;
    readingAgain.push(
      readAgain(async () => {
        if (missing === null || stopped) return true;
        const read = await readLiveFiles(files, pollMs, missing);
        take(read);
        missing = missingLive(live, read);
        if (settled) show();
        return missing === null;
      }),
    );
  };
  /**
   * The directory the live files point into, or the one the page reads where they name none.
   * Fails when a read got no answer; null when the server answered with no directory.
   */
  const readDirectory = async (): Promise<Directory | null> => {
    const stamp = live.closings?.directory ?? live.predictions?.directory ?? null;
    const named = stamp === null ? null : await options.directory(stamp);
    return named ?? (await options.directory());
  };
  /** The panel's reads, stopped as it closes. */
  const reads = new Set<Tries<unknown>>();
  /** `read`, tried until a try answers (app/tries.ts); never, once the panel has closed. */
  const tried = <T>(read: () => Promise<T>): Promise<T> => {
    if (stopped) return new Promise<never>(() => undefined);
    const reading = tries(read);
    reads.add(reading);
    return reading.won;
  };
  /**
   * Each school's record, for what it is: in the background, the list shown meanwhile. Those a
   * read got no answer for are read again a while later (details.ts fails such a read), so no
   * school's lines stay out for as long as the panel is open.
   */
  const readRecords = (found: Directory): Promise<void> => {
    const details = options.details ?? null;
    const district = found.districtIndex(id);
    if (details === null || district < 0) return Promise.resolve();
    const ids = membersOf(found, district).map((index) => found.meta.ids[index] ?? '');
    return tried(async () => {
      const missing = ids.filter((school) => !records.has(school));
      const read = await Promise.allSettled(missing.map((school) => details.get(school)));
      missing.forEach((school, i) => {
        const each = read[i];
        if (each?.status === 'fulfilled') records.set(school, each.value);
      });
      if (read.some((each) => each.status === 'rejected')) {
        // What came shows now; the rest at a later try.
        if (settled) show();
        throw new Error('Snowlight: a school record got no answer');
      }
    });
  };

  /** The page's own read of the whole chances file, for a panel its part answered. */
  const readWhole = async (): Promise<void> => {
    if (stopped) return;
    const read = await readLiveFiles(files, pollMs, {
      closings: false,
      covered: false,
      predictions: true,
    });
    live.predictions = newerPredictions(live.predictions, read.predictions);
    show();
    const missing = missingLive(live, read);
    if (missing !== null) retry(missing);
  };
  /**
   * A linked district's first read: the closings, its own small file and its part of the
   * chances, as a linked school's (school.ts readEarly). True once its panel shows from them;
   * false where its small file does not stand for the directory the live files point into: all of
   * it is read from the whole files then.
   */
  const readEarly = async (early: EarlyDistrict): Promise<boolean> => {
    // The panel's polls leave the chances to the reads below until their next turn.
    sidesDue();
    readOnce = true;
    const file = soon(early.district).then((found) => {
      ownFile = found;
      showPosted();
      return found;
    });
    const ownPart = soon(early.part);
    /** The part, where it stands; else the whole file, read beside the closings and not after. */
    const chances = async (): Promise<PredictionsPart | LiveRead> => {
      const [opened, own] = await Promise.all([file, ownPart]);
      const directory = opened === null ? null : stampOf(opened.directory);
      if (
        own !== null &&
        directory !== null &&
        partStands(own, { directory, district: null, id }, now())
      ) {
        return own;
      }
      return readLiveFiles(files, pollMs, {
        closings: false,
        covered: false,
        predictions: 'fresh',
      });
    };
    const [read, opened, rest] = await Promise.all([
      readLiveFiles(files, pollMs, { covered: true, predictions: false }, (closings) => {
        live.closings = newerClosings(live.closings, closings);
        showPosted();
      }),
      file,
      chances(),
    ]);
    take(read);
    const stamp = opened === null ? null : stampOf(opened.directory);
    const pointed = live.closings?.directory ?? stamp;
    /** Its own file is of the directory the live files point into. */
    const agrees = stamp !== null && pointed !== null && sameStamp(pointed, stamp);
    let missing = missingLive(live, read);
    if ('unanswered' in rest) {
      live.predictions = newerPredictions(live.predictions, rest.predictions);
      missing = missingLive(live, {
        ...read,
        unanswered: { ...read.unanswered, predictions: rest.unanswered.predictions },
      });
    } else if (agrees) {
      part = rest;
      void later.then(readWhole);
    } else await readWhole();
    if (missing !== null) retry(missing);
    if (stopped || opened === null || !agrees) return false;
    for (const [school, record] of opened.records) records.set(school, record);
    settle(opened.directory, true);
    answer();
    return true;
  };

  /** The directory, read once: as soon as the closings name it, else after the first read. */
  let naming: Promise<void> | null = null;
  const readOnceNamed = (): Promise<void> => {
    naming ??= tried(readDirectory).then((found) => {
      read = found;
      showPosted();
    });
    return naming;
  };

  show();
  const early = replay === null ? (options.early ?? null) : null;
  // A past day reads no live file: the replay holds all the panel says of the day. The
  // directory is read again after a read that got no answer, until one answers: the panel shows
  // it reading meanwhile, never that there is no such district.
  void (early === null ? Promise.resolve(false) : readEarly(early).catch(() => false))
    .then((shown) => {
      // Shown from its own file: the whole directory, for its neighbors' names, in its turn.
      if (shown) return later;
      return replay === null && early === null ? readFirst().catch(() => undefined) : undefined;
    })
    .then(readOnceNamed)
    .then(() => {
      // The server has no directory: what the district's own file says stands.
      if (read !== null || !alone) settle(read, false);
      answer();
      // The records as any panel reads them, those its own file gave too: the page's worker keeps
      // them, so its schools open offline as they did.
      if (early !== null && read !== null) {
        for (const school of records.keys()) {
          void options.details?.get(school).catch(() => undefined);
        }
      }
    });
  // Live, read again while the page is seen, and as soon as it is seen again.
  const stopPolling =
    reader === null
      ? () => undefined
      : pollWhileVisible(
          () => {
            if (settled) show();
            void readLive().then(show);
          },
          pollMs,
          // Paced by the page's one reader: a read the map makes runs the panel's work too.
          { pace: reader },
        );
  // A newer closings file the map read: shown now, not at the panel's next read.
  const stopHearing =
    reader === null
      ? () => undefined
      : reader.subscribe((file) => {
          live.closings = newerClosings(live.closings, file);
          if (settled) show();
          else showPosted();
        });

  return () => {
    stopped = true;
    for (const reading of reads) reading.stop();
    for (const stop of readingAgain) stop();
    turn.stop();
    stopPolling();
    stopHearing();
  };
}
