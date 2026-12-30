# Asking by name

"Is Lincoln High School in Tacoma closed, and what is its chance of a snow day?" is one request. The name goes
in as people say it, today's answer comes out: a sentence to read out, and the same thing in typed fields.

There are four doors, all on the accounts Worker (`snowlight-api`), with one finder behind them:

| Door                                          | For                                                  | Key  | Switch                                         |
| --------------------------------------------- | ---------------------------------------------------- | ---- | ---------------------------------------------- |
| `GET /ask?q=<name>`                           | anyone, and AI tools that open one page: plain words | none | none                                           |
| `GET /v1/search?q=<name>&state=<state>`       | anyone, any program                                  | none | none                                           |
| `POST /mcp`                                   | AI models that use tools                             | none | `MCP` in `api/wrangler.toml`, `"off"` as built |
| `GET /open/v1/find?name=<name>&state=<state>` | programs with a key: only the ids (docs/open-api.md) | yes  | `OPEN_API`                                     |

The address handed out is <https://api.snowlightmap.com/ask>, through the door of docs/open-door.md. The Worker answers
`/ask` at its own address too, which works on but is written nowhere on the site.

## The page at /ask

A small, fast AI model opens one page, runs no script and answers from the first lines. So
`https://api.snowlightmap.com/ask?q=<whatever somebody types>` gives the answer as a page of a few plain sentences
(`api/src/ask-page.ts`):

- First the ready sentence (`answer`, below). Then each match with what is posted for each day, when that was read, its
  chance or when the next one shows, and the link of its own page. Under `several`, which one is meant is for the person
  to say, but where several districts share one town all are the answer. Under `none`, how to ask better. After that,
  that no closing posted does not mean open, wherever a day or some schools of a district have nothing posted.
- It doesn't read which day was asked for. It says both today and tomorrow, each by its date, and first the days that
  have something posted: "closed today?" asked in the evening and "closed tomorrow?" asked at noon both get their day.
