# One address, one page: READY

One goal is only partly met: the words come much sooner, but the live answer and the map come 0.1 to 0.4 s later than today (numbers below).

Branch `side/one-address`, final commit `a2009d5103f9c0b9c789cf56ea4aabb7a9c9196d`, on top of `1655e35` (the live branch's own head when I looked: nothing to merge).

## What is true now
Each of the 136,438 school and district pages is the same bytes and the same script for everybody. No test of who is there, no redirect. The page's words show first, then the live map opens in the same place, at the same address.

## How it works
1. The page names one small script (`src/pages/takeover-start.ts`, 7.0 kB, 3.0 kB gzipped). It asks at once for the school's answer, the app's first files and a second script (`takeover.ts`, 51 kB, 16.5 kB gzipped).
2. The second script puts the map's page together out of sight and starts the app. When the panel says its answer, the two change places in one step.
3. The page's text goes to the panel's last row, "Text version". It is a visible row anyone can open, folded at first. It is not hidden text, but it is folded.
4. No scripts, no WebGL 2, a lost file: the text stays, in good order. A lost file after a new release: the page loads again, once.
5. `tools/page-takeover.ts` makes both scripts from the built `index.html`. A part it does not know stops the build.
6. In the app, opening a place puts its page's address in the bar. Share, the copied link and `/post` give the same. The map's view is kept with the browser's history entry, not in the address. Closing goes to `/`.
7. Old `/?school=` and `/?district=` links become the plain address once the panel knows the place. Until then there is no canonical.

**The other way I weighed:** fetch `/` and write it over the page. Less code, but it wipes the text, costs one more trip to the server, and a search engine's renderer may not follow it.

## Pictures (made-up storm; plain directory name)
Phone is a slow phone: 0.5 s, 2 s, 5 s, done. Top row before, bottom row after.
![phone](phone.jpg)
![desktop](desktop.jpg)
At 0.5 s the slow phone is still white, before and after. The grey box covers the real status of the day the page was built; the 66% is made up.

## Numbers (slow phone, five runs, middle and worst, seconds)
| Visit | | words | answer | map with school | near |
|---|---|---|---|---|---|
| page, first visit | before | - | 2.3 (2.4) | 6.6 (6.6) | 8.2 (8.4) |
| | after | **0.8 (0.9)** | 2.4 (2.5) | 6.6 (6.7) | 8.3 (8.4) |
| page, been here before | before | - | 0.9 (0.9) | 3.3 (3.5) | 5.1 (5.2) |
| | after | **0.5 (0.5)** | 1.1 (1.2) | 3.7 (4.2) | 5.5 (5.9) |
| `/?school=` | before | - | 2.0 (2.0) | 6.3 | 7.8 (8.0) |
| | after | - | 2.1 (2.2) | 6.5 (6.7) | 8.2 (8.6) |
| `/?district=` | before | - | 2.2 (2.3) | 7.3 | 8.7 (9.2) |
| | after | - | 2.4 (2.6) | 7.4 (7.7) | 9.1 (9.2) |
| `/?school=` again | before | - | 0.8 (0.8) | 3.1 | 4.8 |
| | after | - | 0.7 (0.9) | 3.3 (3.3) | 4.9 (5.1) |

**Speed goal: met for the words, not for everything.** The live answer and the map are level or 0.1 to 0.4 s later than before. The jump saved is paid back by building the map's page and changing over. The clearest loss is the returning visitor's map (+0.4 s). The `/?school=`, `/?district=` and "again" rows compare runs taken hours apart, so 0.1 to 0.2 s there may be the machine. The first two pairs were run close together.

| Whole site, real data | before | after |
|---|---|---|
| bytes | 871,652,092 | 845,954,868 (-25.7 MB) |
| worst made-up storm | 1007.0 MB, 864.4 MB once "Near here" is dropped | 981.2 MB, then 838.7 MB (measured before the script was split in two; that adds one small file) |

Preview picture: `og:image` alone, 78 B a page, 10.6 MB in all (counted above). `twitter:card` would add 7.3 MB and only makes the picture larger on X. Apps take title and description from the page itself.

## What I decided
- **No page of its own** (a district with no school listed, or of the Bureau of Indian Education): keeps `?district=<id>`, names no canonical.
- A district address with an old name: 404 page, then `/?district=<id>`, then its own page.
- A pinned school on a plain visit to `/`: the bar shows that school's page.
- A kept Flights mode, or `?mode=` in the link, does not apply on a school's page: it always opens on Schools. The choice stays kept.
- Notifications and the API still send `?school=<id>`; it becomes the plain address. `utm_` parts of a link stay in the bar.
- The two scripts and the pages' style sheet are now kept by the service worker (21 kB more). Offline, a page's address opens the app on that school.
- Titles and descriptions of the pages are untouched. The lock and builds with a base path have no pages, so they keep the addresses by id.

## Other tests of the browser's name
- `tools/get-redirect.ts`: iPhone Safari, bare front page only. Left as told. An engine that does not call itself iPhone Safari stays on the front page.
- `src/account/notify.ts` (install guide on iOS) and `Diagnostics.svelte` (shows it): neither changes a page's content or address.
- `navigator.webdriver` only opens hooks for tests, in the map and theme code.

## Checks
- GitHub, final commit: every check that runs on a side branch is green (`deploy` and `build` are skipped there).
- Here: 5,510 unit tests, 343 copy tests, types, lint, build, all four Lighthouse sets, and every browser test in parts, 868 passed; the rest skip themselves, as before. `format:check` is clean but for five generated, git-ignored data files in `.live` and `.pages`.
- `e2e/school-pages.spec.ts` holds the proof: same bytes and same words for a computer, a phone, Googlebot smartphone, a driven browser, no WebGL and no scripts, and no request to `?school=`. Also back, forward, reload, share, close, Flights, a pinned school, a ZIP link, `/?near`, offline. There, "another school" is opened by its id; picking one from the search is in `app.spec.ts`.
- `e2e/pwa.spec.ts` lists exactly what is kept offline. I added the three new files to that list.
- GitHub's first run failed one test, `legal.spec.ts`, which this change does not touch: `read ECONNRESET`. The test's local server closes a connection after 6 s idle, and a busy machine can meet that with a request already sent. I made the same error happen 4 times in 4. The test now asks its own server once more (0 in 4). `get.spec.ts` forwards the same way and has the same fix. Other tests that call `route.fetch()` could still meet it.
- After the last timings only `takeover.ts`'s way of adding three style rules, a lint fix and tests changed; I did not time it again.
- A build with no pages (locked, or no data) now prints two harmless "glob pattern" warnings.

## Not proven
- Real phones, real in-app browsers and a real texted preview: only Chromium here. Safari and Firefox not run.
- What Google does with it. `scripts/crawler-view.mjs` read the right title, description and canonical in all three of its modes.
- Returning visitors whose app copy is older than the release may see the app's black waiting page for a moment, as today.

## What search engines will see on the first day
The served text, titles, descriptions and canonicals are as before; the head loses the redirect and gains `og:image`. No lastmod moves for it. The rendered page now has the map's panel around the same words, with the text folded in it. `/?school=` addresses they kept will name the plain page as canonical, so those should fold into it as they are crawled again; that takes weeks, not a day, and I cannot promise the pace.

## The way back
Revert the commits of this branch and release. The old pages and their redirect return. Plain addresses shared meanwhile keep working, since the pages exist either way.
