/**
 * The page "How Snowlight guesses" (WHY-PLAIN 3f; ui/LegalPage.svelte at ?how, opened from the
 * school panel's why and from the menu's About page): how a chance is made, in plain words, for
 * middle schoolers and parents. It loads with the page that shows it, never with the page's first
 * script. `npm run lint:copy` reads it as the site's copy (scripts/check-copy.mjs COPY_MODULES),
 * and copy-chance.test.ts holds each paragraph to grade 8 and 20 words a sentence.
 *
 * Numbers that move with the data (each kind of day's start, the typical district's days, the
 * late-start chance) are not written here: the school's panel shows each one that day, from the
 * files. Only the fixed rules are (config/predict.yaml and pipeline/snowlight/predict).
 *
 * One exception, by the lead's ruling of Dec 22, 2026: the page says what two starts were raised
 * from and to this winter (config/predict.yaml live_score.prior, advisory and warning), and why.
 * It is said as what we did, so it stays true when live storms move the starts afterwards.
 *
 * And another, of Dec 29, 2026: the page says where a cold warning day starts, by how often such
 * days come, and what each number rests on (config/predict.yaml cold_start; docs/predict.md, "Where
 * an extreme cold warning day starts"). It is a ruling on records already read and one look, so the
 * page gives the span the number could be in and says what nobody has counted yet.
 */

import type { LegalDocument } from './copy-legal';

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

const section = (heading: string, paragraphs: readonly string[]) => ({
  heading,
  blocks: paragraphs.map((p) => ({ p })),
});

/**
 * Whether the forecast uses a storm over the days off, from its own switch (a build says it as
 * __DAYS_OFF__, tools/days-off-switch.ts). A test, which has no build, reads the page without it.
 */
declare const __DAYS_OFF__: boolean | undefined;
const DAYS_OFF_ON: boolean = typeof __DAYS_OFF__ === 'boolean' && __DAYS_OFF__;

/**
 * Whether the forecast starts a very cold morning with no cold warning out higher, from its own
 * switch (a build says it as __COLD_MORNING__, tools/cold-morning-switch.ts). A test, which has no
 * build, reads the page without it.
 */
declare const __COLD_MORNING__: boolean | undefined;
const COLD_MORNING_ON: boolean = typeof __COLD_MORNING__ === 'boolean' && __COLD_MORNING__;

/** The page's one paragraph on such a morning, there only while the forecast uses the rule. Its two
 * numbers are the most a day can start at (config/predict.yaml cold_morning: the highest `states` or
 * `first`, and the same at its `strength`; src/tests/copy-chance.test.ts holds them there). */
export const coldMorningCopy = /* @__PURE__ */ deepFreeze({
  line: 'A very cold morning counts even with no cold warning out. The rarer such cold is at a place, the higher it starts. The most is 62%, or 11% with no cold weather advisory out.',
});

/** The page's one line on a storm over the days off, there only while the forecast uses the rule. */
export const daysOffCopy = /* @__PURE__ */ deepFreeze({
  line: 'In Missouri, a storm over the days off counts too. The state’s list tells us how often districts have no school the first day back. When a winter advisory was out over the days off, that day starts at this number. A winter storm, ice storm or blizzard warning has its own, higher number. We use it only after a weekend, or a weekend and one more day off. The first day back must have no alert of its own. If school was off for a storm on the last school day before that, the next day rule stands.',
});

/**
 * What the next day after a closing starts at, in the words of the forecast's own settings (a build
 * says it as __DAY_AFTER_LENT__, tools/day-after-switch.ts): the chance of its forecast high, or
 * Missouri's number and what other states take of it. A test, which has no build, reads the page
 * with that number used in Missouri only.
 */
declare const __DAY_AFTER_LENT__: keyof typeof nextDayCopy | undefined;

/** The rule by the forecast high as the forecast's settings have it (`model.day_after_high`;
 * tools/day-after-switch.ts). */
