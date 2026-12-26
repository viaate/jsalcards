/**
 * The names of big districts in a "get ready" video (video/district-names.ts): every one the
 * directory has fits its captions, and a short one is never another district's. The list holds
 * names alone (scripts/big-districts.py makes it); the evening each is told in is made up.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SHORT_NAMES } from '../video/district-names.ts';
import { LONGEST, readScript } from '../video/phrases.ts';
import { inOrder, placeNames, readyPost, readyScript, thatFit } from '../video/ready-words.ts';
import type { Ready, ReadyArea } from '../video/ready-words.ts';
import { rehearsal, wrongSize, wrongText } from '../video/spoken-voice.ts';

const { big, every } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'fixtures/video/big-districts.json'), 'utf8'),
) as {
  /** By state: each district as the video is given it, and as the directory writes it. */
  big: Record<string, Record<string, string>>;
  /** Of each state with a name too long: every district the directory has. */
  every: Record<string, string[]>;
};

const district = (place: string, state: string): ReadyArea => ({
  slot: 'd-1',
  kind: 'd',
  place,
  city: null,
  state,
  chance: 81,
  low: 81,
  high: 81,
  outcome: 'a snow day',
  coming: 'snow',
  cold: true,
  heavy: [2, 6],
  alert: null,
  zone: 'America/New_York',
  schools: [[0, 0, 81]],
});
const evening = (...places: ReadyArea[]): Ready => ({
  made_up: true,
  day: '2027-01-21',
  predictions_at: '2027-01-20T22:04:00Z',
  until: '2027-01-20T23:04:00Z',
  places,
});
const DISTRICTS = Object.entries(big).flatMap(([state, names]) =>
  Object.entries(names).map(([place, raw]) => ({ place, raw, area: district(place, state) })),
);
const TOO_LONG = DISTRICTS.filter(({ area: { place, state } }) => {
  const name = place.endsWith(`, ${state}`) ? place.slice(0, -state.length - 2) : place;
  return `for ${name},`.length > LONGEST;
});
/** A name without what every district's has: "Rochester Community Schools" is "rochester community". */
const core = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .replaceAll(/\b(?:schools?|districts?|sd|isd|no)\b/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
const captionsOf = (ready: Ready): string[] =>
  readScript(readyScript(ready).lines).pieces.map(({ words }) =>
    words.map(({ show }) => show).join(' '),
  );

/** How long she takes over the name of a place, in seconds. */
const saying = ({ area }: (typeof DISTRICTS)[number]): number => {
  const { name, state } = placeNames(area);
  return rehearsal(`${name}, ${state}.`).cut.seconds;
};
/**
 * The districts that take her longest, each of another state, as an evening's are: an evening that
 * fits with these fits with any.
 */
const SLOWEST = Object.keys(big)
  .map((state) =>
    DISTRICTS.filter(({ area }) => area.state === state).reduce((slow, one) =>
      saying(one) > saying(slow) ? one : slow,
    ),
  )
  .sort((a, b) => saying(b) - saying(a))
  .slice(0, 3)
  .map(({ area }) => area);

/** Every kind of evening these districts could have: the weather, the hours, the alert, the cold. */
function* evenings(districts: readonly ReadyArea[]): Generator<Ready> {
  const chances = [
    [88, 77, 76],
    [77, 77, 77],
  ];
  const kinds = ['snow', 'ice', 'winter weather'] as const;
  for (const first of kinds) {
    for (const others of districts.length === 1 ? [first] : kinds) {
      for (const heavy of [null, [2, 6], [22, 3], [22, 12], [10, 12]] as const) {
        for (const alert of [null, 'winter storm warning', 'ice storm warning']) {
          for (const cold of [true, false]) {
            for (const chance of chances) {
              yield evening(
                ...districts.map((area, i): ReadyArea => {
                  const coming = i === 1 ? others : first;
                  const outcome = coming === 'snow' ? 'a snow day' : 'no school';
                  const slot = `d-${String(i)}`;
                  const hours = coming === 'snow' ? heavy : null;
                  const number = chance[i] ?? 0;
                  return {
                    ...area,
                    slot,
                    coming,
                    outcome,
                    alert,
                    cold,
                    heavy: hours,
                    chance: number,
                  };
                }),
              );
            }
          }
        }
      }
    }
  }
}

describe('the name of a big district', () => {
  it('fits, for every one there is', () => {
    expect(DISTRICTS).toHaveLength(700);
    for (const { place, area } of DISTRICTS) {
      // readScript refuses a caption that is too long.
      const captions = captionsOf(evening(area));
      const { name, state } = placeNames(area);
      expect(captions.join(' '), place).toContain(`for ${name}${state && `, ${state}`}.`);
      const { text } = readScript(readyScript(evening(area)).lines);
      expect([...wrongText(text), ...rehearsal(text).wrong], place).toEqual([]);
    }
  });

  it('leaves the words short enough for a video, with one, two or three of the longest', () => {
    expect(new Set(SLOWEST.map(({ state }) => state)).size).toBe(3);
    for (const count of [1, 2, 3]) {
      for (const all of evenings(SLOWEST.slice(0, count))) {
        const ready = thatFit(all);
        // One or two always fit; of three the lowest chance may have to go, and only that one.
        expect(ready.places.length).toBeGreaterThanOrEqual(Math.min(count, 2));
        expect(inOrder(ready)).toEqual(inOrder(all).slice(0, ready.places.length));
        const { lines, areaLines, weatherLine, endLine } = readyScript(ready);
        const { text } = readScript(lines);
        expect([text, ...wrongSize(text), ...wrongText(text)]).toEqual([text]);
        // Whatever is left out, every district, its chance, the warning and who decides are told.
        ready.places.forEach((area) => {
          const { name, state } = placeNames(area);
          expect(text).toContain(`for ${name}, ${state}.`);
          expect(text).toContain(`${String(area.chance)} percent`);
          if (area.alert !== null) expect(text).toContain(`${area.alert} out.`);
        });
        expect(areaLines).toHaveLength(ready.places.length);
        expect(lines[weatherLine]).toContain('is in the forecast');
        expect(lines[endLine]).toContain('Snowlight checks');
        expect(text).toContain('Each district decides');
      }
    }
  });

  it('leaves out of her words only what does not fit', () => {
    const told = (places: ReadyArea[]): string =>
      readScript(readyScript(evening(...places)).lines).text;
    const at = (place: string, state: string): ReadyArea => ({
      ...district(place, state),
      slot: state,
      cold: false,
    });
    const short = at('Test schools, Ohio', 'Ohio');
    expect(told([short, at('Mock schools, Iowa', 'Iowa')])).toContain('fingers crossed');
    const three = SLOWEST.map((area, i) => ({ ...area, slot: String(i) }));
    const long = told(three);
    expect(thatFit(evening(...three)).places).toHaveLength(3);
    expect(long).toContain('the heaviest from 2 to 6 AM');
    expect(long).not.toContain('For alerts');
  });

  it('stays as it is when it fits, and in the post always', () => {
    const long = new Set(TOO_LONG.map(({ place }) => place));
    expect(long.size).toBe(27);
    for (const { place, area } of DISTRICTS) {
      if (!long.has(place)) {
        const { name, state } = placeNames(area);
        expect(state === '' ? name : `${name}, ${state}`).toBe(place);
      }
      expect(readyPost(evening(area), '5:04 PM ET')).toContain(`${place}: 81%`);
    }
  });

  it('has a short form only where it is too long, and one that fits a caption', () => {
    const long = TOO_LONG.map(({ place }) => place);
    for (const [place, short] of Object.entries(SHORT_NAMES)) {
      expect(long).toContain(place);
      expect(`for ${short},`.length, short).toBeLessThanOrEqual(LONGEST);
    }
    // The others stand whole, over two captions.
    const whole = TOO_LONG.filter(({ place }) => !(place in SHORT_NAMES));
    expect(whole.map(({ area }) => captionsOf(evening(area)).slice(2, 4).join(' / '))).toEqual([
      'for Washington / Elementary School District,',
      'for Pulaski County / Special School District,',
      'for Panama-Buena Vista / Union schools,',
      'for Chula Vista / Elementary schools,',
      'for Modesto City / Elementary schools,',
      'for Evansville / Vanderburgh schools,',
      "for Prince George's / County schools,",
      'for Laramie County / School District 1,',
    ]);
  });

  it('is never the name of another district of its state', () => {
    for (const [state, names] of Object.entries(big)) {
      const said = Object.keys(names).map((place) => core(placeNames(district(place, state)).name));
      expect(new Set(said).size, state).toBe(said.length);
    }
    for (const { place, raw, area } of TOO_LONG) {
      const all = every[area.state] ?? [];
      expect(all.filter((name) => name === raw)).toHaveLength(1);
      const short = core(placeNames(area).name);
      const same = all.filter((name) => name !== raw && core(name) === short);
      expect(same, place).toEqual([]);
    }
  });

  it('is cut between words when a new one is too long, and no area of a city is renamed', () => {
    const made = district('Sampletonville-Mocksborough Testing schools, Indiana', 'Indiana');
    expect(captionsOf(evening(made))).toContain('for Sampletonville-Mocksborough');
    // A name that starts with a word for a kind of district: "for" never stands alone.
    const high = district('High Plains Meadowbrook Unified, Ohio', 'Ohio');
    expect(captionsOf(evening(high)).slice(2, 5)).toEqual([
      'for High Plains',
      'Meadowbrook Unified,',
      'Ohio.',
    ]);
    const place = 'Detroit Public Schools Community District, Michigan';
    expect(placeNames({ ...district(place, 'Michigan'), kind: 'm' }).name).not.toBe(
      SHORT_NAMES[place],
    );
  });
});
