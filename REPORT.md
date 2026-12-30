# One address in four states: READY

Branch `side/one-address-four`, commit `84f583db939a24d6cd13447e1ab8e023336fdcf1`: a2009d510 joined into `side/jan2-s2` (2129e59ff). GitHub: all 20 checks that run on a side branch are green; `build` and `deploy` are skipped there.

## What a person and a crawler get
| | North Carolina, Tennessee, Alabama, Ohio (13,411 pages) | Every other state (123,027 pages) |
|---|---|---|
| Person | The page's words at once, then the live map over them, at the same address. | As today: sent on to `/?school=` or `/?district=`. |
| Crawler, scripts on, no WebGL | The page as served, all its words. 4 requests, 7 kB. | As today. 6 requests, 758 kB (the live files). |
| Crawler, scripts on, WebGL | Map and panel, with the page's words unfolded at the panel's foot. 250 to 340 requests, 4 to 6 MB. | As today. |
| No scripts | The page as served. 3 requests, 4 kB. | The same. |
| Browser that can't draw the map | The page stays, and its status is kept up. | As today. |
| Share, copied link, `/post` | The page's plain address. | As today. |
| Old `/?school=`, `/?district=` link | Opens as ever, then the bar shows the plain address. | Stays. |

Only the dated lines (status, chance, "Page built") give way to the panel's live ones, so two times never contradict each other. When nothing is posted, the panel now says so in the page's own sentence. Title, description and canonical are the same before and after the scripts, exactly one canonical each. The structured data is unchanged. The new kind also names a preview picture (`og:image`); apps take title and text from the page itself.

## Pictures (made-up school, phone)
Before, after, and after in a browser that can't draw the map:
![phone](phone.jpg)
The foot of the panel, before and after. The page's words are new there, not folded:
![foot](foot.jpg)

## Numbers
**Outside the four states nothing changed.** I built both and compared every file: 106,492 school pages, 16,580 district pages and 28,500 lists and id files are byte for byte the base's. So are the sitemaps and the four states' own lists.

Slow phone, five runs each, old and new in turn, middle (worst), seconds:
| Visit | | words | answer | map with school | near |
|---|---|---|---|---|---|
| page, first visit | old | - | 2.3 (2.3) | 6.5 (6.7) | 8.2 (8.2) |
| | new | **0.8 (0.9)** | 2.3 (2.4) | 6.6 (6.7) | 8.2 (8.3) |
| page, been here before | old | - | 1.0 (1.0) | 3.6 (3.6) | 5.2 (5.3) |
| | new | - | 1.0 (1.1) | 3.5 (3.7) | 5.1 (5.5) |
| `/?school=` again | old | - | 0.8 (0.9) | 3.3 (3.5) | 5.0 (5.5) |
| | new | - | 0.8 (0.8) | 3.3 (3.6) | 5.0 (5.3) |
| `/?school=` first | old | - | 2.0 (2.2) | 6.4 (6.4) | 8.0 (8.1) |
| | new | - | 2.0 (2.1) | 6.3 (6.4) | 7.8 (8.0) |
| `/?district=` first | old | - | 2.2 (2.4) | 7.4 (7.4) | 8.7 (8.9) |
| | new | - | 2.2 (2.3) | 7.4 (7.4) | 8.8 (8.8) |

**The lost 0.4 s is back.** It went into laying the text out first for people who already have the map's files, and into the "can it draw" test. They now get the map's page at once, and the test runs while their files load. So a returning visitor sees no text first. The harness's school is in Kansas, so I timed a build with Kansas switched on too.

Limits: front page's first script 28,632 bytes gzipped (base 28,646; nothing added). The school pages' small script is untouched. Whole site 839.4 MB (base 841.9), under the guard. As on the base, that is after the build dropped "Near here" to fit the storm data.

## The join: what each side wanted (nothing of the base is lost)
- `index.html`: base: the words section, `#find=`, the front page's own canonical. Branch: a school's page is always Schools. Both kept.
- `boot.ts`, `words.ts`, `MenuPanel`, `page-link.ts`: base: words step aside in replay, "how easily it closes". Branch: address, title and canonical follow the panel. Both kept; the front page's words stay out of a school's page until its panel closes.
- `DetailPanel`, `DistrictPanel`: base: the habit card. Branch: tab names, the page's text. Both kept.
- `render.ts`, `build.ts`, `school-pages*.ts`: base: state answers, snow day page, finder, change record. Branch: new page form. Both kept, chosen by state.
- 404 for a district's old name: the base's finder does it, so I dropped the branch's.
- `docs/live.md`, `docs/school-pages.md` and the tests: base's text and tests kept, the new kind added.

## What I decided
- Share gives the page address only in the four states. Elsewhere it would add a redirect and lose the preview picture.
- Offline, a page address opens the map in any state.
- `llms.txt` still shows the `/?school=<id>` pattern: it is for all states and works. The API, notifications and the iPhone app also still send it; in the four states it turns into the plain address.
- The district's list of schools stands twice (panel buttons, page links): crawlers need the links.
- `scripts/crawler-view.mjs` now opens both kinds.

## Checks
- Here: 5,802 unit tests, 344 copy tests, types, lint, format, every browser set in parts (898 passed; the rest skip themselves). Not run here: Lighthouse, and the API and pipeline tests, which this does not touch; GitHub ran them.
- On the old code, 24 of the changed unit tests and 6 browser tests fail, as they should.
- `app.spec.ts` builds with Missouri switched on, `school-pages.spec.ts` with Kansas. Tests only.
- Hard cases tried in Chromium, all end on the right page: back, forward, reload at four moments, seven lost scripts, offline, pinned school, search in and out of the four states, Flights, phone turned sideways, Facebook, Instagram and TikTok browser names, a browser without `at()` and `structuredClone` (keeps the text), a very slow line (words 2.2 s, panel 14 s), a release between two clicks.
- **Found and fixed:** when the address script was lost, the page called itself the front page. It has a test now.
- One slip: a test script of mine read one public page from the live site instead of my copy, once. Nothing was saved.

## What I could not check
- Real phones, Safari, Firefox, real in-app browsers, a real texted preview.
- What Google really does. I imitated its crawler; if it draws WebGL it gets the map too, which is heavy.
- If a page kept in a browser is older than a release and its first script is gone, the text stays without the map until it is loaded again. It has a "Live map" link.
- After the timings I changed only what happens when a script is lost; not timed again.

## More states, and the way back
- More: add the state to `ONE_ADDRESS_STATES` in `web/src/one-address.ts`; `'all'` is every state. The build log says `oneAddress` and `sentOn`.
- Back: empty that list, or revert this merge, and release. Plain addresses shared meanwhile keep working.

## Search Console, first two weeks
1. URL Inspection, live test, one school and one district in each of the four states: the words are in the rendered page, and Google's canonical is the page's own address.
2. Pages report, by state folder: "Page with redirect", "Soft 404" and "Duplicate, Google chose different canonical" should not grow in the four states.
3. Performance, filter `/schools/nc/` and so on against states left alone: clicks and position, week on week.
4. Crawl stats: response time, and requests for scripts. A jump there means Google draws the map.
5. Add no more states until 1 and 2 look right for two weeks. Sinking pages in the four states only: go back.