export interface NextDayHigh {
  /** The states but Missouri at the level of Missouri's list (`full`). */
  readonly full: readonly (keyof typeof LEVEL_STATES)[];
  /** How far under that level every other state starts (`lower`: a size to compare, never said). */
  readonly lower: number;
  /** The same for Missouri and Kentucky (`mo_ky`), or `flat`: they start at the list's one number. */
  readonly moKy: number | 'flat';
  /** A day with an alert is held up in every state (`day_after_lent` but for "off"). */
  readonly held: boolean;
}
const LEVEL_STATES = { KY: 'Kentucky', WV: 'West Virginia', NM: 'New Mexico' };

/** A build says the settings as __DAY_AFTER_HIGH__; a test, which has no build, reads those of the
 * ruling of Dec 25, 2026. */
declare const __DAY_AFTER_HIGH__: NextDayHigh | undefined;
const RULED: NextDayHigh = { full: ['KY'], lower: 1.75, moKy: 0, held: true };

/**
 * What the page says while the day follows its forecast high, for any of those settings: which
 * states start at the chance of Missouri's list, which lower, and which at one number. That fewer
 * schools stayed closed this winter, or that one number was closer, is what January's judging has to
 * find before `mo_ky` is turned (docs/predict.md, "How January will judge it"), and that West
 * Virginia's or New Mexico's lists show the same is what the state test has to find.
 */
export function byHigh({ full, lower, moKy, held }: NextDayHigh): string {
  const flat = moKy === 'flat';
  const eased = !flat && moKy > 0;
  const kentucky = full.includes('KY');
  const pair = kentucky ? 'Missouri and Kentucky' : 'Missouri';
  const lists = full
    .filter((state) => state !== 'KY')
    .map((state) => `${LEVEL_STATES[state]}’s`)
    .join(' and ');
  const fewer = `In most ${flat ? 'of them' : 'other states'}, fewer schools stay closed a second day, so the chance starts`;
  const apart =
    lists === ''
      ? []
      : [
          `${lists} school lists show much the same as Missouri’s.`,
          'So a day like this starts at the chance those lists give.',
        ];
  const states = flat
    ? [
        `${fewer} lower than Missouri’s list says.`,
        ...apart,
        `${pair} ${kentucky ? 'are' : 'is'} different.`,
        'This winter, one number for every day was closer there.',
        'So a day with no alert starts at about 1 in 3 there, warm or cold.',
      ]
    : eased
      ? [
          `This winter, fewer schools in ${pair} stayed closed a second day.`,
          'So the chance starts lower there than Missouri’s list says.',
          lower === moKy
            ? `It starts just as low in ${lists === '' ? 'all' : 'most'} other states.`
            : `${fewer} even lower there.`,
          ...apart,
        ]
      : [
          ...(kentucky ? ['Kentucky’s own school calendars show much the same on cold days.'] : []),
          ...(lists === ''
            ? []
            : [
                kentucky
                  ? `So do ${lists} school lists.`
                  : `${lists} school lists show much the same.`,
              ]),
          ...(full.length === 0 ? [] : ['So a day like this starts at the same chance there.']),
          `${fewer} lower there.`,
        ];
  return [
    'They stayed closed more often when it stayed cold.',
    `So ${flat ? 'in most states, ' : ''}the chance follows the next day’s forecast high.`,
    'It is highest at 32 degrees or less, and lowest at 45 degrees or more.',
    ...states,
    'We use this when school was off under a winter alert and the next day has none.',
    ...(held
      ? [
          'If the next day has an alert, it starts at least as high as it would with no alert.',
          'In every state, it also starts at about 1 in 3 or higher.',
        ]
      : [
          `In ${flat ? pair : 'Missouri'}, a next day with an alert starts at least as high as with none.`,
          'It also starts at about 1 in 3 or higher there.',
          'In other states, the alert alone sets where that day starts.',
        ]),
    'If we have no forecast high for that day, the chance starts at a set number.',
  ].join(' ');
}

/** What the page says of that day: that it follows its forecast high (`by_high`, :func:`byHigh`), or
 * where Missouri's number is used, in every state (`on`), in other states only when the next day has
 * an alert (`alert_days`), or in Missouri only (`off`). */
