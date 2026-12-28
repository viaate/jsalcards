/**
 * The words of the invite page (join.html, built by vite.join.config.ts to /join/): what a link to a
 * group of friends in the iPhone app opens where the app does not catch it. The page fills them in
 * from here (tools/html-copy.ts, under %copy.join.…%), so the map carries none of them.
 * `npm run lint:copy` reads this file as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * PENDING OWNER: the words. They hold with and without a page in the App Store
 * (VITE_APP_STORE_URL), and before and after the friends' part of the server is switched on.
 */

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

export const joinCopy = /* @__PURE__ */ deepFreeze({
  title: 'Play with a friend',
  heading: 'A friend wants you to play.',
  /** What the game is, for somebody who never saw the app. */
  game: 'Call it is the snow day game in the Snowlight app. The evening before a school day, you pick closed or open.',
  open: 'Open in Snowlight',
  noApp: 'No app yet? Get it, then tap the link again.',
  /** The way to the App Store, only in a build that knows the app's page there. */
  store: 'Get the app',
  /** On a computer or another kind of phone, in the button's place. */
  elsewhere: 'The app is for iPhone. Open this link there.',
  /** A link that lost its end on the way, or has none. */
  broken: 'This link is missing a part. Ask your friend to send it again.',
  /** With scripts turned off the page can't read the link. */
  noScript: 'Your browser has scripts turned off. Turn them on, then tap the link again.',
  age: 'Playing with friends is for people 13 and older.',
  privacy: 'What the app keeps',
});