- `state=<two letters>` asks in one state. A state that is none is taken for a word of the question.
- `format=json` gives the very answer of `/v1/search`.
- Nothing asked: two sentences that say how, with five questions and one for programs, each as a link that works
  (`ASK_EXAMPLES` in `web/src/pages/slug.ts`), and that the same address gives a newer answer a minute later.
  `/ask?state=ks` (a state's page links it) keeps the state, has its name in the heading and links that state's page.
- What was typed stands on the page in one place, after "You asked", without signs that turn text around or close the
  quotes. The title is always the same: a chat shows it beside the link, as if Snowlight had said it.
- It is HTML with hardly a tag, and each address stands in the words with a short link beside it, so that it reads the
  same with the tags gone. A plain text file would do for a program, but a reader that follows links finds none in it.
- No search engine keeps it (`X-Robots-Tag: noindex`). `robots.txt` there asks crawlers to stay off `/ask`, and lets in
  what opens a page because a person asked. A copy is good for a minute, and one made without the closings or the
  forecast is not kept at all. No cookie, nothing logged.
- Its limits are those of `/mcp` (below), counted apart. One over them gets 429 in plain words with `Retry-After`, a bit
  slower each time, 8 seconds at most: many tools wait no longer for a page.
- When the lists can't be read it is a 503 that says so, says nothing of any school and has the address of the list of
  schools. So does the door when the Worker is gone.

Some AI tools open no address they put together themselves, only links they have seen. For
those the front page, `/about/`, the states' pages (each with a school of its own state) and the name lists lead on by
links (docs/school-pages.md).

## What a name can be

A school or a district, with or without its town, district and state, in one text: `washburn hs minneapolis`,
`PS 321 Brooklyn`, `Pioneer High School, Ann Arbor, Michigan`, `Is Lincoln High in Tacoma closed today?`. Or a town
alone (A town, below). `state` takes two letters or the full name, and may be left out.

- "HS", "Sr High" and "Senior High School" are the same. A high school is never swapped for a middle school.
- "St." and "Saint", "Mt" and "Mount", "PS" and "P.S.", "the", dots, accents, "&" and "and" make no difference.
- One letter wrong is forgiven, and only when nothing else fits.
- Every word has to belong to the school: its name, its town, its district or its state.
- A part of a town's name is another town: for "Lincoln Elementary, Chicago" the one in Chicago Heights is `close`.
- A district has every town that a public school of it stands in, in the state it is listed in: "quenby county schools
  two rivers" is that county's, before the name or after it, with or without the state. All words of the town must be
  said. A town that is not its own rules it out, as with a school, and tells it from the others of its name. "School
  system" and "school corporation" are read as "school district" where nothing is called just that.
  - Where two states have such a district and such a town, both are found (`several`), unless one of the towns has 30
    times the schools of the other (`TOWN_TIMES` in `api/src/finder.ts`). The state or a ZIP code picks.
  - The town can have a district of its own, also one that is called by more ("Two Rivers-Larkholt"): "two rivers
    schools, quenby county" can mean either (`several`), and "quenby county schools, two rivers" is the county's.
  - The town alone does not say the district: "pine hollow lakes schools" are not Pine Hollow's because one of them
    stands in Pine Hollow Lakes. Nor does the name of a state: "ohio schools closed in quenby" are not Ohio County's.
  - A school that is written out beside its district is the one that is meant, and so is one called just what was
    said, also where its district is called the same. So does one that fits better come first, unless the text has
    "district" or a word of the district's kind ("county", "unified").
  - A level asks for a school ("quenby county schools two rivers high"), but "quenby county high schools" are the
    district's.
  - Another kind of district is another one: "quenby city schools two rivers" is not Quenby County, nor "quenby county
    schools two rivers" the district "Quenby Unified". Florida, Nevada, South Carolina and Utah list their counties
    without the word, so there it is (`COUNTIES_UNSAID`). "Catholic", "charter" or "magnet" is another school's, and so
    is a number that is not the district's, unless the text says "district".
  - "Quenby Two Rivers ISD", where each has a school in the other's town, is Two Rivers ISD: the kind stands with the
    name. "Quenby Two Rivers schools" is both (`several`).
- A district's whole name with its kind in it ("Hoover City") is the district, not the schools with those words.
  A district of another state with all of them and more ("Two Rivers City" and "Two Rivers City 33") fits as well:
  `several`. So do all districts of a name for "quenby schools" and "quenby public schools", whatever each is called.
- A word at either end that no name and no town in the directory has ("lmai", a town with no school) hides nothing:
  the rest is looked up without it, two such words at most. What is found then is `close` and never `one`. Where the
  word stands beside the name, as a town would, the answer says that Snowlight doesn't know it and that this may
  not be the school that was meant. The words come from the files (`d<letter>.bin`), not from a list of slang.
- An NCES id settles it, alone or beside a name, whatever the name is: a school's 12 digits, a district's 7, a private
  school's 8 letters and digits. Each school's and district's page on the site links its own answer so
  (`/ask?q=<name>+<city>+<state>+<id>`), as a name with its place is not always one school's. An id that no school has
  is left out, and so is a number in brackets, which Arizona puts in the names of its districts.
- Up to 120 letters and 12 words, and 200 letters with the question around it. A longer text finds nothing: cut
  short, it could lose its town. The answer then asks for the name, city and state alone, and does not say that there
  is no such school.

A whole question works too, in small letters and without marks, with the day anywhere: "what is the chance of
school closing tomorrow at oak glen school", "oak glen school snow day odds", "is oak glen school closed tomorrow in
quenby". The question comes off as whole phrases at the two ends (`api/src/question.ts`):

- It can stand between the name and its place too: "will oak glen school close tomorrow in quenby". No name has
  "closed" in it, so that is taken out first. With "open", "snow day" or "chance" the whole text goes first.
- Names have such words too (Snow, Friday, Open, Will). Where the word next to the name could be its own, the text
  with it is looked up first, and counts only if a school has the two words side by side.
- "Day", "virtual", "online", "open", "winter" and the like beside a name make it another school. For "quenby day
  school" where there is none, what is found without the word is `close`, never `one`, and the whole name is said back.
- Where nothing fits, all other words that a question can have come off the two ends ("yo", "any word on"). Those that
  names have too go last, also with a small word after them ("Word of Quenby", "Kids of Quenby"). One word that is left
  is a name only where the question is about a school's day.
- "In", "or", "ok" and "me" are states right after a name or a town, and small words everywhere else ("open tomorrow
  or closed").
- A state's two letters are read in the middle as well: "quenby mi schools" is the district there, and "Quenby MI Oak
  Glen School" the school. "Quenby co schools" can be Colorado or a county, so both are looked for.
- The name can own what is asked for ("oak glen high school's snow day chance").
- "School closings" after a name are a district's as well as a school's, so both are looked for.
- A question about all schools of a town ("are schools closed in quenby", "school closings quenby") is answered with the
  districts that run them, never with one school of it (A town, below).
- A question that names no school ("is school closed tomorrow", "are any schools closed in Michigan") is `none`, and
  the answer asks for the name, city and state.
- What tools that search write is read too: the date in any order ("December 30 2026", "2026-12-30", "12/30/2026")
  before the name or after it, "closing status", "closure probability", "weather closure announcement", quotes,
  "site:snowlightmap.com" and "snowlight" itself.
- Not every wording is known. One that is not finds nothing, and says so, or is `close` by the rule above.

A school can be listed by its campus or as a part ("The Oak Glen School - Quenby Campus", "... Upper School",
"... - Secondary", "... (Annex)"), and a district by its county ("... in the county of Quenby"). People leave that out,
so it is read without it as well (`api/src/part.ts`):

- "Oak Glen School" with no place said is `several` where another school has just that name.
- With the town or the state said, it is the one that is there. The school with just the name comes before the
  campuses of the same name in its own town.
- Two campuses in one town are `several`, unless the text says which.

Three things that are no name are read too (`api/src/short.ts`), each from one more part of a file and only where the
text has one:

- **A district's letters** ("jcps", "fcps va", "u-46"), towns in short ("philly", "okc", "kc") and the names people
  use for five districts ("West Ada"). They are in one list, `web/src/search/short-names.ts`, which the page at
  `/post` reads as well; how a line gets there is in its header. One district is `one`, said with its whole name and
  state. Letters that several share are `several`, the biggest first, and a state or a town of its schools picks
  ("jcps louisville"). A school that has the letters in its own name ("JCPS Virtual Academy") is still found by it. A
  district that is not on the list is not found by its letters.
- **New York City**, however it is called ("nyc public schools", "nyc doe", "bronx schools", "snow day new york"): it
  closes as one and is 32 districts in the directory. `match` is `several`, `match_count` 32 and `matches` the biggest
  8, but `answer` is one sentence for the city: how many of all its schools are closed, "is closed" only when all of
  them are, and the chance of its largest district, said as that. A town of another state called like a borough is
  asked after.
- **A ZIP code**, five digits by themselves: "Near 48104:", then the answer of each district there (three at most) and
  the three schools nearest by name, five where no district is. They are the schools the map opens for that ZIP code,
  and where it has none, the nearest within 20 miles. That is `several`, or `close` where there is one, and never
  `one`: nobody said a name. With a school's name before it, it tells which one is meant: the one of that name in its
  state, or in a district there. The one of a name in another state is only `close` then. A state or a second ZIP code
  beside it is no name ("48104 MI"). Post office boxes have ZIP codes that no map places, so the answer for one without
  schools says that too. The number in brackets after an Arizona district is none.

What is only called like the text is never `one`:

- **A college** ("boston college", "university of iowa", "kent state"): the directory has none. What comes nearest is
  `close`, and the answer says that Snowlight has only schools up to 12th grade. A text with a word of a school
  ("boston college high school") is read as ever.
- **A state before one word of a name** ("ohio valley high school") is `close`: it can be the first word of another
  name. With the town as well, or with the state behind the name, it is `one`.
- **"ISD 196", "CISD"**: a kind of district and a number are no name. **"Long Island schools", "Kindercare"**: the
  directory has one entry of that name and most people mean others, so the answer asks (`OF_MANY` in `api/src/short.ts`).

### A town

People ask by their town, and many a district is called something else. The build works out who runs the public schools
of each town, from where they stand and how many pupils they have (`runBy` in `web/src/search/find-format.ts`); there is
no list of towns made by hand. Those are:

- the district with most of the pupils who go to school there, with each that has a quarter of that one's or more;
- the one that is called by the town ("Two Rivers City" in Two Rivers), where it has a twelfth or more.

Charter schools' own districts and online schools count for nothing, nor do agencies: career centers, a state's own
schools, Michigan's and Oregon's regional districts (`AGENCY`). A district with only charter schools in the town is none
beside another. Where what is left has under one in fifty of the pupils, nobody runs the town's schools as far as we
know. Then the answer says that, and asks for a school's or a district's name. Of 18,701 towns with a school 17,903 have
a public one, and all but 190 of these such a district.

What a text means that says a town and no school (`ofTown` in `api/src/finder.ts`):

- "Are schools closed in quenby", "school closings quenby" and "quenby, MI" are the town. One district is `one`, and the
  sentence says whose it is: "Wrenwood County Schools (MI), the main public school district in Quenby, MI, is closed on
  ...". Several are `several`, each of the first eight with its own status in the sentence, and the names of the rest to
  ask for. It never says that the town's schools are closed, and ends with "Private, charter and neighboring schools
  decide on their own."
- Towns of that name in several states are `several`, the biggest first, and the answer asks which: "More than one town
  or district is called Fernmoor: in Georgia, Ohio and Maine. Which one do you mean?" A town with ten times the schools of
  another is meant instead of it (`FAR_BIGGER`), and the answer says how to ask for the other. With the state said, only
  that state's town is.
- A district that is called by the town and stands elsewhere is told beside the town's own, but not where it is smaller
  and stands in the same state: who runs the town's schools is known there.
- "Quenby schools", "quenby public schools" and "quenby school district" are first what a district is called. Where the
  biggest town of that name has a district called so, it is that one, and else the town's are told beside those. "Quenby
  city schools" can be those of a town called Quenby City: both are told where Quenby is far bigger.
- "The quenby area", "downtown quenby" and "around quenby" are the town. For "quenby suburbs" its district is `close`.
- "Quenby" alone and "snow day chance quenby" can be a school called so in another town: the town, or the district there
  that is called just so, has to have ten times as many schools as there are of those. Else they are `several`, or the
  answer asks.
- "Quenby Elementary, Quenby" is the school of that name in Quenby, and where none is there the district that is called
  so. A school of that name in another town is `close`.
- "St." and "Saint", "Mt" and "Mount", "Ft" and "Fort", "N" and "North", "Hts" and "Heights", "Twp" and "Township" are
  the same in a town's name, and so are "La Quenby" and "Laquenby". A name of a state is the state: "washington" and
  "snow day washington" ask back, "washington dc" does not.

In `several` the bigger districts come first. Where the text says no level and no "school", districts come before
schools. The order says nothing of how sure it is: `match` and `match_count` do not depend on it. Florida's districts are
its counties, and are found as "Orange County Schools" though the directory says "Orange".

`match` says how sure it is:

| `match`   | Means                                                                                         |
| --------- | --------------------------------------------------------------------------------------------- |
| `one`     | this is it                                                                                    |
| `several` | `match_count` fit equally well: ask which, or give all of a town's. `matches` has the first 8 |
| `close`   | none has just that name; `matches` has what comes nearest                                     |
| `none`    | nothing, or the text names no school                                                          |

## The answer

`answer` is one sentence for the whole question. `matches` has, for each school or district, `kind`, `name`, `city`,
`state`, `grades`, `id`, `url`, its own `answer`, and:

**`status`**: `code`, `for_date`, `text`, `updated_at` (when the lists were last read), `updated_text` (the same in words,
with the name of the clock: "7:01 AM Eastern time on Tue, Jan 12"), `posted_at`, `reason`, `delay_minutes`, `time` (when
an early dismissal is), `other_days` (the other one of today and tomorrow, also with nothing posted, and each later day
that has something). The codes:

| `code`                                           | Means                                                     |
| ------------------------------------------------ | --------------------------------------------------------- |
| `none_posted`                                    | the lists were read and none names it. That is not "open" |
| `closed`, `delayed`, `remote`, `early_dismissal` | what is posted. For a district: most of its schools       |
| `some_schools`                                   | a district with some schools closed or delayed, not most  |
| `no_report`                                      | the lists could not be read, or are over 90 minutes old   |

Where not every school of a district has the same posted, the sentence and `text` say how many: "10 of 12 schools
closed", and "Nothing posted so far for the other 2". They never say "is closed" of the whole district then, though
`code` is `closed`.

On a day with so many closings that their file is over 196,608 bytes (about 8,000 schools on each of two days),
`code` is `no_report` for everybody, as in the API (docs/open-api.md, How big a storm can be).

**`chance`**: `available`, `percent` (1 to 99, the snow day chance of that day), `for_date`, `updated_at`, `text`. Before
7:30 AM, while today still has one, `text` has tomorrow's beside it. Without a chance `percent` is null, `reason` says
why and `next_available_date` when the next one shows, for `next_for_date`: `winter_break`, `summer_break`, `weekend`,
`not_a_school_day`, `closing_posted`, `not_made_yet`, `not_read`. The words say that the chance "is not given now",
never that there is no chance: that reads as 0%.

`for_date` is today, and from 3:30 PM on the school's own clock the next day, as on the map. Every time has the
school's own offset. With several matches, only the first two parts of the forecast are read: another match says to
ask for just that one.

`/v1/search` still has `query`, `state`, `results` and `note` as before. `results` are schools only, each with the
status and chance lines of its page, which are as old as the site's last deploy. With a state, half a name finds the
schools that start with it there; they come before what was found without one of the words. A new program reads
`matches`.

Errors of `/v1/search`: 400 `bad_request` (fewer than 2 letters, or no such state) and 503 `try_again`. At
`/ask?...&format=json` the first one says how to ask there, and 429 is `too_many`, with `retry_after` in seconds.

## How old an answer can be

`updated_at` always says. The lists are read about every 5 minutes, then published; the Worker keeps the closings
and the forecast for 60 seconds, and `/v1/search` may be kept by whoever asked for 60 more. So as a rule it is some
minutes old. If the reading stops, the last one is used until it is 90 minutes old, plus those two minutes at most;
after that `code` is `no_report` and never `none_posted`. The forecast has the same 90 minutes. An answer without one of
the two files is never kept (`no-store`), so a fault of a minute is over with it. Nor is one of `/mcp`.

## What a question costs

- One of the 100,000 requests a day of the whole Cloudflare account. No row of the database, read or written.
- Usually 3 to 6 small files from our own two hosts, under 40 for the worst text (the free plan allows 50).
- Computing: see below. The free plan gives a request 10 ms.

Measured on Dec 29, 2026 in the Workers' runtime (workerd) on one of our machines, with the real list of schools, made-up
closings (2,000 schools closed on each of two days) and a made-up forecast in all 127 parts. The runtime's own time is
taken off.

| Questions                                            | Computing, middle and 99th of 100 | Answer, middle and 99th |
| ---------------------------------------------------- | --------------------------------- | ----------------------- |
| California                                           | 3.8, 15.1 ms                      | 7, 18 ms                |
| Texas                                                | 3.6, 14.7 ms                      | 6, 18 ms                |
| New York                                             | 4.0, 23.0 ms                      | 7, 26 ms                |
| no state                                             | 3.8, 15.0 ms                      | 7, 18 ms                |
| the same one again and again                         | 1.1, 4.2 ms                       | 4, 9 ms                 |
| 1,222 different ones, each by its usual time of four | 3.8, 9.1 ms                       |                         |
| the same through `/mcp`                              | 3.2, 7.9 ms                       |                         |
| the first question of a fresh copy                   | 14 ms, 16 at most                 |                         |

The answer times are without the way to our hosts and back, which was three or four trips. About 4 in 100 went over
10 ms, most of them once and not again (the runtime tidying its memory). Always near it or over: a fresh copy's first
question.

These are from before the work below was bounded. A text is looked up by eight of its words at most, one of more than
eight words is not read again for a slip, and of the names that can only be close at most 600 are weighed. Measured
in Node, not in workerd: twelve very common words went from 35 to 2 ms, a common name without a state from 4 to 3.

Towns of a district (Node, Dec 30, 2026, each code in its own process, in turn, six times, each name's best of 14): 1,200
names of real schools and districts 0.16 ms before and 0.17 after in the middle, 0.82 and 0.84 at the 99th, from as many
files; all of them together take 4% longer, and the work counted for 2,400 grew by 1%. 1,500 districts with a town of
theirs take a fifth less time than before, 3.5 and 2.5 ms at the 99th: what fits at once is not looked for in other ways.

Reading the question (measured in Node on Dec 30, 2026, the finder alone, all files in memory, 1,500 real names, before
and after, in turn, the best of nine): a question 0.3 ms before and 0.2 after in the middle, 3.5 and 1.1 at the 99th,
as it no longer looks for its words in 11 files but in 3. A name alone 0.1 ms and 0.1, 0.6 and 0.8.

Towns (Node, Dec 30, 2026, before and after, each code in its own process, in turn, every file unpacked anew as the
Worker does, each question's best of 5): 2,000 real names of schools and districts 0.71 ms before and 0.72 after on
average, 2.6 at the 99th in both, from 2.99 and 3.17 files. 1,000 questions by town 0.47 and 0.52 ms, 2.3 at the 99th in
both, from 1.6 and 2.3 files. 1,000 districts with a town 1.03 and 1.12 ms, 3.8 and 4.1 at the 99th, from 3.5 and 4.3
files. The find files grew by 4.6% to 12.2 MB, the largest to 80,104 bytes.

Letters, a city and a ZIP code (Node, Dec 30, 2026, before and after in turn, the best of five): 1,500 questions with
real names 0.19 ms before and 0.18 after in the middle, 2.6 and 2.6 at the 99th, from 2 files as before. 156 with
letters or a ZIP code 0.12 and 0.11 ms, from one file more; "nyc public schools snow day tomorrow" is the slowest of
them, 2.2 and 2.4 ms. In the count below, the slowest text that a search found is 13.6 million before and after.

The work of one text has an end, counted and not timed, so that a text always gets the same answer (`WORK_MOST` in
`api/src/finder.ts`). Every letter of the files that is gone through counts one, a name that is looked at 800 and one that
is weighed 4,500, up to 3 million. At most 26 files are read (`FILES_MOST`), all the names one text is read as have 28
words together (`READINGS_MOST`), and 200 schools are read without their campus (`PARTS_MOST`). Where something was
left out and nothing was found, the answer says that it was too much to look up at once, never that there is no such
school.

The shortest name in the text is always looked up, whatever is left, so ten or more of the most common words go over
that end: 7.5 million was the most that was found then, where 5 million as the end gave 12.7. On a machine busy with other
work, a program that searches for the slowest text found 20 and 30 ms, and 34 and 38 ms with the finder before
questions were read, in the same minutes. Nobody types such a text; it is what somebody could send to do harm.

Of 30,000 questions made from real names, two thirds of them with a slip, another town or an unknown word, 454 were
cut. 453 of these got the same answer as without the end, and one was told that it was too much, where a school would
have come close.

Cloudflare lets a request go over now and then; look at its own CPU numbers. If too many fail there (error 1102),
lower `WORK_MOST`, then `CLOSE_MOST`.

## The tool server at /mcp

[Model Context Protocol](https://modelcontextprotocol.io), streamable HTTP, no login, no session, one read-only tool:
`is_school_closed`, with `school` and, if known, `state`. It speaks version 2026-07-28 and, for clients that still
open with `initialize`, 2025-11-25, 2025-06-18 and 2025-03-26. The answer is the sentence, then the same fields as
`match`, `match_count`, `matches` and `answer` above.

**On:** `MCP = "on"` in `api/wrangler.toml`, push to the live branch. **Off:** `MCP = "off"`, push. The Worker deploys
in a few minutes. Off, `/mcp` is an unknown address.

**Its limits** (`LIMITS` in `api/src/brake.ts`, for `/ask` too, each counted apart): 60 requests a minute and 10,000 a day
for one network. An IPv6 network is counted by its /48, as one connection can have all of that. A question over the limit
gets a polite "ask again in 20 seconds", which a model can read. The counts are in one running copy of the Worker alone,
as a question never writes to the database, and Cloudflare can run several copies and start new ones. So they are a
brake, not a wall.

An AI service asks for all its users from a few networks: 10,000 are close to three hours at the most a minute, or seven
a minute all day long. If its users are refused, raise the two.

There is no limit for everybody together. A refused request counts toward the account's 100,000 a day like an answered
one, so such a limit would save nothing, and a few networks could use it up for everyone else.

A program stuck in a loop at `/ask` uses about 21,000 requests a day, as each refusal waits up to 8 seconds; four at a
time use 53,000, and nine or ten all 100,000 (counted on the code itself). Through the door each can count as two
(docs/open-door.md), so half as many do. Longer waits would allow more at a time, but a tool that gives up after some
seconds would never read why. If somebody does harm, switch the door off: `/mcp` by its switch, `/ask` by taking its
line out of `api/src/index.ts`.

## Where things are

| File                                                         |                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `web/src/search/said.ts`                                     | the rule: how far a text is from a name. The map's search uses it too, for a text it finds nothing for |
| `web/src/search/filed.ts`, `find-format.ts`                  | under which words a name is filed, and the files                                                       |
| `web/tools/find-files.ts`                                    | writes `data/schools/find/<version>/` with each build: 4,105 files, 15.0 MB, about 4 seconds           |
| `api/src/question.ts`                                        | takes the question off a name                                                                          |
| `api/src/part.ts`                                            | a name without its campus or part                                                                      |
| `web/src/search/short-names.ts`                              | the letters and short names, for the finder and `/post`                                                |
| `web/tools/zip-places.ts`                                    | the districts and schools of a ZIP code                                                                |
| `api/src/short.ts`                                           | letters, a city, a ZIP code and a college in a text                                                    |
| `api/src/finder.ts`                                          | reads the files and picks what fits                                                                    |
| `api/src/ask.ts`                                             | the answer                                                                                             |
| `api/src/brake.ts`                                           | the limits of `/mcp` and `/ask`                                                                        |
| `api/src/ask-page.ts`, `search.ts`, `mcp.ts`, `open/find.ts` | the four doors                                                                                         |

The Worker and the site deploy apart. Until the site has its new files, a search with a state answers as it did
before and one without a state says `try_again`. Letters, New York City, ZIP codes and towns are parts of the same files,
under the same addresses: older files answer them as before, and older code does not see the new parts. A copy of the
Worker that has kept one of those files from before a deploy of the site goes on without them until Cloudflare ends it.
The towns of a district are the last field of its line, and nothing else changed: older code does not read it, and with
older files a district said with its town is not found, as before. The districts that run a town's schools stand under the
town, below the line with how many schools each state has there: older code reads that line alone, and with older files
only a district that is called by the town is found for it.
