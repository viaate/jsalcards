/**
 * The iPhone app's privacy policy (ui/LegalPage.svelte at ?app-privacy): what the app keeps, what it
 * asks for and who sees that. The site's own policy (?privacy, copy-legal.ts) speaks of accounts,
 * a login the app does not have, so the app's Settings and its page in the App Store link here. It loads with the page that shows it, never with the page's first script. `npm run lint:copy`
 * reads it as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * PENDING OWNER: the words. The address is the one the site's own policy gives;
 * app/tests/support.test.ts holds them equal. What it says of the app is held to the app's code by
 * reading: ios/README.md, "The rules". What it says our server keeps, for how long and for how many
 * is held to api/src/phones.ts, api/src/friends.ts and pipeline/snowlight/notify by the same test. A
 * change to what the app keeps, asks for or sends changes this page first.
 *
 * Alerts and friends are built and switched off (docs/accounts.md, Phones and friends). So the page
 * tells of them as what the app does once a person turns them on: true before the switches and after.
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

/** A section of paragraphs, and lists of short items. */
const section = (heading: string, blocks: readonly (string | readonly string[])[]) => ({
  heading,
  blocks: blocks.map((block) =>
    typeof block === 'string' ? { p: block } : { list: block.map((text) => ({ text })) },
  ),
});

export const appPrivacyCopy: LegalDocument = /* @__PURE__ */ deepFreeze({
  title: 'Privacy policy',
  blocks: [
    {
      p: 'This page is about the Snowlight iPhone app. The app has no accounts, no ads and no tracking. We keep nothing about you unless you turn on alerts, play with friends or write to us.',
    },
  ],
  sections: [
    section('What stays on your iPhone', [
      'Your schools, your recent searches, your picks and your settings are kept on your iPhone. Some of them go to our server too, but only if you turn on alerts or play with friends. The next two parts say which.',
      'If you add a picture of your own to a saved school, it stays on your iPhone. The app never sends it, and we never see it.',
      'To remove what is on your iPhone, delete the app. A backup of your iPhone can still hold it.',
      'If you used alerts or friends, your iPhone can still hold a key for each after that. If you install the app again, it deletes them first.',
    ]),
    section('If you turn on alerts', [
      'You need no name and no account. Our server keeps these for your iPhone:',
      [
        'The address your iPhone gets for alerts, and one more for the storm card on the Lock Screen if you want it',
        'Up to 5 saved schools',
        'Which alerts you want, and your quiet hours',
        'The day alerts were turned on, and the last day the app checked in',
        'A short log of the newest alerts, so we do not send one twice, and of tries that failed',
        'A scrambled key, so only your iPhone can change all this',
      ],
      'Cloudflare runs our server. GitHub runs the job that sends the alerts. Apple brings them to your iPhone, so it sees the words of each alert and the name of the school.',
      'Turn alerts off in the app, and we delete all of this at once. If you just delete the app, we delete it when we learn that the app is gone, or 90 days after the app last checked in.',
    ]),
    section('If you play with friends', [
      'Call it is the game in the app. If you play it alone, nothing about it is sent to us. If you make a group or join one, our server keeps these for you:',
      [
        'The name you type or pick, and a color',
        'Your newest pick, and if you have looked at the others’ picks',
        'Your streak, your flakes, and how many of your picks were right',
        'The day you joined, and the last day the app checked in',
        'A scrambled key, so only your iPhone can change your part',
      ],
      'The name can be a nickname. Our server checks it for bad words first, and does not keep a name it turns down.',
      'The others in your group, 9 at most, see your name, your color, your streak, your flakes and how many picks were right. They can see your pick once they have made their own, or from 9 PM.',
      'Of the group we keep its time zone, the day it was made and, for about a week, a scrambled form of its invite code.',
      'We never get your school from this game. But the link you send to a friend says which school it is, so send it only to people you know. Our invite page reads that link on your friend’s device and does not send it to us.',
      'Leave the group in the app, and we delete your name and the rest at once. If you do not, we delete it all 60 days after the app last checked in, and every group ends on June 30.',
      'Deleting the app does not take you out of a group at once. Leave the group first. If the app is already gone, ask the friend who made the group to remove you.',
      'If somebody is removed, we keep a scrambled code until the group ends, so that person cannot come back in. If we are the ones who remove somebody or change a name, we also note when, with a short code and no name.',
    ]),
    section('Your age', [
      'Alerts and playing with friends are for people 13 and older. The app asks your iPhone first, and then you if your iPhone does not say. It keeps only a yes or a no, on your iPhone, and never sends it to us.',
    ]),
    section('How long copies last', [
      'Our database can be set back by up to 7 days. So a copy of what we delete can last 7 days more.',
    ]),
    section('Your location', [
      'The app asks where you are only after you tap to use your location, and only with your permission. Your iPhone uses it to find the schools near you. The app does not keep it and never sends it.',
      'You can type a school, city or ZIP code instead. The search runs on your iPhone.',
    ]),
    section('Who sees what the app asks for', [
      'The app reads public files from three companies. GitHub hosts the closings, the chances and the list of schools. Cloudflare hands out the same files where that way is blocked. OpenFreeMap hosts the street map.',
      'If the app shows the weather at your school, it takes that from a public file too. The file is the same for everyone, so it does not show which school is yours.',
      'Like any website, each of them sees the internet address your iPhone connects from and which file it asks for.',
      'The details of schools come in files of 256 schools each. How easily a school closes comes in a file for a small group of districts. The widgets and a live update in a text read files by themselves too, and one of those has the chances for a small group of districts.',
      'So the files asked for can show about which school you look at, and sometimes exactly which one.',
      'The map comes in small squares, so the company that hosts it sees which part of the map you look at.',
      'We keep no list of this, and we do not use it to find out who you are.',
      'Alerts and friends use our own server. It sees your internet address too. We use it only to stop anyone from asking too often, and keep a scrambled form of it for up to 2 days.',
    ]),
    section('When you leave the app', [
      'If you share a school, the text and the picture go only where you send them. If you call a school, your iPhone makes the call.',
      'A link to our website opens in your browser. The website has its own privacy policy, at snowlightmap.com/?privacy.',
    ]),
    section('Apple', [
      'Apple gives you the app, and its own privacy policy covers that. Apple can show us how many people have the app, and reports of crashes if you let your iPhone share them.',
      'TestFlight is for testers. If you send feedback there, we get it, and it can hold your email address. We use it only to fix the app and to answer you.',
    ]),
    section('If you write to us', [
      'We see your email address and what you wrote. We use them only to answer you, and we delete them if you ask.',
      'If you report somebody in a group, the email has a short code and no name. With the code we can look up the names in that group.',
    ]),
    section('Changes', [
      'If we change this policy in a way that matters, we will say so on this page before the change takes effect.',
    ]),
    section('Contact', ['Questions or requests: hello@snowlightmap.com.']),
  ],
});
