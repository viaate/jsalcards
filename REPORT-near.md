# Report: school closings near me (side/near)

## State

| Branch | Head | What it is | GitHub checks |
| --- | --- | --- | --- |
| `side/near` | `32c1aeefb1465ae73fa6eb414ccb1d147a6753b2` | on `side/search` a84b30b7 | all green |
| `side/near-l4` | `4997bda1c50ccc58d0770abb2321c9ac5bc0acdc` | `side/near` merged with `side/search-l4` 18c9ae6a, which is a84b30b7 + eadff9c0 and nothing else, plus one test fix | all green |

Nothing touched the live site, a release branch, settings, or the database. No pull request.

## What a visitor sees now

1. **A state's page** ("School closings in Kansas") says first how many districts and schools have something posted, then has the button "Show my area", then "What's closed": each day (today, the next school day, any later day posted), every district and school with its status and a link, and the time it was read. Over 40 on one day: grouped by county, whole. None: one line says so. The private schools' page has the same for them.
2. **A district's and a school's page** have "Near here": the nearest districts, across state lines, with miles, what is posted, and a link. A district's page now gives its own status too.
3. **`/?near`** asks for the location as the locate button does and shows the map there. On a no, a place outside the country or a phone that does not know, the country stays and the search field is ready with "Type your town or ZIP code". The same after 8 seconds without an answer. The place goes into no request, no address and no storage. The front page itself opens as before.
4. **`/schools/`** starts with "School closings near you" and the button; the states are below.
5. **Titles and first sentences** answer the question: "Birch Creek has a delayed start Tue, Dec 1."
6. **Links**: every district and school page is at most 4 clicks from `/schools/` (a test walks them).

## New public words

- Headings and labels: "What's closed", "Near here", "School closings near you", "School closings in <state>", "Private school closings in <state>", "About the district", "Town", "Towns", "County", "Counties", "No county listed", "School district in <town>, <ST>", "12 of 41 schools". The button "Show my area" is the map's existing words.
- Lines: "See which schools near you are closed, delayed or remote." / "Type your town or ZIP code" / "What is closed is on the live map." / "No closing, delay or remote day posted for the others." / "Nothing posted for these districts for <days>."
- First sentences: "<name> is closed <day>." (or "are closed", "has a delayed start", "has a remote day", "has an early dismissal", "has no closing, delay or remote day posted for <day>"); a second day starts with "It" or "They"; "1 of 5 schools in <name> ..."; "On <day>, 12 school districts and 3 schools in <state> have a closing, delay or remote day posted."; "No school in <state> has a closing, delay or remote day posted for <day>." (also "No private school").
- Titles: "<district>, <town>, <ST>: school closings today and tomorrow, snow day chance" ("closings" alone where the name has "School"; the town is left out where the name has it); "School closings in <state> today and tomorrow"; "Private school closings in <state> today and tomorrow"; "School closings near you, state by state".
- Descriptions: "Is <district> closed today or tomorrow? Closings, delays and the chance of a snow day for its N schools in <state>, and what is closed near it."; "Which schools in <state> are closed today or tomorrow? Every district and private school with a closing, delay or remote day posted."; the same for private schools; "Which schools near you are closed today or tomorrow? Closings, delays and the chance of a snow day for N schools, on a map and by state."

## Sizes and times

| | `side/search` | with this work | limit |
| --- | --- | --- | --- |
| First script, gzip | 28,752 B | 28,748 B (l4: 28,753 B) | 28,820 B |
| Front page HTML, gzip | 15,918 B | 15,919 B (l4: 15,916 B) | 16,000 B |
| School pages, storm day (Dec 15 record, 1,693 schools) | 660.6 MB, 21.2 s | 767.6 MB, 23 to 25 s | build +15 s |
| Whole site, same day (pages + about 152 MB of the rest, worked out, not built) | about 813 MB | about 920 MB | 1 GB |

`/?near`'s own code is 811 B and loads for that address alone.

