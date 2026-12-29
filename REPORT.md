# The front page answers (side/front-answer)

**Piece 1, the front page answers: READY.** Commit `d2e07e5ecc2b772816bdb0960838ea657c941cc1`, one commit on `side/ai-readers` (ce10332). GitHub's checks: green (19 passed; the two "deploy" jobs and one "build" do not run on this branch).
**Piece 2, /snow-day-chance/: READY.** Commit `2d47b0a6cee315b2a57d637abf77bf6766d93b85`, on top of piece 1. GitHub's checks: green (19 passed; "deploy" and "build" do not run on this branch). For the owner to see before it goes live: pictures 8 to 11.

## The words, piece 1 (made-up places; the build and the running map write them with the same code)
- Heading: "Is your school closed today or tomorrow?" Main heading of the page: "Snowlight: School closings and snow day chances" (the second half is for a screen reader).
- Long break, 1 to 3 posted: "Tue, Dec 29, 2026, 10:35 AM EST. Closed today: Fern Hollow Academy, Easton, Kansas. Every other school and district, in every state on the map: no closing, delay or remote day posted for today. Snow day chance for every school: none during winter break. The next one comes Sun, Jan 3, 2027."
- Storm: "Tue, Dec 8, 2026, 6:35 AM EST. Closings or delays are posted for today in 3 states: Pennsylvania (41), New York (12) and Ohio (3). More can come in these 3 and in Vermont and Maine: open the state's page. Every school in every other state on the map: no closing, delay or remote day posted for today, snow day chance 5% or less."
- No closing yet, a storm coming: "No closings or delays are posted yet for today or tomorrow (Wed, Dec 9). The snow day chance is over 5% in 2 states: Vermont (up to 60%) and Maine (up to 12%): open the state's page. Every school in every other state on the map: ..."
- Over 12 states: the first 12, "and 9 more", then "For any other state, open its page." Nothing is said of the other states then.
- Chances not known (the small file is old or gone): counts, then "More can come. Open your state's page." No chance and no word on other states.
- /schools/ opens with the same sentences, by date ("Closed Tue, Dec 29: ...").
- State page: "35 districts closed and 6 delayed Tue, Dec 8, posted by 6:35 AM EST. A district counts when at least half of its schools have it." "Nothing posted so far for the other schools and districts in Pennsylvania. More can be posted at any time." "Highest snow day chance in Pennsylvania: 80% Wed, Dec 9, in Linden Creek." In a break: "Most schools are on winter break. Snow day chances are back Sunday, Jan 3."
- Titles and headings: "School closings and delays in Kansas today and tomorrow | Snowlight", "School closings and delays near you, by state | Snowlight".

## Where a person meets them
A screen reader reads them after the map. The menu shows the answer at its foot. A keyboard on one of its links brings them into sight. With scripts off they are under the still map. In Flights and on a past day they are gone.

## Numbers
| | Before | After |
|---|---|---|
| Words a "Googlebot smartphone" browser has on the front page after scripts, quiet day / storm | 13 / 14 | 119 / 132 |
| Words a reader without scripts has there, quiet day / storm | 157 / 157 | 223 / 235 |
| Front page compressed (limit 16,000), made-up quiet day / storm | 15,902 / 15,902 | 15,508 / 15,532 |
| The same, full-size worst storm (16 states closed, 44 with a chance) | - | 15,940, measured before 135 bytes more were saved |
| Whole site (guard 950 MB): full-size quiet day / worst storm | - | 788 MB / 870 MB |
Room came from moving the styles only a running map or an open menu needs into their own code.

## Proven
- The map looks the same, phone and desktop, quiet and storm: the only pixels that differ are the pulsing "Live" dot and that line fading in.
- `sw.js` is byte for byte the same in two full builds with other sentences, and a test builds twice to hold it.
- Offline: a returning visitor's kept page drops the sentences before anything is drawn once they are over 90 minutes old; the running map does the same (browser test and unit tests).
- `/?school=<id>` names the school's page as its main address after scripts, never the front page; `/` names itself in the served HTML.
- The locked page has none of it. A preview, which has no school pages, has the section without the answer.
- Unit tests 5,557 passed (13 skipped, as before). Type checks, lint, lint:copy (343), format:check pass. Browser tests: every desktop and phone part passes, here in parts and on GitHub.

