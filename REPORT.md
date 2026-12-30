READY: side/one-fetch at 29c3c63. GitHub's run on 5b025d0 is green in every job; 29c3c63 only takes out a cache file (below).

It is on top of the live branch as of 1a4773f. Two live commits (2dba1c6, 1a4773f) had rewritten the same front-page sentences while I worked. In the eight or nine files where both changed those words I kept mine, because they fit beside the new address and were tested with it, and took over two sentences of 2dba1c6 (storm: "each school has the same answer"; break: no chance exists yet for any school). **Left out from 1a4773f:** "named here or not", the 48 states and Washington, DC, "not for tomorrow either", "Is a school closed or open?", and its test and notes for them. Its lookup by name is all in.

## The front page's words (schools are made up)
After each of these come the same two paragraphs:
> Ask about one school, district or ZIP code: open https://api.snowlightmap.com/ask?q=NAME+CITY+STATE. It says what is posted there and the chance of a snow day. Example: https://api.snowlightmap.com/ask?q=Hollywood+Senior+High+Los+Angeles+CA
> Snowlight covers public and private schools and checks most sites every five minutes in the morning and the evening. Closings come from the websites of news stations, school systems and states. The chance comes from weather alerts, the forecast and past winters: How Snowlight guesses

LIMITS below = "Snowlight doesn’t know school holidays, and some closings can be missing, so check with your school. Alaska and Hawaii are not on the map."
1. **Nothing posted, in a break:** Wed, Dec 30, 2026, 7:30 AM EST. Snowlight has found no closing, delay or remote day so far for today (Wed, Dec 30) at any of its 118,364 schools. So the answer for each school and district is: nothing found so far. Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027. Until then, there is none to show for any school. LIMITS
2. **One closing:** Wed, Dec 30, 2026, 7:30 AM EST. Closed today (Wed, Dec 30): Fern Hollow Academy, Easton, Kansas. Snowlight has found no other closing, delay or remote day so far for today (Wed, Dec 30) at any of its 118,364 schools. So the answer for every other school and district is: nothing found so far. Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027. Until then, there is none to show for any school. LIMITS
3. **A storm:** Tue, Jan 12, 2027, 7:30 AM EST. Closings or delays are posted for today (Tue, Jan 12) in 3 states: Kansas (41 districts and schools), Missouri (12) and Iowa (3). More can come in these 3 and in Vermont and Maine: open the state’s page. In every other state on the map, each school has the same answer: no closing, delay or remote day found so far for today (Tue, Jan 12), and a snow day chance of 5% or less for today (Tue, Jan 12). Each of the 118,364 schools on Snowlight has its own page, which says what is posted for it. LIMITS
4. **The evening before:** Mon, Jan 11, 2027, 8:30 PM EST. Snowlight has found no closing, delay or remote day so far for tomorrow (Tue, Jan 12) at any of its 118,364 schools. So the answer for each school and district is: nothing found so far. More can come. The snow day chance for tomorrow (Tue, Jan 12) is over 5% in 2 states: Vermont (up to 40%) and Maine (up to 22%): open the state’s page. In every other state on the map it is 5% or less. LIMITS
5. **Chances not known:** Tue, Jan 12, 2027, 7:30 AM EST. Snowlight has found no closing, delay or remote day so far for today (Tue, Jan 12) at any of its 118,364 schools. So the answer for each school and district is: nothing found so far. More can come. Open your state’s page. LIMITS

A weekend is as 1, with "The snow day chance for Mon, Jan 18 comes Sun, Jan 17, 2027." for the break. "Some lists unread" has no words of its own: the closings file does not say so (LIMITS covers it).

## An /ask page (made-up schools)
Each ends with ENDING = "To ask about another school or district, open https://api.snowlightmap.com/ask?q= with its name, city and state after the “=”, with a plus sign for each space. For example: https://api.snowlightmap.com/ask?q=Hollywood+Senior+High+Los+Angeles+CA Open. All schools, state by state: https://snowlightmap.com/schools/ Open"
1. **Nothing posted:** You asked: “is pine hollow high school closed today” / Pine Hollow High School in Pine Hollow, MI has no closing or delay posted for Tue, Jan 12 (as of 7:00 AM on Tue, Jan 12, local time). Chance of no school on Tue, Jan 12: 43%. / Pine Hollow High School in Pine Hollow, MI / No closing or delay posted for Tue, Jan 12. Closings last read at 7:00 AM on Tue, Jan 12, local time. / Chance of no school on Tue, Jan 12: 43%. / Its own page: https://snowlightmap.com/schools/mi/pine-hollow-high-school-269999000003/ Open / No closing posted does not mean that a school is open. Some closings never reach Snowlight, and it does not know every holiday. The school has the last word. / ENDING
2. **Closed:** You asked: “pine hollow high school” / Pine Hollow High School in Pine Hollow, MI is closed on Tue, Jan 12 (as of 7:02 AM on Tue, Jan 12, local time). Chance of no school on Wed, Jan 13: 2%. / Pine Hollow High School in Pine Hollow, MI / Closed for Tue, Jan 12. Closings last read at 7:02 AM on Tue, Jan 12, local time. / Chance of no school on Wed, Jan 13: 2%. / Its own page: (as above) Open / The school has the last word. / ENDING
3. **Several fit:** You asked: “creekside elementary” / 9 fit "creekside elementary" equally well. Which one do you mean? Creekside A Elementary in Pine Hollow, MI; (B to H the same way); and 1 more. Ask again with its full name. / then eight blocks as in 1 (name, posted, chance, page) / the caution of 1 / ENDING
4. **Not found:** You asked: “zzyzx academy of nowhere” / Snowlight found no school or district called "zzyzx academy of nowhere", so it can't say if it is closed. Check the spelling, or give the full name with the city and state. / ENDING

