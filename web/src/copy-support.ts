/**
 * The page "Support" (ui/LegalPage.svelte at ?support; /support sends there, tools/legal-pages.ts):
 * whose Snowlight is, how to write to its maker, what to do about a wrong closing, and what the
 * iPhone app keeps. The App Store asks every app for such a page, with a way to reach a person, and
 * the app's Settings links to it. It loads with the page that shows it, never with the page's first
 * script. `npm run lint:copy` reads it as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * PENDING OWNER: the words, and that this is the address people write to. It is the one the privacy
 * policy and the terms already give (copy-legal.ts); app/tests/support.test.ts holds them equal.
 * What it says of the iPhone app is held to the app's code by reading: ios/README.md, "The rules".
 */

import type { LegalDocument } from './copy-legal.ts';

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

export const supportCopy: LegalDocument = /* @__PURE__ */ deepFreeze({
  title: 'Support',
  blocks: [
    {
      p: 'Snowlight is made by one person. It does not belong to a school or a government.',
    },
  ],
  sections: [
    section('Write to us', [
      'Do you have a question, or is something broken? Write to hello@snowlightmap.com.',
    ]),
    section('A closing is wrong or missing', [
      'Closings come from public lists. A list can be late or wrong, so check with your school first.',
      'Then write to us with the name of the school, its town and what is wrong.',
    ]),
    section('Do not use it in an emergency', [
      'Snowlight can be late or wrong. The chance is a guess, never a promise. In an emergency, call 911.',
    ]),
    section('What the iPhone app keeps', [
      'The app has no accounts, no ads and no tracking. Your schools, your recent searches, your picks and your settings stay on your iPhone.',
      'It asks where you are only after you tap to use your location. Your iPhone finds the schools near you, and your location is never sent.',
      'To remove what the app keeps, delete the app. A backup of your iPhone can still hold it.',
      'The app reads public files from the companies that host them. Like any website, they see the internet address you connect from.',
    ]),
  ],
});