## Decided
- "May" is refused by the copy lint, so "More can be posted at any time." It is also true in the evening, where "this morning" is not.
- "Every other state: nothing posted" needs a chance of 5% or less there too, for today and the next school day.
- The map does not read the 577 kB chances file for this: a small file the build writes (`/pages/now.json`) has each state's highest chance. It is asked for every 10 minutes and is good for 90.
- A district counts once, when at least half its schools have it; the state page says so.
- State pages and /schools/ give dates, not "today", as those pages always have. No links inside their sentences: the rows below have them, big enough for a finger.
- A low chance (5% or less) names no district.
- Tests changed on purpose, never loosened: those that list every heading of the menu, the main heading's words, or every word on the page. Each now names the new words exactly.

## Piece 2: what the page is
- Heading and title: "Snow day chance for tomorrow, by school and ZIP code" (the title adds "| Snowlight"). To change both: `HEADING` in `web/src/copy-snow-day.ts`, one line.
- Break: "Snow day chance for every school: none during winter break. The next one comes Sun, Jan 3, 2027."
- Storm: "Snow day chance for Wed, Dec 9: over 5% in 5 states. The highest is 80%, in Linden Creek, Pennsylvania. In every other state on the map, it is 5% or less." In the morning, today's chance follows in a second sentence.
- Quiet school day: "Snow day chance for Wed, Dec 9: 5% or less for every school on the map." Nothing readable at the build: "The newest chances are on the live map."
- Then: the box; the ten highest states with three districts each and links; other states as rows ("Already posted" where all have); how the chance is made; when to look; what it can't know.
- Links to it: the front page's words, /schools/, each state page, /about/. It is in the sitemap and llms.txt. School pages do not have it, for the bytes.

## Piece 2: numbers and proof
- The page: plain HTML, no script but its data block; the same words for every reader, Google with or without scripts: 319 words in a break, 438 on a storm evening. 4 to 6 kB.
- The front page with the new line: 133 / 146 words after scripts (quiet / storm), 237 / 249 without. Compressed 15,673 / 15,698, full-size worst storm **15,848** of 16,000. Whole site in that storm: 870 MB of 950.
- Fits 320, 393 and 1280 wide, every link and the box 44 px high (browser test). The box: two finds listed for a made-up typing, the address back to `/`, and no request holds what was typed (browser tests).
- `sw.js` is the same in builds with other sentences. The locked site has no such page (browser test).
- On the final code: unit 5,567 passed (13 skipped, as before), lint:copy 343, type checks, lint, format:check. Browser: desktop 51 + 232 + 190 + 132 + 91, phone 226, none failed. Not run here: `real-data.spec.ts`, `test_preview_workflow.py` (GitHub runs it).

## Piece 2: decided
- **No number for how often it was right.** The docs' numbers compare versions of the model; none is a plain public track record. A test holds that the page has no such number.
- **The box needs scripts.** A static host cannot search. The words typed go after the `#` of the address, which no browser sends, so a ZIP code stays on the device as on the map. With scripts off the box sends nothing and opens the front page, which says how to find a school; the state links work.
- State pages link to it with a row, not in the foot: a fifth link there would wrap on a phone.
- The heading says "tomorrow", every line under it has the date. No lastmod in the sitemap: it moves with every forecast.
- The tests that list every page or link now name the new one exactly; none was loosened.

## Not proven
- No session tool here could message the lead: this branch is the only notice.
- `preview.yml` names the pages a locked build must not have, and not the new one: the step that writes it also writes /about/, which is named. You can add it.
- Whether Google shows the words: it has them, the rest is Google's.
- A reader that runs no script finds the front page's main address at `/?school=` too: a static host serves one file for both. Google runs scripts.
- `e2e/real-data.spec.ts` needs the pipeline's own outputs and was skipped here.
- No real iPhone or real screen reader: Chromium's accessibility tree only.

## The way back
Piece 2 alone: `git revert 2d47b0a6cee315b2a57d637abf77bf6766d93b85`. Piece 1: revert piece 2 first (it stands on it), then `git revert d2e07e5ecc2b772816bdb0960838ea657c941cc1`. No data, server or setting changed.

## Pictures (made-up places)
1 map, phone, before and after. 2 map, desktop, before and after. 3 menu, phone: before, quiet, storm. 4 /schools/ and a state page, phone: storm before and after, then a quiet day. 5 scripts off, desktop. 6 menu, desktop, storm. 7 /schools/, desktop, storm. 8 the new page, phone: break and storm evening. 9 the new page, desktop, break. 10 the same, storm evening. 11 phone: the map after "Find it", and /schools/ with the new row.
