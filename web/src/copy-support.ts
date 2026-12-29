/**
 * The page "Support" (ui/LegalPage.svelte at ?support; /support sends there, tools/legal-pages.ts):
 * whose Snowlight is, how to write to its maker, what to do about a wrong closing, help with the
 * iPhone app's alerts, its storm card and its groups of friends, and what the app keeps. The App Store asks every app for such a page, with a way to reach a person, and
 * the app's Settings links to it. It loads with the page that shows it, never with the page's first
 * script. `npm run lint:copy` reads it as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * PENDING OWNER: the words, and that this is the address people write to. It is the one the privacy
 * policy and the terms already give (copy-legal.ts); app/tests/support.test.ts holds them equal.
 * What it says of the iPhone app is held to the app's code by reading: ios/README.md, "The rules". Its
 * numbers are the server's and the sender's, held by the same test. Alerts, the card and friends are
 * built and switched off: the answers speak only to a person who has turned one on in the app.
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
    section('Help with the iPhone app', [
      'The next five answers are about the iPhone app. Some parts of it come later. If you do not see one in your app, it is not on yet.',
    ]),
    section('An alert did not come', [
      'Look in the app’s settings first: are alerts on, and is your school saved? Then look in your iPhone’s own settings: is Snowlight allowed to send notifications?',
      'Chance alerts wait until your quiet hours are over. Closings do not wait.',
      'An alert can also be late or missed. The list can be late, or your iPhone can be offline.',
      'Open the app now and then. If you have not opened it for 90 days, alerts stop until you do.',
    ]),
    section('Turn alerts off', [
      'Turn them off in the app’s settings. We then delete what our server kept for them.',
      'If you delete the app, no more alerts come. What our server kept is gone after about 90 days.',
    ]),
    section('The storm card is still on the Lock Screen', [
      'The card goes away by itself, about half an hour after your school says it is closed. If it says there is a delay, the card stays until the new start time. It is always over by noon.',
      'If your iPhone was offline, the card can stay longer. Swipe it away.',
      'If you do not want the card at all, turn off storm mornings in the app’s settings.',
    ]),
    section('Leave a group of friends', [
      'Leave the group in the app’s settings or in the game. Your name, your pick, your streak and your flakes are deleted from our server at once. Your own game stays on your iPhone.',
      'Leave before you delete the app. If the app is already gone, ask the friend who made the group to remove you. If nobody does, your place is deleted after 60 days.',
    ]),
    section('A name in your group is not all right', [
      'People type their own names. Our server checks each one for bad words, but it can miss one. If it turns down a good name, use a nickname.',
      'If a name or a person bothers you, touch and hold that row in the app and report it. That makes an email to us, and we can change the name or remove the person. The friend who made the group can remove them too.',
    ]),
    section('What the iPhone app keeps', [
      'The app has no accounts, no ads and no tracking. Your schools, your recent searches, your picks and your settings stay on your iPhone, unless you turn on alerts or play with friends.',
      'If you add a picture of your own to a school, it never leaves your iPhone.',
      'It asks where you are only after you tap to use your location. Your iPhone finds the schools near you, and your location is never sent.',
      'To remove what the app keeps on your iPhone, turn off alerts, leave your group, then delete the app. A backup of your iPhone can still hold it.',
      'The app reads public files from the companies that host them. Like any website, they see the internet address you connect from.',
      'The app’s privacy policy has the rest: snowlightmap.com/?app-privacy.',
    ]),
  ],
});
