**READY for Wednesday, with commit e071d8c665ee0fd1a74288306eddcebfe7e72d6a on `side/front-check`. Do not ship 689217c9d without it.**

All GitHub checks on that commit passed, browser tests and speed check included (build and deploy skip on a side branch). `side/next-two` still stood at 689217c9d when this was written, so it goes on top without a merge.

# The words that say closed or not, checked

Judged: what `side/next-two` (689217c9d) adds over ceffa6b29. My one commit sits on top of 689217c9d. All examples use made-up schools and storms.

## Wrong, and fixed

1. **It called the chance low where it was high (the worst one).** Storm day, 8:20 AM Eastern, New York at 90% for today and nothing posted there. From 7:30 AM Eastern the eastern states have no chance for today any more, and the words counted that as low.
   - Before: "Every school in every other state on the map: no closing, delay or remote day posted for today, snow day chance 5% or less."
   - After: "In every other state on the map, Snowlight has found no closing, delay or remote day so far for today (Tue, Dec 8), and the snow day chance for tomorrow (Wed, Dec 9) is 5% or less."
2. **It said nothing is posted, when it only knows it found nothing.** The closings file does not say which lists could not be read.
   - Before: "Every school and district, in every state on the map: no closing, delay or remote day posted for today."
   - After: "Snowlight has found no closing, delay or remote day so far for today (Tue, Dec 8) in any state on the map."
   - Every answer now ends: "Snowlight doesn’t know school holidays, and some closings can be missing, so check with your school. Alaska and Hawaii are not on the map."
3. **A state with no chance in the file was counted as "5% or less".** Now, if any state on the map lacks one, the words say no chance for anybody: "More can come. Open your state’s page."
4. **A chance had no day.**
   - Before: "Vermont (up to 80%)"
   - After: "Vermont (up to 80% Tue, 3% Wed)"
5. **In a break it read as a 0% chance.**
   - Before: "Snow day chance for every school: none during winter break."
   - After: "Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027."
   - On the last school day: "Snow day chances are back Sun, Jan 3, 2027, after winter break."
6. **A district with one of two schools closed was called closed.**
   - Before: "Closed today: Alder Valley"
   - After: "Closed today (Tue, Dec 29): 1 of 2 schools in Alder Valley"
7. **Early dismissals or remote days alone were called "Closings or delays".** Now "Early dismissals are posted for ..." or "Remote days are posted for ...".
8. **A tab opened again after a night kept last night's words while its first read hung.** They now go at once, before any read.
9. **Names in `pages/now.json` were used without checking which school list they belong to.** After a change of list, a wrong school could have been named. Now they are used only if the list is the same.
10. **Words that a quoted line lost.** "today" now has its date. "Pennsylvania (41)" is now "Pennsylvania (41 districts and schools)".
11. **State pages.**
    - Before: "Nothing posted so far for the other schools and districts in Kansas."
    - After: "Snowlight has found nothing so far for the other schools and districts in Kansas. Some closings can be missing, and more can be posted at any time."
    - A state page with nothing posted now always has that second sentence.

Lists name at most 10 states, not 12, to keep the worst page under the size limit. `docs/school-pages.md` says all of this. Each fix has a test. I watched the one for no. 8 fail without its fix; for the others I compared the old and new words in the same made-up cases.

## Wrong, and not fixed

- **The words cannot say which lists were unread.** The live files do not publish that. Only the general sentence covers it. A real fix is a change in the pipeline, too big for tonight.
- **School holidays, such as Mon, Jan 18.** The words say "found no closing" and "5% or less" while many schools are off. The last sentence says Snowlight does not know holidays; there is no holiday list to read.
- **A crawler that runs no scripts, while builds fail for hours,** still reads the old words. They carry their full date and time. A crawler that runs scripts gets them removed at 90 minutes.
- **A device whose clock is hours slow** keeps the old words, with their date and time.
- **When other states have closings, a state with a high chance is named without its percent.** The words send the reader to its page. True, only less useful.

## Tried, and held

- Closings 89 minutes old: shown. 91 minutes, 5 hours, or stamped 20 minutes ahead: no words. Chances missing or 91 minutes old: no chance said.
- 5:59 and 6:01 PM, 11:49 PM, midnight Pacific, Friday, weekend, last day before break, the break, Jan 2, 3 and 4; 0%, 5% and 5.4%; 1 to 40 states with closings; a private school outside a district; a delay and a closing together. Nothing ever says "open".
- Full-size storm (34,021 schools) in a real browser, phone and desktop: the words after scripts are the served words, letter for letter, and the menu shows the same. Offline they stay at 60 minutes and are gone at 91.
- All 49 state pages built from the live files: each says what the file says.
- **Front page size,** compressed: 15,609 bytes quiet, 15,912 in the full-size storm, 15,992 in a made-up worst case. Limit 16,000. **Only 8 bytes are left in that worst case,** so add nothing to the page without measuring.
- **Whole site:** 886.6 MB with the live files, without replays. 836.5 MB in the made-up storm, without reasons or past winters. The guard is 950 MB. This part adds almost nothing to it.
- **Map start,** slowed phone, 5 runs each, middle value, ceffa6b29 against this commit: map created 1,036 and 1,024 ms; map shown 1,759 (1,735 to 1,784) and 1,817 ms (1,716 to 1,827). The ranges overlap, so no real difference seen.

## Ten questions, answered from the page text alone

| Asked | The page | Right |
|---|---|---|
| Are schools closed today? (quiet) | found none so far, Tue, Dec 8 | yes |
| Is my school in Ohio closed today? (quiet) | found none so far, check with your school | yes |
| Is New York's chance low today? (8:20 AM storm) | gives only tomorrow's, Wed, Dec 9 | yes, was wrong before |
| Chance in Vermont tomorrow? | up to 3% Wed | yes |
| Chance in Maine tomorrow? | up to 30% Wed | yes |
| How many are closed in Pennsylvania? | closings or delays, 41 districts and schools | yes, but does not split closed from delayed |
| Is there school on Monday? (Saturday) | found nothing for Mon, Dec 14; chance comes Sun, Dec 13 | yes |
| Chance during the break? | chances are back Sun, Jan 3 | yes |
| Is Alaska closed? | not on the map | yes |
| Closed on Mon, Jan 18? | found none; does not know holidays | only if the last sentence is read |

As a 12-year-old I can follow it. It is long in a storm, and the last sentence is what I would skip.

## Checks

- On this machine: whole web unit suite 5,636 passed, 13 skipped; type checks, lint, lint:copy and format clean. I undid one small unneeded edit after that run; the tests of these words were run again and GitHub ran the whole suite on the commit.
- Browser tests, desktop: school pages, shell, offline app, menu, area and replay all passed. 14 school-page tests skip on the phone by design.
- Pushed once without [skip ci]: every GitHub check passed, pipeline tests included.

## Not checked

- Real iPhone, Safari or Firefox, and the iPhone app: only Chromium here.
- A real crawler or assistant: I read as one, I asked none.
- Pipeline tests on this machine; GitHub ran them.
- Site size on a live storm day with reasons, past winters and replays all in.
- `/snow-day-chance/`: another session's.
- The live site after a deploy.
