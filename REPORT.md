READY: land 9ae577a7d5 (side/next-four-check, on top of 8bbbfe8bb).

I read the lookup by name cold: find files built from the real directory (134,000 names), the Worker's finder run in Node, made-up closings and chances. I wrote the questions and their right answers before I read the code (181 of them). The judging is by hand, by me alone.

| Kind | 8bbbfe8bb: right / useful / useless / wrong | now |
|---|---|---|
| school + town (13) | 11 / 1 / 1 / 0 | same |
| no town (11), shared name (10) | 19 / 0 / 2 / 0 | same |
| slips (10) | 0 / 10 / 0 / 0 (the right one, as "closest") | same |
| plain talk (10) | 7 / 2 / 1 / 0 | same |
| letters (30) | 22 / 5 / 2 / 1 | 22 / 5 / 3 / 0 |
| words that are letters: "is ms closed" (17) | 9 / 1 / 7 / 0 | same |
| nicknames (11) | 5 / 1 / 5 / 0 | same |
| big city (11), small town (10) | 16 / 5 / 0 / 0 | same |
| private (7) | 3 / 2 / 2 / 0 | same |
| colleges, day cares (9) | 4 / 0 / 2 / 3 | 9 / 0 / 0 / 0 |
| ZIP (10) | 10 / 0 / 0 / 0 | same |
| two in one (5), dates (6) | 7 / 3 / 1 / 0 | same |
| state in the name (11) | 8 / 1 / 1 / 1 | 8 / 2 / 1 / 0 |
| **All 181** | **121 / 31 / 24 / 5** | **126 / 32 / 23 / 0** |

**Wrong (`one`, not what was meant), word for word.** The same five were wrong at 71f9b0f08.
- "isd 196 closed": Independent Elementary, MT
- "university of michigan snow day": University High School, Ferndale MI
- "boston college closed tomorrow": Boston College High School
- "kindercare closed today": Kindercare, Monroeville PA
- "ohio valley high school": Valley High School, Lucasville OH

More of the same outside the 181: "michigan state" (Michigan City IN); fresno/iowa/wichita/chicago… state (the school district of that name); "las vegas / chattanooga / evansville / cheyenne / boulder / johnstown / wheeling / long island schools closed" (a small district in another state: 8 of 225 cities); "public schools in queens" (Queen City TX); a school name with a ZIP in another state; "48104 mi" (a school called Mi Escuela).

**Mended** (tests in api/test/short.test.ts; each new or changed rule test failed on 8bbbfe8bb)
- Colleges are never sure; the answer says Snowlight has only schools up to 12th grade.
- "X schools" asks for the state when a town of that name elsewhere has more schools. The find files got one small new part for this (+0.2 MB gzipped). No format bump: older files just lack it.
- A state before one word of a name, a name against its ZIP's state, "ISD 196", "Long Island schools", "Kindercare": no longer sure.
- "Public schools in queens / nyc" is New York City. "48104 MI" and "48104 or 48105" are read as the ZIP.
- The sentence for a ZIP with nothing near said "knows no school near", untrue for post office boxes. It now says it can't place it, or knows none within 20 miles.
- Letters list: 10 much bigger districts were missing. Added after their own sites or documents showed the letters: bcps Broward, dcps Duval, hcps Hillsborough, ccps Chesterfield + Clayton + Charles, dcsd DeKalb, acps Albemarle, tps Tacoma, ccsd Cobb.
- docs/ask.md says all this.

**What the mends cost.** Of 56,182 texts from real names (all districts, every sixth school), 143 that were sure now ask for the state and 40 are only close, mostly colleges in the directory. "Truro" or "Grinnell Public Schools" must now say the state. I chose that over a wrong sure answer.

**Checked and fine:** every id in the letters list exists and matches its comment; ZIPs at state borders, military, leading 0, ZIP+4, other five-digit numbers; New York City with one, all, delayed, or a chance only for some; the sentences before and after 3:30 PM, weekend, winter break, summer, unread or old data. None says "open". /post: 44 of its 65 old letters have the same districts at 8bbbfe8bb, 21 only gained smaller ones at the end; with my additions the first row, the one Enter takes, changes for one of them, acps (Albemarle VA before Allegany MD).

**Cost** (Node, not workerd). 1,541 questions, 71f9b0f08 / 8bbbfe8bb / now: middle 0.16 / 0.17 / 0.18 ms, 99th 2.5 / 2.5 / 2.4. Slowest text a search found: 3.5 / 6.1 / 6.2 ms; 25 / 26 / 26 files. I timed it but did not count the work. Memory: the 32 largest find files are 4.3 MB before letters, 4.4 now; I did not measure a Worker against 128 MB.

**Stays (taste, or not small)**
- `search.work -= linesUnder(…)` in finder.ts forgets the 800 per name looked at (JavaScript reads the left side first), so docs/ask.md's count is not what runs. Mending it changed 1 of 67,657 answers and no slowest time, but in a made-up directory gave "none" without saying it was cut. Left as it was.
- Not found: district numbers (isd 196, usd 259, d211), "va beach", "nola", "cincy", "mke", "metro nashville", "whitney young", "la unified". Safe but useless.
- "are schools closed in boston" and 41 other cities ask for the name. For 18 to 26 of 225 cities the list leaves out the state meant (nashville, memphis, charlotte).
- Day care chains with one entry ("cadence academy", "new horizon academy") are still told as that one.
- Letters not in the list: gcps, kcs, cisd, kisd, hps and more. ccps for Carroll MD: I found no proof on its own site. wcps is also Wayne NC and Wicomico MD.
- The map's search worker is about 17 bytes under its 20,000 limit: the next change to said.ts will hit it.

**Tests.** Here: all of api/, web unit suite (12 skipped, as they need built data), types, lint, format; copy lint ran before my last small change and again on GitHub. GitHub on 9ae577a7d5: all 19 jobs that ran are green, 3 are skipped (deploy twice, build).
**Not checked:** the live site, a Worker on Cloudflare, real closings, end-to-end tests here (GitHub ran them).