**The size to watch.** With half the country's schools closed on two days (made up), the pages of `side/near-l4` are 813.7 MB, so the site is about 966 MB, and they take 42 s to write (36 s before this work). That is under 1 GB with little to spare. To make it so, a school's page names only its 4 nearest districts once more than 20,000 schools are listed. If the site grows, the lever is `NEAR_ON_SCHOOL` in `web/src/pages/near.ts`.

## Decisions I made

- Began on d9de8c6, as `side/search` was not there yet. It was later rewritten (its last four commits), so I merged the new head and dropped the old one.
- **The lists keep everyone.** The search lane sent people from `/schools/` and the state pages to the map unless they came by a link of the site. Someone from a search result would then never see the list or the button, so I took that redirect away on those pages.
- **School and district pages still send a person on to the map**, as before. So "Near here" and the first sentence there are read by search engines, AI tools and people without scripts, not by most visitors. The brief did not ask to change that; it is worth a decision.
- **lastmod.** A district's own status and its schools' now count. A state's list and its private schools' list have a lastmod, moved when what is posted there changes or its list of schools does. "Near here" moves none; a test proves it. `/schools/` and the map have none.
- With state lists and districts now counted, IndexNow (off) would send them as status changes too, inside the same daily limit.
- A school's page names the nearest 4 districts and, of the next 4, those with something posted; a district's page names all 8. All 8 on every school page would add 47 MB more.
- "Near" is up to 100 miles. A district of only charter or online schools is named only where fewer than 8 others are in reach.
- `/?near` uses the locate button's zoom (10). In the pictures each made-up school stands apart, a mile or more from the next; schools closer than that may still touch.
- `/?near` with a school, district, ZIP code or view beside it opens that instead. The pinned school does not open. `near` leaves the address, so a reload asks nothing.
- School titles are as they were. The map's tab title for an open district uses the new words, without the town.
- One commit more than the numbered parts keeps the worst day under 1 GB; the merge commit joins the lastmod rule.

## Checked here

- All web unit tests on the merge with the search lane's first head (4,638 passed, 13 skipped). After their rewrite, a two-file change, I re-ran only `school-pages.test.ts`; GitHub ran the rest.
- Types, eslint, prettier and the copy lint, unchanged and clean, on both branches. The iOS check script and the preview workflow's tests (27 passed) on `side/near`.
- The first run on `side/near-l4` failed one browser test: one from the Jan 2 work (the page for a wrong address) still looked for the old heading of `/schools/`. That heading changed on purpose, so the test now looks for the new heading and for "Schools by state" under it. Everything passed on the second run. Three checked pushes were used of the five.
- On `side/near-l4` here: 939 tests of the pages, the words and the app. Not the whole suite.
- Browser tests on desktop: the school pages, the locked site, the budgets, and `/?near` allowed, refused, abroad and slow at both screen sizes.
- Tests with a made-up storm: a state with 0, 1 and 400 closings, a district at a state line, a private school, live files missing, old and of another directory.
- A rehearsal over the public record of Dec 15; more than ten pages read by eye.
- Phone and desktop pictures of a state, a district, `/schools/` and `/?near`, made-up schools only. They are in this session's scratch folder, not in the repo.

## Not checked

- A real phone's own location question, and Safari. The tests answer it in Chromium.
- A full deploy: size is measured on the written pages plus the rest of the site, not on a deployed copy.
- Whether search engines rank or show any of this.
- Speed tests ran on GitHub only, not here.

## How it lands, and the way back

- Before Jan 2: merge `side/near` (it holds `side/search`). With or after the Jan 2 work: merge `side/near-l4`. No setting, secret or data change is needed.
- The first build after landing dates no page it has not seen before; lastmod starts moving from the second.
- Way back: revert the merge. To drop only this lane and keep the search lane, revert to the state of `side/search` a84b30b7 (or `side/search-l4` 18c9ae6a). The addresses all stay the same; `/?near` then just opens the map.
