/** The words of "How cooked are you": how easily a school closes next to the districts nearby (the block, its picture, the message). */
export type Tier = 1 | 2 | 3 | 4 | 5;
export type Whose = 'public' | 'district' | 'private';

/** Column = the ladder (part % 5), row = the tier: two friends on one ladder read as one joke. */
export const habitCopy = {
  phrases: {
    1: [
      'Actually cooked',
      'Final boss of snow days',
      'Super strict about snow days',
      'Allergic to snow days',
      'Would have school in an igloo',
    ],
    2: [
      'Lowkey cooked',
      'Snow days on hard mode',
      'Kinda strict about snow days',
      'Hard to impress with snow',
      'The snow better lock in',
    ],
    3: [
      'Not cooked, not cooking',
      'Snow days on normal mode',
      'Literally mid on snow days',
      'Painfully normal about snow',
      'The plain bagel of snow days',
    ],
    4: [
      'Lowkey goated',
      'Snow days on easy mode',
      'Kinda generous with snow days',
      'Doesn’t need much convincing',
      'The pajama trick works here',
    ],
    5: [
      'Actually goated',
      'Found the snow day glitch',
      'Super generous with snow days',
      'Closes if you ask nicely',
      'Would close for a snow globe',
    ],
  },
  /** A day the school is closed for snow, ice, cold or no named reason. Panel only, never on the picture. */
  closedToday: { 1: 'It actually closed', 2: 'Look who closed' },
  /** The scale under the proof line, and what a screen reader says for it. */
  less: 'Closes less',
  more: 'Closes more',
  scale: {
    1: 'Closes clearly less than districts nearby.',
    2: 'Closes a bit less than districts nearby.',
    3: 'Closes about as much as districts nearby.',
    4: 'Closes a bit more than districts nearby.',
    5: 'Closes clearly more than districts nearby.',
  },
  /** Under the picture's two counts. */
  whose: { public: 'Its district', district: 'This district', private: 'This school' },
  nearby: 'Districts nearby',
  button: 'Show a friend',
  story: 'Story',
  chat: 'Group chat',
  ask: 'How cooked are you?',
} as const;

/** The file's own number (data/open-address.ts partOf, 0 to 126) picks the ladder; the id itself must not (most end in 0). */
export const ladder = (part: number): number => part % 5;

function own(who: Whose, none: number, days: number, home: number): string {
  const where = home > 0 ? 'no school in the building' : 'no school';
  if (who === 'private') {
    const said = home > 0 ? 'No school in the building' : 'No school here';
    if (none === 0) return `School was on for all ${String(days)} storm days.`;
    return none === days
      ? `${said} on all ${String(days)} storm days.`
      : `${said} on ${String(none)} of ${String(days)} storm days.`;
  }
  const name = who === 'public' ? 'Its district' : 'This district';
  if (none === 0) return `${name} had school on all ${String(days)} storm days.`;
  if (none === days)
    return `On all ${String(days)} storm days, ${name.toLowerCase()} had ${where}.`;
  return `${name} had ${where} on ${String(none)} of ${String(days)} storm days.`;
}

function near(none: number, days: number, nearby: number): string {
  if (nearby === none) return 'Districts nearby: about the same.';
  if (nearby === 0) return 'Districts nearby: almost none.';
  if (nearby >= days) return `Districts nearby: nearly all ${String(days)}.`;
  return `Districts nearby: about ${String(nearby)} of the same ${String(days)}.`;
}

/** The proof's two sentences: what it did, and what those nearby did on the same days. */
export function proofLines(
  who: Whose,
  none: number,
  days: number,
  home: number,
  nearby: number,
): [string, string] {
  const whole = [none, days, home, nearby].every((n) => Number.isInteger(n) && n >= 0);
  if (!whole || days < 6 || none > days || home > none || nearby > days)
    throw new RangeError('copy: a habit row adds up');
  return [own(who, none, days, home), near(none, days, nearby)];
}

/** The same with every sentence in parts: words, a count, words, so the counts can stand out. */
export const proofParts = (...row: Parameters<typeof proofLines>): string[][] =>
  proofLines(...row).map((sentence) => sentence.split(/(\d+(?: of (?:the same )?\d+)?)/u));

/** The same counts as the picture says them, large enough for a chat: a title, then two counts, each over its name. */
export function pictureProof(...row: [...Parameters<typeof proofLines>, winters: number]): {
  title: string;
  counts: readonly [count: string, name: string][];
} {
  const [who, none, days, home, nearby, winters] = row;
  // Refuses the rows the sentences refuse.
  proofLines(who, none, days, home, nearby);
  const where = home > 0 ? 'no school in the building' : 'no school';
  const near =
    nearby === 0 ? 'almost none' : nearby >= days ? 'nearly all' : `about ${String(nearby)}`;
  return {
    title: `Storm days with ${where}, from ${String(winters)} ${winters === 1 ? 'winter' : 'winters'}`,
    counts: [
      [`${String(none)} of ${String(days)}`, habitCopy.whose[who]],
      [near, habitCopy.nearby],
    ],
  };
}

/** What goes with the picture. */
export function message(tier: Tier, who: Whose, fullName: string): string {
  const at = fullName.replace(/\.$/u, '');
  const mine = who === 'district' ? 'My district' : 'My school';
  const said = {
    1: [`Look how cooked I am at ${at}.`, `${mine} is super strict about snow days.`],
    2: [`Lowkey cooked at ${at}.`, `${mine} is kinda strict about snow days.`],
    3: [`Zero drama at ${at}.`, `${mine} is right in the middle on snow days.`],
    4: [`Lowkey winning at ${at}.`, `${mine} is kinda generous with snow days.`],
    5: [`Look how not cooked I am at ${at}.`, `${mine} is super generous with snow days.`],
  }[tier];
  return `${said.join(' ')} How cooked are you?`;
}
