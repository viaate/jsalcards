READY at 35ee0805d4999d3bed9d4ea9b1ec9b1c9d60f5f7 (side/snow-day-page). GitHub's checks are all green.

The branch is one merge: side/next-two (49f1348) + 2d47b0a6c. `/snow-day-chance/` is one calm screen, its
words go by the front page's rules through the same code, and the front page links to it.
## Joined by hand
- One conflict (tests/pages-near.test.ts). Three more places merged cleanly but wrongly: a double
  import in build.ts, an old "none during winter break" function, and llms.txt. All fixed.
- One rule for both pages: `chanceNow` (90 minutes, 7:30 AM), `stateChances`, `chancesBack`, `LIMITS`.

## Words, before and after
| Before | Now |
|---|---|
| "none during winter break"; no chances: "The newest chances are on the live map." | "Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027." |
| "Snow day chance for Wed, Dec 9: over 5% in 11 states. The highest is 80%, in …" | "80% is the highest snow day chance for Wed, Dec 9, in Fern Meadow, Vermont." |
| "In every other state on the map, it is 5% or less.", with no check that each has a chance | Only if each state on the map has a chance for that very day. Else "Snowlight has no chance for Wed, Dec 9 yet in Ohio." and "the highest snow day chance Snowlight has" |
| "Already posted" | "Some schools have posted"; the number is "the highest snow day chance left"; "Districts and schools that have posted already are left out." |
| Front page: "To see where the chance of a snow day is highest: Snow day chances" | The bare link "Snow day chances" |

"How the chance is made" now has the cold warning rule, "in most states" (one state differs), the day
after a snow day, and that a new alert can still change the chance. A test holds it to copy-how.ts.
## The look: three arrangements, on phone 393 and desktop
- A: number on its own line, a thin bar under each state, district names in the rows. Too long a list.
- B: number beside its sentence, one line a state. The rows were best; the number broke at 393.
- C: all centered, rows filled in dark teal. Harder to read; text crossed the edge of the fill.
- **Picked: A's top with B's rows.** The sentence reads on from the number, and one 44 px line a state
  lets you compare the bars. Six states show, the rest unfold. District names in the rows are gone.
- Held at 393, 320, 196 (393 with text at 200%), 1280 and in gray, with no sideways scroll. Every bar has its number in words. No script,
  font or picture was added. The pages are dark only, so there is no light look to check.
## Sizes
- **Front page, worst made-up storm found: 15,990 B gzipped, limit 16,000.** Only 10 B spare. It was a
  random search (36,000 storms), not a proof. The same search on the page without the link and without
  the find script gave about 16,047, so that page could already go over.
- The room came from naming fewer states: 6 in each list, not 10, if the lists would name over 14
  together. "For any other state, open its page" then follows. No truth sentence went, no limit moved.
- New page: 11.4 to 11.9 kB, 3.3 kB gzipped.
- Whole site, every school posted both days with reasons: 950.4 MB, and the guard leaves out "Near
  here" as built to: 854.5 MB. Every third posted, the rest with chances: 976.7, then 866.2 MB.
  Replay files are not in this; the live site had none when I looked. The new page adds about 12 kB.

## Trying to catch it in a lie (made-up country; I judged each line true)
| When | It said |
|---|---|
| Tue 5:59 and 6:01 PM | The highest for Wed, same words both times |
| Tue 7:29 AM, 8:20 AM in a storm | Both days; then Wed only, nothing about Tue |
| Tue 11:49 PM | The highest for Wed |
| Wed 12:20 AM | Big number is Thu's, Wed's in white right under it, each with its date |
| Fri 6 AM; Fri noon; Sat | Fri's number, then only "The snow day chance for Mon, Dec 14 comes Sun, Dec 13, 2026." |
| Dec 23 (last school day) 6 AM; noon | Its number and "Snow day chances are back Sun, Jan 3, 2027, after winter break."; then only that |
| Dec 29, Jan 2; Jan 3; Jan 4 | The winter break line above; the highest for Mon, Jan 4; for Tue, Jan 5 |
| Jan 18 (a holiday) | A chance, with "Snowlight doesn't know school holidays" under it |
| Chances 91 minutes old, or missing | "This page has no snow day chances right now. Look for your school on the live map." |
| A state missing | It is named as having no chance yet; nothing about "every other state" |
| Closings missing | "Snowlight has no new closings right now, so some schools here could have posted already." |

From the page's text alone:
- *Chance of a snow day tomorrow?* Up to 80% for Wed, Dec 9, in Fern Meadow, Vermont. Yours: type it in.
- *High in Ohio?* No: "Ohio, up to 12%".
- *My ZIP code?* Type it in the box; the live map opens and looks for it. The page itself has no ZIP number.
- *When are they back?* Sun, Jan 3, 2027.
## What I decided
- The big number is tomorrow's, as the heading says, unless tomorrow is low everywhere and today is not.
- **One weak spot:** with no script the page can't take its words back if builds stop. So each number has
  its date, and "Updated" stands right under it.
## Checks
- Here: 5,666 unit tests pass, 13 skipped. Types, lint, lint:copy and format are clean on the final files
  (after a two-line lint fix in one test I re-ran only that file).
- Browser here: school pages 20 pass; map 19; shell and PWA 42, 1 fail (the link picture check, whose
  pinned browser is not on this machine; neither the script nor the picture changed).
- GitHub: every check passed (web, browser on desktop and phone, pipeline, speed, storm drill),
  the link picture check with them. Build and deploy skip on a side branch. One push used.
## Not checked
- A real iPhone, Safari, or a real screen reader (I read the browser's screen-reader tree instead).
- The page on live data. Pipeline tests did not run here, only on GitHub; no pipeline file changed.

The way back: `git revert -m 1 35ee0805`. No data, server or setting changed.

Pictures (made-up places, scale 2): 1 phone: in a break, and a storm evening. 2 desktop: storm evening. 3 phone, whole page: evening, dawn,
some posted, quiet day. 4 the three arrangements on a phone (scale 1).