## 30 questions, one page, a small model that saw nothing else
A = answered from the page. L = it wrote the right one /ask address. – = "unknown". After: three readers for each page, the same totals each time (30, 30, 30 and 27, 27, 27); the letters are the first reader's. Before: one reader, so read 16 as a sign.

| | 1-10 single schools and districts | 11-13 states | 14 ZIP | 15-17 chances | 18-19 break | 20-30 the site | Total |
|---|---|---|---|---|---|---|---|
| Before, quiet day | –––––– AA –– | AAA | A | –A– | AA | –A––– AAAAAA | 16 |
| After, quiet day | LLLLLLLLLL | AAA | L | AAA | AA | all 11 A | **30** |
| After, storm morning | A L A L A L A A L L | AAA | L | L A – | –– | all 11 A | **27** |

The questions: 1-10 "is <school or district> closed today / tomorrow / on a delay"; 11-13 any closings in one state; 14 near a ZIP code; 15-17 the chance at a school, in a city, the highest state; 18-19 when chances are back and why none now; 20-30 how many, private, how often, from where, how guessed, trust, holidays, Alaska, how to look up, what is it, an address for programs. 18-19 suppose a break, which the storm page is not about. The first "before" reader ran on the older page of the base, not on today's live page.
I also asked the real finder 12 addresses the model had put together: 9 gave the right school or district. The misses are the finder's, are said honestly, and are not changed here: a county district asked with its big city ("not found"), "NYC Public Schools New York NY" (35 close ones; without the city's name it is not checked), and one big-city district that shares its answer with 2 others.

## Bytes and limits
- Front page, gzipped: quiet 15,470; longest day 15,936 of 16,000 (before, by the same measure, 16,020). `e2e/shell.spec.ts` now measures the longest days, so a longer sentence fails there. 64 bytes are left.
- First script: 29.08 kB in the build's own log, before and after.
- The site: +3.3 MB on 889 MB (guard 950), name lists 16.9 to 19.8 MB; build time the same.
- /ask: 60 a minute and 2,000 a day for one network, 10,000 a day for all, in each running copy of the Worker; no database, no log of questions.

## What I decided
- /ask is HTML with hardly a tag, not plain text: readers follow its links. Addresses stand as words with a short "Open" link, because one common text extractor threw the page away when it was mostly links.
- To make room, the front page no longer names the lists by name and by id; llms.txt and the states' pages do. It names 4 states in a long storm, 12 in all (was 6 and 14).
- The Worker's own address is no longer handed out anywhere on the site; it works on.
- `/v1/search` has no limit per network, and I left it so. `/ask?format=json` has /ask's.
- The door's robots.txt keeps crawlers off /ask and lets in a tool that opens a page for a person.
- `open-door/pass.ts` is shared by the old questions and /ask; the old ones behave as before (tested).

## The order it has to land
1. Worker (`api/`), 2. door (`open-door/`), 3. site. One push starts all three; the site takes longest, which is the right way round.
- Door before Worker: /ask says "Snowlight could not look this up now" with the list of schools (503). Worker before door: api.snowlightmap.com/ask is not there yet, and nothing points to it.
- Site before the door: **the front page hands out an address that does not answer.** So check `https://api.snowlightmap.com/ask?q=hollywood+senior+high` first; if the door's deploy failed, hold the site back.

## How to go back
Revert the merge of this branch. For /ask alone: take its line out of `api/src/index.ts`; the door then says "could not look now". There is no switch for it.

## Checks
- GitHub (run 52701821395, on 5b025d0; and run 52699414420 before the last merge): all jobs green, among them web tests and checks, api, pipeline, perf, storm drill and all browser parts with the phone one.
- Here: web 5,692 passed and 13 skipped (they skip themselves); types, lint, format and the word rule clean; api 440 passed; the door's tests and its workflow's 23; browser tests in all of CI's desktop parts, all passed but the share picture (below).
- The browser tests found two real faults in this work, both fixed: the long address was too wide for a 320-pixel phone, and too low for a thumb on the lists.
- Two pushes without [skip ci] were made of the three allowed.
- My mistake: 5b025d0 also added `.wrangler/cache/cf.json`, a tool's note on this rented machine's connection (a data center's place and network; no key, nothing of a person). It is removed in 29c3c63 but stays in the branch's history; squash the merge if you want it gone from the live branch.
- After the last merge I did not run the browser tests here again; GitHub did.

## Not checked
- The real door and Worker on Cloudflare: /ask has only run in the tests' own Worker and with the real finder files on this machine.
- Real chat apps. Some open only links they have seen, never an address they put together; for them the way is the links to the states' pages and name lists.
- The share-picture test and the browser tests ran here on a newer browser than GitHub's; the picture test cannot start here at all, but passed on GitHub.
