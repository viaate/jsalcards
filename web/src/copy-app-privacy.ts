/**
 * The iPhone app's privacy policy (ui/LegalPage.svelte at ?app-privacy): what the app keeps, what it
 * asks for and who sees that. The site's own policy (?privacy, copy-legal.ts) speaks of accounts,
 * alerts and a login the app does not have, so the app's Settings and its page in the App Store link
 * here. It loads with the page that shows it, never with the page's first script. `npm run lint:copy`
 * reads it as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * PENDING OWNER: the words. The address is the one the site's own policy gives;
 * app/tests/support.test.ts holds them equal. What it says of the app is held to the app's code by
 * reading: ios/README.md, "The rules". A change to what the app keeps, asks for or sends changes this
 * page first.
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

export const appPrivacyCopy: LegalDocument = /* @__PURE__ */ deepFreeze({
  title: 'Privacy policy',
  blocks: [
    {
      p: 'This page is about the Snowlight iPhone app. The app has no accounts, no ads and no tracking, and we collect nothing about you through it.',
    },
  ],
  sections: [
    section('What stays on your iPhone', [
      'Your schools, your recent searches, your picks and your settings are kept on your iPhone. The app never sends them to us.',
      'To remove them, delete the app. A backup of your iPhone can still hold them.',
    ]),
    section('Your location', [
      'The app asks where you are only after you tap to use your location, and only with your permission. Your iPhone uses it to find the schools near you. The app does not keep it and never sends it.',
      'You can type a school, city or ZIP code instead. The search runs on your iPhone.',
    ]),
    section('Who sees what the app asks for', [
      'The app reads public files from three companies. GitHub hosts the closings, the chances and the list of schools. Cloudflare hands out the same files where that way is blocked. OpenFreeMap hosts the street map.',
      'Like any website, each of them sees the internet address your iPhone connects from and which file it asks for.',
      'The details of schools come in files of 256 schools each. The widgets and a live update in a text read files by themselves too, and one of those has the chances for a small group of districts.',
      'So the files asked for can show about which school you look at, and sometimes exactly which one.',
      'The map comes in small squares, so the company that hosts it sees which part of the map you look at.',
      'We keep no list of this, and we do not use it to find out who you are.',
    ]),
    section('When you leave the app', [
      'If you share a school, the text goes only where you send it. If you call a school, your iPhone makes the call.',
      'A link to our website opens in your browser. The website has its own privacy policy, at snowlightmap.com/?privacy.',
    ]),
    section('Apple', [
      'Apple gives you the app, and its own privacy policy covers that. Apple can show us how many people have the app, and reports of crashes if you let your iPhone share them.',
      'TestFlight is for testers. If you send feedback there, we get it, and it can hold your email address. We use it only to fix the app and to answer you.',
    ]),
    section('If you write to us', [
      'We see your email address and what you wrote. We use them only to answer you, and we delete them if you ask.',
    ]),
    section('Changes', [
      'If we change this policy in a way that matters, we will say so on this page before the change takes effect.',
    ]),
    section('Contact', ['Questions or requests: hello@snowlightmap.com.']),
  ],
});
