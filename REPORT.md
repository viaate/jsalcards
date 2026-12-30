READY: with the five commits on `side/one-address-check` (head `7133871b6`). As delivered (`84f583db9`) it was not: I proved six faults, two of which named the front page for a school's page. All six are mended, each with a test. The design itself is right for search.

GitHub: all 18 checks are green on the last push. It changed only two apostrophes in the docs, so "words watch" did not run there; that was green on the push before (`98f3f90`), which holds all the code. Two of three check pushes were used. `build` and `deploy` are skipped on a side branch.

## Is the design right for search?
Yes. Everyone gets the same bytes, nobody is told apart by name, nobody is redirected, and the page names itself in its HTML. That is what Google asks for:
- "The best way to set the canonical URL is to use HTML", and scripts must keep "the same value as the original HTML". If that cannot be done, "leave it out of the original HTML" (developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).
- "Googlebot doesn't support WebGL" (…/javascript/fix-search-javascript). So Google should get the page as served, with all its words.
- Cloaking is "presenting different content to users and search engines" (…/essentials/spam-policies). In the four states nobody gets a different page. **The other states still let crawlers stay by user agent while people are sent on.** That is older than this change, and it is the best reason to widen the list once the four look good.

## What I tried
Real directory (118,364 schools, 18,227 districts), local server, Chromium. "Old" is `side/jan2-s2`.

| Tried | Came out |
|---|---|
| 20 pages: public, private, district, one-school district, same names; NC, OH, TN, AL, KS. Each as Google's phone with and without WebGL, as a plain browser, without scripts | All 200. Title, description, one own canonical and structured data are kept in all. No WebGL or no scripts: 0 words lost. With the map: only the 6 or 7 dated lines go, and the panel says those live. KS as today |
| Nine scripts lost, or 8 s late, one at a time | As delivered: fault 1. Now always its own canonical; the text stays or the map comes |
| `/?school=`, `/?district=` in NC and KS; private school; with scripts, without WebGL | End with the school's own page as canonical in under 1 s, in every state. Before that: none. See fault 2 |
| The same without scripts | No canonical and no school's words: one file serves every query, so this cannot name the school |
| `/?at=`, `/?utm_source=`; unknown school | Canonical `/`; none for the unknown one |
| iPhone Safari name | School and district pages stay, `/` goes to getsnowlight.com, `/?school=` stays: all as today. **A school's page should not send people there**: the person asked for one school |
| Search inside the map, NC to KS to AL and back, back, forward, reload, new tab, closing | Right address, title and canonical each time. No page errors |
| Offline, by the kept copy | NC opens at its own address, KS at `/?school=`. See fault 3 |
| 320 px, doubled text, zoomed desktop, reduced motion | Nothing scrolls sideways |
| Dark and light setting | The same dark look in both. Lowest contrast of the page's words is 7.9 to 1 |
| Screen reader order (accessibility tree, no real reader) | Panel with name and day first, then the page's text with its own heading. The name is heard twice |
| Storm: open to closed, closed to cleared, live files lost, yesterday's page | See faults 4 and 5, and "Not mended" |
| List of states: emptied, `'all'`, one added | See "The way back" |
| 26 small breaks put into the code, one at a time | The unit tests caught all 26 |

## Faults found and mended
1. **A school's page called itself the front page.** See it: block `assets/url-store-*.js`, open an NC school. Canonical became `/` and the front page's words came in, for good; if the file was over 2 s late, until it came. Mended in `web/src/app/page-link.ts`.
2. **Every `/?school=` and `/?district=` link named the front page in its HTML**, in all states, and a script then changed it. Google says not to do that. **The live site does it today.** Now the HTML names none and a script adds the front page's own at `/`. Commit `cfda26a`. It touches the front page for everybody, so look at it on its own.
3. **Offline, a school's page named the front page for a moment.** Same commit.
4. **Old answers stood beside new ones.** Under the live panel, the page's lists kept "Closed Wed, Dec 30" or "Nothing posted for these districts" from when the page was built. They now go. Commit `0c5f4d9`.
5. **The panel's "nothing posted" had no time**, and could come from a file hours old or made for another directory. It now ends with "Updated 6:42 AM" and keeps the page's own rule: same directory, at most 90 minutes old. Same commit.
6. **The way back broke tests.** Emptying the list, or adding a state, failed unit tests that pinned the four, in a hurry when nobody has time. They now go by the list. Commit `98f3f90`.