export const nextDayCopy = /* @__PURE__ */ deepFreeze({
  by_high: byHigh(typeof __DAY_AFTER_HIGH__ === 'object' ? __DAY_AFTER_HIGH__ : RULED),
  on: 'We use that number in every state. We use it when school was off under a winter alert. If the next day has no alert, it starts at that number. If it has an alert, it starts at least that high.',
  alert_days:
    'We use that number when school was off under a winter alert. If the next day has an alert, it starts at least that high, in every state. If it has no alert, it starts at that number only in Missouri. In other states, the next day with no alert starts low, like other days with no alert.',
  off: 'We use that number only in Missouri. We use it when school was off under a winter alert. If the next day has no alert, it starts at that number. If it has an alert, it starts at least that high. In other states, the next day with no alert starts low, like other days with no alert.',
});
const NEXT_DAY_SET = typeof __DAY_AFTER_LENT__ === 'string' ? __DAY_AFTER_LENT__ : 'off';
const NEXT_DAY = `${
  // By its high, a freezing day starts higher than some days with an advisory.
  NEXT_DAY_SET === 'by_high' ? '' : 'It starts lower than a day with a winter advisory there. '
}${nextDayCopy[NEXT_DAY_SET]}`;

export const howCopy: LegalDocument = /* @__PURE__ */ deepFreeze({
  title: 'How Snowlight guesses',
  blocks: [
    { p: 'Snowlight gives each school a chance of no school for each day. Here is how we get it.' },
    { p: 'A 30% chance means about 3 in 10 days like this would have no school.' },
  ],
  sections: [
    section('Days with a storm alert', [
      'Each kind of alert day has its own start. In most states, every district starts at the same chance for the same kind of day. Then we move it for how often storms come and for the district’s habit. The school’s page shows each part. Cold warning days are different. They have their own part below.',
      'We first set these starts from past school closing lists. Most of those lists were kept on storm mornings, so they made days off look too common. We fixed that.',
      'This winter we raised two of the storm starts. The one for a winter advisory day went from 10% to 25%. The one for a storm warning day went from 45% to 57%.',
      'We did this because Missouri sent us its list of school days lost to weather. It covers all school days, not only storm mornings. On both kinds of day, schools there were off far more often than our old starts said.',
      'Ohio’s list backs both changes. Rhode Island’s list backs only the one for storm warning days. Only about 12% of its winter advisory days had no school.',
      'This winter’s storms can still move these starts. If they do, the school’s page says so.',
      'Missouri is different. Its own list sets the start for each day with a winter advisory there. It does the same for a winter storm warning or a cold warning. How often storms come does not change these. A district’s habit does, but not on a cold warning day. On a day with an advisory there, the forecast can still change the chance.',
      'Ohio and North Dakota start some days from their own lists too. In Ohio, days with a winter advisory start higher. In North Dakota, days with a winter advisory or a storm warning start lower. How often storms come does not change these.',
    ]),
    section('How often storms come', [
      'Places that get lots of storm alerts start lower. Places that get few start higher. A place used to storms closes less for each one.',
      'We count alert days on school days, over the past winters.',
      'A typical district is one in the middle of the districts that get these alerts. Half of them get more, and half get fewer. The school’s page shows how many days it has in a winter.',
      'Some districts never get one kind of alert. We leave them out when we find the typical district.',
      'Some districts have only charter or online schools, so we have no alert counts of their own. For them, we use a typical district in their county. Private schools always use their county.',
      'In some parts of the country, districts close less on winter advisory days than in the rest. We start those places a bit lower. In others, they close more, and we start them a bit higher.',
    ]),
    section('Cold warning days', [
      'On a cold warning day, the start follows how often such days come. Where they are rare, the first day of a cold spell starts at 80%. Rare means up to 8 school days in 10 winters. Where they come on 2 or more school days a winter, it starts at 9%.',
      'We looked at what schools did in Illinois, Ohio and Missouri. On the first day of a cold spell, about 8 in 10 schools closed or went remote. That is the 80%. Most of those days were in only two winters. So the true number could be from 65% to 90%.',
      'The 9% comes from school calendars in North Dakota. Cold warnings are common there. On the first day of a cold spell, about 1 in 20 schools were off. Calendars miss some closings, so we start a bit higher. Every district in North Dakota starts there.',
      'In between, we don’t know yet how often schools close. So we start between the two numbers. The more of these days a place gets, the lower it starts.',
      'If school was on for the last cold warning day, the next one starts lower. If school was off the day before, it starts higher, at up to 96%. Where these days are common, a day off alone does not raise the start.',
      'How cold it feels at 7 AM counts too. At 5 degrees below zero or colder, the start counts in full. At 15 degrees or warmer, it does not count. Then the day starts low, at a number from past closing lists. We do the same when we have no forecast for that morning.',
      'If a storm alert is out for the same day, we use the higher start of the two.',
      'Earlier this winter, these days started at about 10% in most places. This winter’s cold days can still move the new starts. If a state’s schools do not fit its start, we set a new one for that state.',
      'Private schools use the number for their county. We have no list of what they did on such days.',
      'Missouri keeps the start from its own list.',
      ...(COLD_MORNING_ON ? [coldMorningCopy.line] : []),
    ]),
    section('Which alerts count', [
      'Storm warnings are winter storm, ice storm, blizzard and lake effect snow warnings. Where they happen, hurricane and tropical storm warnings count too.',
      'Winter advisories are winter weather, freezing rain and lake effect snow advisories. Cold warnings are extreme cold and wind chill warnings.',
      'Alerts for floods, thunderstorms, tornadoes, high wind and fog do not count.',
      'An alert counts for a district when it covers at least half of its main schools. An alert for high places counts at schools up high, and at schools up to 500 feet below. It also counts where we do not know a school’s height.',
      'A district’s main schools are its schools that are not charter or online schools. A district of only charter or online schools uses all of them.',
      'An alert has to start before 9 AM on the school day. One that starts later does not count for that day, as most schools have decided by then.',
    ]),
    section('The snow forecast', [
      'The chance follows the National Weather Service forecast as soon as the page shows a day. We use each new forecast when it comes out. If one does not come in, we keep the last one. An early forecast can change, so the chance can go up and down.',
      'At 9 PM the evening before, we keep that forecast until the morning. A later one would leave out snow that has already fallen.',
      'The chance follows how much snow and ice the forecast has. On alert days, more raises it and less than usual lowers it.',
      'We count the snow and ice from 9 PM the evening before until late morning. The school’s page shows the exact time. We use the amount that half of the main schools get or more.',
      'On alert days, each place has a usual amount of snow. With that much, the National Weather Service forecast’s snow does not change the chance. More snow raises it, and less lowers it.',
      'We set the usual amount from past forecasts on its days with that kind of alert. We add 10 days from its county or part of the country, when they have any. Where past days had ice, the usual snow alone can be lower. It is never under a third of the usual amount.',
      'Ice counts too. Each 0.1 inch of ice counts like 1 inch of snow. On storm and advisory days, cold counts a little. Each degree under 15 degrees at 7 AM adds a bit, down to 0 degrees.',
      'The National Weather Service forecast can lower an alert day only so far. When a lot of snow is coming, each extra inch adds less and less. The same forecast never lifts a winter advisory day above a storm warning day.',
      'The forecast’s snow and ice do not change blizzard, cold, hurricane or tropical storm warning days. They do not change private schools either, since they have no district. When the test step below is on, the forecast can change blizzard warning days.',
    ]),
    section('Keeping days off normal', [
      'Before the test step, no district’s alert-day chances add up to more than about 6 days off a winter. If they would, we lower them. Where the test step would take a district over 6, it is left out there.',
      'We also check that the alert-day chances of the whole country are not too high. If the National Weather Service forecast pushes them too high, we leave it out where it adds the most. The test step has the same check, one state at a time. If a state’s chances come out too high, we leave the step out there until a later check passes.',
    ]),
    section('A test step: this winter’s alert days', [
      'We are testing one more step on alert days. It learns from how often districts in each state closed on this winter’s alert days. It is used only in a state where it has learned from 3 or more of them. In the rest of the country, the chance has no test step.',
      'It also uses past winters’ alert days and a NOAA forecast of snow and ice. That forecast blends many other forecasts. The night chart uses it too. The step still works from the starts we had before this winter’s changes.',
      'The step is on only after it did better than the chance without it, over the whole country this winter. We check that every school day.',
      'It turns off for the rest of the winter if it falls behind on the latest storms. It also stays off while our daily check is late or finds a problem.',
      'When it is on, it can start the evening before, between 6:30 and 10:30 PM on the school’s clock.',
      'When it moves a chance, the school’s page shows it as its own step, after the others.',
      'It does not change days with no alert, private schools, or hurricane and tropical storm warning days. It does not cover Alaska or Hawaii.',
      'It can change cold warning days only in Missouri or right after a day off.',
    ]),
    section('A late start', [
      'When school is on during a storm alert, some schools start late. For each kind of alert, we set how often that happens. The school’s page shows the chance of a late start.',
    ]),
    section('How we count past days', [
      'We look at past closing lists to see what each district did on storm days. From January 4 on, this winter’s storms join them once they are over. Most past lists were kept on storm mornings, so they show mostly days off.',
      'For no school and late starts, we count only closings for the weather or with no reason given. A day counts as no school when at least half of its main schools were closed or remote. It counts as a late start when at least half of them started late. It counts as school when at most 1 in 10 of them were closed, remote, late or let out early. Here any reason counts. Other days are left out.',
      'For schools in Missouri, the state sends us each school day lost to weather. A school day with an alert that is not on that list counts as open. We count a day when a winter alert was out by 9 at night. A make-up day counts as a day with school. A winter advisory day right after a day off is left out.',
      'For Missouri, no school means the school was closed or had school at home. There, a short day counts as a day with school.',
    ]),
    section('A district’s habit', [
      'We look at each past storm and how a district did next to districts nearby. One that closes more easily can start higher. One that closes less easily can start lower, but not on the day right after a day with no school. The more storms we know, the more it counts. Days with school at home count as no school. Private schools have no district, so this does not move their chance.',
    ]),
    section('Days with no storm alert', [
      'On days with no winter warning or advisory, the chance comes from past days like this.',
      'The National Weather Service forecast can raise the chance. It takes half an inch of snow or more, or any ice. Snow counts in steps that start at half an inch, 2, 4, 6 and 9 inches. Each bigger step raises it more. With a tenth of an inch of ice or more, we count the ice in place of the snow. More ice raises it more. Before the test step, a forecast raise never goes above a winter advisory day’s chance with the same forecast. For that limit, we leave out any state’s own list and the district’s habit. We also use the starts from before we raised them this winter.',
      'On these days, we count a past closing only when the list says it was for snow, ice or cold. Few lists say why, so the chance stays low.',
      `The next school day after school was off for a storm is different. Missouri sent us its list of school days lost to weather in five past school years. From that list, we know how often schools stayed closed the next school day. ${NEXT_DAY}`,
      ...(DAYS_OFF_ON ? [daysOffCopy.line] : []),
      'We use the district’s own past days when it has enough of them. If not, we use districts near it. Next come its county, its state, its part of the country and the whole country.',
    ]),
    section('What we do not count', [
      'We do not count the day of the week. We count wind only in how cold it feels. We count how high a school is only when an alert is for high places.',
      'When districts next door post a closing, that does not change the chance.',
      'We count the National Weather Service forecast, not the hour by hour snow in the night chart. When the test step above is on, it counts the NOAA forecast that draws the night chart.',
    ]),
    section('When a school posts', [
      'When a school or district posts that it is closed, late or remote, we show that instead of a chance.',
    ]),
  ],
});