## The way back
One line: empty `ONE_ADDRESS_STATES` in `web/src/one-address.ts`. I built that:
- `oneAddress` 0, `sentOn` 136,591. Plain addresses shared meanwhile open the right school or district, at `/?school=` or `/?district=`.
- Someone who comes back with the four-state site kept in the browser gets one more visit the new way, then the old way. Switching on again works too. No loop, no error.
- `'all'` builds as well: 136,591 pages, 862 MB.

## Speed and size
The harness's own school is in Kansas, so "new" is my branch with Kansas on. Slow phone, five runs each, old and new in turn, middle (worst), seconds:

| Visit | | words | answer | map with school | near |
|---|---|---|---|---|---|
| page, first visit | old | - | 2.2 (2.3) | 6.5 (6.6) | 8.0 (8.1) |
| | new | **0.8 (0.9)** | 2.2 (2.3) | 6.5 (6.5) | 8.0 (8.1) |
| page, been here before | old | - | 0.8 (0.8) | 3.3 (3.5) | 4.8 (5.1) |
| | new | - | 0.8 (0.9) | 3.2 (3.4) | 4.8 (5.0) |
| `/?school=`, first | old | - | 1.9 (1.9) | 6.2 (6.4) | 7.6 (8.0) |
| | new | - | 1.9 (1.9) | 6.3 (6.3) | 7.8 (7.8) |
| `/?district=`, first | old | - | 2.1 (2.1) | 7.3 (7.5) | 8.6 (8.8) |
| | new | - | 2.1 (2.1) | 7.3 (7.3) | 8.7 (8.7) |
| front page | old | - | - | 4.2 (4.3) | 4.3 (4.4) |
| | new | - | - | 4.3 (4.4) | 4.4 (4.5) |

A first visit to the front page or a `/?school=` link loads about 23 kB and 2 files more, so its last byte comes 0.6 to 0.7 s later, long after the map is in use. Nothing a person waits for moved by more than 0.2 s.
First script: 28,638 bytes gzipped (limit 28,820). Front page: 15,372 (limit 16,000). Whole site: 885 MB (old 887; guard 950).

## Not mended
- **Live files lost on a storm morning:** the page says "Closed", with its time; then the panel comes and says nothing of the day. `/?school=` does the same today. A later fix: keep the page's dated line until the panel has an answer.
- **A browser without WebGL 2, on a district's page in the four states:** the text is never refreshed, so it keeps the built answer with its date and time. A school's page is refreshed, though not its list of districts near by. Today such a person gets the live panel.
- `<school page>?privacy` names `/?privacy` as its canonical. It shows that page, so I left it.
- Closing a school's panel and then going back leaves the site, as today.

## Not checked
- What Google really does; real iPhones, Safari, Firefox, in-app browsers, a real texted preview, a real screen reader.
- Desktop timings; a returning visit to `/?school=`; timings with only the four states on.
- Here I ran the whole unit suite, types, lint, copy lint and `school-pages.spec.ts` (desktop). The unit suite ran before the last two commits, which change only tests and docs. The other browser sets, Lighthouse, API and pipeline tests ran only on GitHub.
- Built and live words were set against each other with made-up closings, not in a real storm.

## Go-live day
1. Take `side/one-address-check`, not `side/one-address-four`. It sits on top of it.
2. Do it on a quiet day, not on a storm morning.
3. In the deploy log, `oneAddress` should be about 13,400 and `sentOn` about 123,000.
4. Have the one-line way back ready before you start.

## First hour
1. Read these through a pipe: an NC school's page has one canonical, its own. `/?school=<id>` has none. `/` has none in its HTML.
2. In a browser, `/` ends with canonical `/`, and `/?school=<id>` with the school's own page.
3. Open one school and one district in each of the four states and one elsewhere, on a phone and a computer. Four states: the address stays. Elsewhere: `/?school=`.
4. On a real iPhone: a school's page stays, the front page goes to getsnowlight.com.
5. Open a school with nothing posted: the panel's sentence ends with a fresh "Updated" time.
6. Search Console, URL Inspection, live test: one school and one district per state, and the front page. The words must be in the rendered page and the canonical must be its own. If a school's page names `/`, or its words are missing, empty the list.
7. Then watch "Duplicate, Google chose different canonical" and "Soft 404" for two weeks before adding a state.
