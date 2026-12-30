# School pages

On the open site, every deploy also writes one plain HTML page for each school on the map, each
district, each state and each state's private schools, with `/about/`, the sitemaps, `robots.txt`
and `/llms.txt`, so search engines and AI tools can read and index each school on its own.

## What is built

| Address                             | What it is                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/schools/`                         | "School closings and delays near you": the day across the country in a few sentences ("The front page's answer", below), the button "Show my area" to `/?near` (below), then every state, those with something posted first, and at its foot how to find a school (below)                                                                                                                                           |
| `/schools/<st>/`                    | a state: what is closed (below) and the same button, then, folded, its districts (and any public school outside one)                                                                                                                                                                                                                                                                                                |
| `/schools/<st>/private/`            | a state's private schools: what is closed among them, then, folded, all of them                                                                                                                                                                                                                                                                                                                                     |
| `/schools/<st>/<name>-<NCES id>/`   | a school                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/districts/<st>/<name>-<NCES id>/` | a district: its status and chance, the districts near it (below), every school of it                                                                                                                                                                                                                                                                                                                                |
| `/schools/<st>/names/<ab>.txt`      | plain text for tools: a state's schools whose names start with `<ab>` (letters and digits only, lower case), one line each, `name \| city \| grades \| Public or Private \| page`, then what is posted for the school, if anything is; over them the day and time, how many have something posted, and when chances are back (below); a list over 16,000 B points to longer ones by the next letter (in no sitemap) |
| `/schools/<st>/names/<a>.txt`       | plain text for tools, by one letter or digit: the addresses of the lists by two (above) that start so, then the state's districts whose names do, `name \| page`; where those take it over 16,000 B they are in `<ab>-districts.txt`, by two letters (in no sitemap)                                                                                                                                                |
| `/schools/ids/<key>.txt`            | plain text for tools: the schools whose NCES ids start with `<key>`, one line each, `NCES id \| name \| city, state \| latest status · Updated time \| snow day chance · Updated time \| page` (below; in no sitemap); one whose `<key>` has a letter is there with it small too                                                                                                                                    |
| `/about/`                           | "What is Snowlight Map?": what the site is, where the closings come from, what the chance is, how to find a school, links for tools, our accounts (below)                                                                                                                                                                                                                                                           |
| `/snow-day-chance/`                 | "Snow day calculator: tomorrow’s chance by school or ZIP code": the highest chances by state, a box to find a school, and how the chance is made (below)                                                                                                                                                                                                                                                            |
| `/pages/now.json`                   | what the front page's running map cannot read for itself ("The front page's answer", below; in no sitemap)                                                                                                                                                                                                                                                                                                          |
| `/404.html`                         | what GitHub Pages serves for any address with no file: how to find a school (below)                                                                                                                                                                                                                                                                                                                                 |
| `/sitemap.xml`, `/sitemaps/*.xml`   | every page, with its lastmod where it is known ("When a page last changed", below): `schools-1.xml` to `schools-3.xml`, `districts-1.xml` and `hubs-1.xml` (the map, the lists, `/snow-day-chance/`, `/about/` and, once it is there, `/developers/`), the names search engines have read since Dec 1                                                                                                               |
| `/<key>.txt`                        | IndexNow's key ("Telling search engines", below)                                                                                                                                                                                                                                                                                                                                                                    |
| `/robots.txt`                       | every crawler let in, the main AI crawlers by name, the sitemap                                                                                                                                                                                                                                                                                                                                                     |
| `/llms.txt`                         | what the site is and is called, how to tell a user when the data was last updated and where to check it, never to guess a page's address, how to ask about one school (`/ask`, docs/ask.md), how to tell whether a copy of a page is old, what a page says where it has no chance to give, that schools in Alaska and Hawaii have no page yet, the name lists and id files, and the credit request                  |

A school's page says its latest status and its chance of a snow day as Snowlight had them when
the site was built, each line dated and with its `Updated` time (the live file's `generated_at`,
in the school's own time zone). Where the live files could not be read, are for another
directory, are more than 90 minutes old, or the school has no time zone, the page says the status
or the chance is on the live map instead. Under the chance is the one plain reason the school
panel shows for it (`chanceView`'s why headline, from the same predictions file and the standing
file it names, which `fetch-live.mjs` fetches too), and none where the panel shows none or its
reason points at the panel's rows; then, only where there is a chance, one sentence on which
school it is for, so nobody takes it for another of the same name: "This chance is for Shawnee
Mission East High, grades 9–12, at 7500 Mission Rd, Prairie Village, KS 66208." (each part where
the directory gives it). Under the page's build time a person reads "The live map may be newer
than this page."; that an AI tool opens the plain address, with nothing added to it, is in
`/llms.txt` alone (`LLMS_FRESH`).
No page carries a credit, source or license line: the credit request is in
`/llms.txt` alone (the owner's ruling of Nov 30). `/about/` alone says where the closings and the
chance come from, in general words and naming no list's owner: that question is what it is for.
A school's page opens with its build time and that line; both are marked `data-nosnippet`, so a
search engine's result never quotes them.

Under its name, after what it is and where, a school's and a district's page has its own question as a link, "Ask for its
latest" (`askNow`), with its name, place and NCES id, so that it brings that one alone: whoever reads an old copy of the
page has today's answer one step away. It says "ask", for beside words like "right now" an old copy's status under it
would read as the newest.

While no school day is ahead in the predictions file (from a Friday's 7:30 AM until Sunday's first
pass, on some holidays, in a break), there is no chance to say yet, and the page says when the next one
shows, as the school's and the district's panel do: "Monday’s chance of no school shows up here on
Sunday.", or in the winter break "Most schools are on winter break. Snow day chances are back
Sunday, Jan 3." The words are the panel's own (`app/chance.ts` `waitsForNextDay` and `waitLine`,
`copy-chance.ts` `chanceFormat.waiting`), said at the file's own time and with its `Updated` time
under them, with one difference: in the hours after midnight before that first pass, a panel says
"later today", and a page, which is read later, names the day (`dated`). Where something is
posted for the school, its panel gives no such line, but its page still does: a school closed on a
day of the break gets its next chance when the others do. Only where the posted day is the very day
the next chance is for does the page point to the live map; a district's page does so where every
school of it has a status for that day.

A search engine or a chat tool can keep a page for weeks and read a chance out of it as if it were
today's. So the chance's own line has its day in it, and after an `Updated` time the page says once
after what day a copy of it is old (`copy-pages.ts` `thenOld`, `lines.ts` `Block.until`): "After Thu,
Dec 17, this copy is old: open this page again." For a chance it is the chance's day, and where the
next chance is waited for, the last day before that one shows (on that day itself, before it is
there, that day). For a closing or another change posted it is the day the map shows. A page has it
once, for two days on one page would leave a reader to choose (`render.ts` `oldOnce`): the earlier
one, under the status where something is posted, else under the chance. A state's page has it at its
top, after the time its closings were read, by the first day it speaks of, or its highest chance's
where that is earlier; where the closings could not be read, after its highest chance. An id file has
it once, in its first line; the lists by name hold no chance. The sentence says when a copy is old for
certain, not that it is right until then: a closing can be posted ten minutes after the copy was made.
So `/llms.txt` (`LLMS_OLD`) goes by the times first: a page whose build or `Updated` time is more than an
hour ago is an old copy.

Under the map link, or "Near here", a school's page and its district's page have a section headed "Past winters"
(`history.ts`): what that standing file says of the district (a private school's own row), in the
words the school panel's why gives it (`app/steps.ts`): for each kind of alert (winter advisory,
storm warning, cold warning), how often it comes here and the snow usual on its days (the place
row's title and count, and the snow row's usual), then the district's past days of the kind (the
habit box's title, key, lead and text). The parts that speak of a day's chance (the place row's
last sentence, the habit box's ending) are left out, so the section reads the same from build to
build until the predictions file names a new standing file. It gives pages that otherwise differ
only in their names and addresses facts of their own (Search Console's "Crawled - currently not
indexed", Dec 5). There is no section where the standing file could not be read, is for another
directory than the predictions file's (or that file for another than the pages'), or says
nothing of the district.

The first sentence of a school's and a district's page says whether it is closed, with its day
("Alder Valley is closed Tue, Dec 1."), for the day and the next one the lines under it give
(`copy-pages.ts` `answer`); where the page points to the live map there is none. A state's page
starts with one of its own (below).
Titles say what people type: "School closings and delays in Kansas today and tomorrow", and for a district its
town and state, "school closings today and tomorrow, snow day chance" ("closings" alone where its
name has "School" in it). No title has a date, and only titles and descriptions say "today" or
"tomorrow". A district's page also names the towns and counties its schools are in.

A state's page starts with one large sentence that counts what is posted (`posted.ts`
`stateAnswer`), with the closings file's `Updated` time under it: "60 districts and 3 private
schools have closings or delays Tue, Dec 1." It names one or two kinds; with more it
says "closings or other changes", or "schedule changes" where nothing is closed, as with remote days
and early dismissals alone. Its schools are "private schools" where
all of them are, or the number reads as the state's. With nothing posted it says "No closings or
delays posted for Mon, Dec 28." It says that for today (on a weekend, for the next school day), and
a second, smaller sentence is there for the next school day only where something is posted for it.
Then comes a list for each day something is posted for, with every district and every school outside
one that has a closing, delay, early dismissal or remote day, each linked to its page. A day with
nothing has no list. A list has its day for a heading, but for the one day the sentence names alone.

Under the time a state's page has up to three lines of its own (`stateLines`), each a sentence to
quote: "12 districts closed and 4 delayed Tue, Dec 1, posted by 6:40 AM CST. A district counts when
at least half of its schools have it." (`districtsWith`; a district with less than half, and a
private school, are in the first sentence alone); "Snowlight has found nothing so far for the other
schools and districts in Kansas. Some closings can be missing, and more can be posted at any time."
where something is posted, or its second sentence alone where nothing is; and "Highest snow day
chance in Kansas: 64% Wed, Dec 2, in Alder Valley." of every chance for a school day not under way at the build (with no name at 5% or
less), or when the next chance shows. The lines move no page's lastmod: what is posted does.

Once the school day is over, at 3 PM on the state's own clock when the site is built, the sentence
is about tomorrow, and the day that is over is one row under the other lists, with its counts in
gray, that unfolds to its own. A state of two zones keeps the clock most of its schools have. The turn moves no
lastmod (`postedKey`).

A row gives its status at the right, in words and in the status's color (`rowSays`): "Closed",
"2-hour delay" ("Delayed" where the length is not known or not the same for all), "Remote", "Early
dismissal". A district with at least half its schools closed says "Closed", with "11 of 12 schools"
under its name where not all are; with fewer than half, or with two statuses on one day, "1 of 12
closed", a line for each. A school has its town under its name, and so has a district where another
of the state has the same name. The weather is on its own page.

A day with more than 40 entries has a row for each county instead, by name, with its counts ("10
closed", "1 delayed"), which unfolds to its entries; where all are in one county, or no county is
known, it stays one list. A district is under the county most of its schools are in, and under every
other where a school of it has something posted, so a county that is not there has nothing: "Nothing
posted in the other counties." stands under them, unless some school's county is not known. A
district with two statuses counts once, by the one most of its schools have. Each school's status is
read as its own page reads it, by the same file and age limit, so nothing is listed that the map
does not show; an online school counts only where something is posted for it.

At its end the page folds away every other page of the state: "All districts", "Other public
schools", and between them a row to the private schools, whose page says the same of them alone and
folds away "All private schools". A row there says the same as further up, for the first day that is
not over, with that day under its name; the others are names alone. Without a file to read, the first
row there leads to the live map.

`/schools/` lists the states with something posted first, under the first such day of each that is
not over there, with its counts ("60 closed", "12 delayed"); the others follow as names alone. It
opens with the front page's answer, its days by date and its states without links (the rows under it
have them). Its `Updated` time is over the button, as on a
state's page, whenever the file was read. It ends with "How to find a school" (`findSchool`), three
short paragraphs with one school's page, its name list and `/llms.txt` as links: a tool that keeps a
page's sentences read nothing in the lists of links above them.

Under the button, `/schools/` and each state's page say how to ask about one school by its name (`askLine`, docs/ask.md),
with one address that has a name in it as a link: some tools open only links they were given. On a state's page it asks
about a school of that state, its high school with the most students (`askExampleIn` in `src/pages/build.ts`).
A state's page lists districts, not schools, so it also has a folded row of links to that state's own name lists.

A row that opens a page has an arrow to the right, one that unfolds an arrow down; the closings' own
rows have none. Folding is the browser's own `<details>`, with no script, and every link is in the
page either way. A few lines of script (`KEEP_FOLDS`) keep which rows are open with the page's place
in the browser's history, so whoever opens a county, then a district, and goes back finds it open. They
stand at the page's end and run before it is whole: run later, the browser puts the person back while
the row is still folded, and their place is lost.
A row's parts are told apart for a screen reader, and for a tool that reads the page as text, by
commas kept out of sight: "Alder Valley, 11 of 12 schools, Closed". On these lists a name NCES left
hanging loses its end (`listName`): "… School District of the City of", or a county cut short, "…
School District No. 4 in the county of Cedar and St". Its own page and the map keep it.

A state's lists by name can be over 300 links, and some readers are given only a page's first links, 255 or so. So before
all that is posted its page has a row with its lists by one letter (`letterLists`), 36 at most: the first 60 links of any
state's page lead to every one of its districts, in two steps or three, and schools, in five at most, a storm day too.

People stay on these pages and on `/schools/`; only on a school's and a district's page does the map
open ("The map on the page", below).

A district's page has a line for each day and status of the district, under "Latest status", and the
same beside each of its schools where not all have it.

Under the map link, both a district's and a school's page have "Near here" (`near.ts`): the 8
districts whose nearest school is nearest, up to 100 miles away and across state lines too, each
linked, with its distance and what is posted for it. A district is measured from the middle of its
schools, a private school from itself, by the staged `points.bin`. A district whose schools are all
charter or online ones is named only where fewer than 8 others are in reach. A school's page names
the nearest 4 and, of the other 4, those with something posted: there are some 118,000 of them, and
all 8 on each would add 46 MB more. With more than 10,000 schools listed, it names the nearest 4
alone. Without a closings file to read, the names and links stand alone; without the schools' places
there is no section. A closing near a page moves no lastmod of it. Over the directory of Oct 14 and
a storm day's closings (Dec 15, 1,693 schools) "Near here" is 79 MB of the pages, and the whole site
about 847 MB. With half the country's schools closed on both days and a chance with its reason for
every district (made up) the site came to 1,009 MB, past the limit below, so its school pages went
without "Near here": 859 MB, written in 99 seconds (28 on the storm day).

On Dec 30, with a link to its own answer on every page, the pages and sitemaps are 769 MB in a break, 777 MB on a calm
school day and 790 MB with 6,000 schools listed (made up); all the rest of the site is 167 MB more. So such a storm is
some 8 MB past the limit below, and takes "Near here" from the schools' pages for as long as it is up.

The pages are written by `web/tools/school-pages.ts` (with `web/src/pages/`) at the end of
`vite build`, from the directory `npm run stage` staged and the live files
`web/scripts/fetch-live.mjs` fetched into `web/.live/` just before (the preview's build step).
The writing itself runs in a Node process of its own (`web/tools/school-pages-writer.ts`), which
loads `web/src/pages/` from source with Node's loader alone, whatever process runs the build: the
e2e specs build in Playwright's workers, whose loader once handed a build a module it was still
writing, empty (CI, Dec 7 and Dec 12).
It reads the forecast's lines on the day after a closing itself (`web/tools/day-after-switch.ts`), as
the site's build does, so a page and the panel say the same of such a day.
They are rebuilt with every deploy, and the site is deployed about every 5 minutes (below), so
the raw HTML that crawlers and AI tools read is at most about 10 minutes behind the live files.

**Room under 1 GB.** GitHub Pages takes a site of 1 GB at most, and these pages are most of it, so
their markup leaves out what no reader of a page needs (`web/src/pages/tight.ts`, `render.ts`): the
quotes around values with no space or `=`, a `<section>` around a heading and its lines on a
school's or a district's page, a class where the style sheet finds a line by its place, and, on
those pages, the page's address in its JSON-LD, which its canonical link gives (`/schools/`, a
state's list and its private schools' say it in both). The names of the style sheet, the script and
the live refresh's attribute are short. Every element keeps its end tag, though the standard lets
many go: tools that turn a page into text or Markdown nest each list item in the one before it
without them, and one that drops a page's head drops the whole page where the head has no end.
`web/tests/pages-size.test.ts` parses each kind of page with and without its quotes, and finds no
element left open on any. Over the directory of Oct 14 and the closings of Dec 15 that took a
school's page from 5,031 to 4,612 bytes on average and all pages from 750 to 695 MB.

Past 950 MB in all (`SITE_BYTES_MOST` in `web/tools/school-pages-writer.ts`, asked once every page is
written), a build writes the school pages again without "Near here" and says so in its log
(`::warning::school pages: …`), with "still over" where even that is not enough; their districts' pages
keep it, no lastmod moves, and the deploy goes on. The next build under the limit has it again.

## The front page's answer

"Is your school closed today or tomorrow?" is a part of the front page's own HTML (`index.html`
`#words`): the day in a few sentences with their time, then what the site is and how to find a
school. The words are in `src/copy-answer.ts` and the counts in `src/data/answer.ts`, for the build
(`src/pages/answer.ts`) and the running map (`src/app/words.ts`) alike:

- **It speaks of** today until 6 PM in the east, and of the next school day from 3 PM on or once
  something is posted for it. A district counts once, a school outside one on its own. Every day has
  its date beside "today" or "tomorrow", since the sentences are quoted one at a time.
- **It says what Snowlight has found, never what is so.** The closings file does not say which lists
  could not be read, so no sentence says that no school is closed: "No school or district on the map
  shows a closing, delay or remote day so far for ...". It ends with what that leaves out: school
  holidays, closings on no list Snowlight reads, and Alaska and Hawaii.
- **It is said of each school, named or not.** Small AI models open this page alone and stop there.
  Asked about one school, they read "in any state on the map" and said that the site does not have
  the school. So with nothing posted the page says that this is the answer for each of the schools on
  the map (their number is in the closings file's directory stamp), and in a storm that it is the same for each
  school of every other state. The bare warning that closings can be missing made them say "I can't
  tell"; after the answer to "Is a school closed or open?" it does so less often. It also names the
  48 states, since such a model asked about one state said "the page does not mention it". With
  made-up pages of a break and of a storm, the first wording got 11 of 26 questions right, and its
  first repair 24. Counted more strictly, with new questions on the page of the break and three
  readers for each wording, the repair before this one got 16 of 30 and this one 14, which is level.
  The right fact stood in 27 answers of the one and in all 30 of this one; what costs the rest is "I
  can't confirm it for this school" beside the right fact. None was false. One reader's count moves
  by four or five of ten from round to round, so take three. Try a change of these words on such
  models before it goes live. What such a reader needs beyond this is
  an address that answers for one school by name: it stands right after the answer (`.plain-words`).
  Asked eight new questions each, two small models that may open links opened the right one for every
  question and got 15 of 16 right. The address is given with its end open ("...?q= with its name and
  state at the end") and one that works; a pattern in capitals was copied as it stood.
- **A chance is said with its day**, for the days not under way in the east (7:30 AM there): after
  that the eastern states have none for today, and "5% or less" would be false of them. Where one
  state on the map has no chance for a day, the chances count as not known.
- **"Found none" is said only of states with none and with no chance over 5%.** The others are
  named, at most 10 in a list (4 where the lists would have over 12 in all, for the page's 16,000 B), and sent to their pages: a copy read hours later must not tell anybody
  that a school in a storm is not closed. Where a list is cut, or the chances are not known, nothing
  is said of the other states.
- **In a long break**, with no more than 2 districts or schools posted, it names each one (and how
  many of a district's schools, where not all), and says when the chances are back. It never says
  "no chance", which reads as a chance of 0%.
- **It never says a school is open**, and it is not in a title or a description.

It is there for everyone. Out of sight on the map, a screen reader reads it after the map; the
menu shows it at its foot; the keyboard on one of its links brings it into sight. With no scripts it
is below the still map, with `.plain-words` right after the answer: how to ask about one school, and
what only tools need, which a script takes out at once. The page's one main heading is the wordmark with "School closings and snow
day chances" after it for a screen reader.

- **The build** writes the sentences in the marker's place (`tools/front-answer.ts`) after the
  service worker is made. Its list names `index.html` by its content, so with the words in it every
  build would be a new worker and every open page would load itself again
  (`tests/front-answer.test.ts`).
- **The running map** rewrites them from the closings file it reads anyway, at each new file and
  each minute. It does not read the predictions file for them: that is spared most visitors
  (577 kB compressed). Each state's highest chance over 5% for each day and the few names come from
  `/pages/now.json`, which the build writes and the map asks for every 10 minutes. The state of a
  school outside a district, which its id does not say, is in a script the build makes
  (`tools/private-states.ts`, 3 kB compressed), loaded after the map.
- **Nothing old stands.** A script in the page takes the sentences out before anything is drawn
  where they are over 90 minutes old (`ANSWER_FRESH_MS`), as in the copy the service worker keeps for
  a visitor who is offline; the running map does the same once its newest file is that old, and
  when its tab is seen again, before it reads anything.
- A build without school pages (the locked site, a preview) has the section without an answer.

## Finding a school without guessing its address

SCHOOL-LOOKUP (Dec 1). An AI assistant that knew a school's NCES id (540147001082) read
`/llms.txt`, guessed the page's address from its pattern with a word too many
(`/schools/wv/hodgesville-elementary-school-540147001082/`), got GitHub's own 404 page, never
opened the name list that held the right link, and told its user the school was "presumed open"
while its page said it was closed for a power outage. So the open site now has:

- **The id files**, `/schools/ids/<key>.txt` (`site-files.ts` `idLists`), so a tool that knows a
  school's id reads its status, its chance and its page in one fetch. A public school's key is the
  first 7 digits of its 12-digit id, its district's NCES id: one file per district. A private
  school's id is 8 characters (digits, or one or two letters and digits) and says nothing of its
  state, so its key is its first 5 characters; the two key lengths never share a file. Over the
  private ids of Oct 14, 4 characters make 206 files of up to 1,150 schools, 5 make 724 files of
  up to 350 (median 15), 6 make 4,379 files of up to 70: 5 keeps the largest under the largest
  district's 783 with few files. Each line is `NCES id | name | city, state | latest status ·
Updated time | snow day chance · Updated time | page`: the very blocks the school's page shows
  (`lines.ts` `statusBlock` and `chanceBlock`, worked out once in `build.ts`), with the same
  `Updated` times, a status of several lines joined by `; `, and where the page has no chance to
  give, its same words: when the next one shows, or that it is on the live map. The search
  (`api/src/search.ts`) answers with both as they are in its old `results`; its `matches` are made from
  the live files (docs/ask.md). They are rebuilt with every deploy, as the
  pages are, and are in no sitemap. The open build of Dec 1 (directory of Oct 14, live files of that hour): 18,951 files
  (18,227 districts, 724 private keys), 41,426,295 B together; the largest 262,747 B
  (`0622710.txt`, Los Angeles Unified, 783 schools), the median district's 862 B, the largest
  private one 112,661 B. With them the site is 695,337,557 B in 166,537 files, under Pages' 1 GB.
  GitHub Pages tells capitals from small letters, and people and tools write a private school's
  letter either way, so a file whose key has a letter is written a second time with it small
  (`a1234.txt`): 253 files, 5.1 MB. A school's own page has one address alone, as its id is written.
- **Words on the front page for a reader that runs no script** (`index.html` `.plain-words`, from
  `src/copy-front-links.ts`): right after the answer, how to check one school: the address that
  takes its name and one that works (docs/ask.md); how often the site looks, where and what
  a chance is made from, with a link to that part of `/about/` (the menu's `/?how` is the front page
  again without a script). The lists by name and by id are named in `/llms.txt` and linked from
  the states' pages. The longest answers a day can have are measured in the page
  (`web/tests/fixtures/longest-answer.ts`, `web/e2e/shell.spec.ts`). What the site is and the list of states are for
  everyone ("The front page's answer", above), with the line to `/snow-day-chance/`; the rest goes at once where scripts run, and
  `data-nosnippet` keeps it out of a search engine's snippets. They hold no number of their own: the count of schools
  stands in the answer, from the live file. Their room in the page's 16,000 B comes from its markup written shorter
  (`tools/page-comments.ts`, `tools/lean-lines.ts`, `shortRules` in `src/theme/page.ts`).
  `web/tests/plain-readers.test.ts` reads every kind of page as such a reader does and fails where
  one has too few words.
- **The way in for a person.** The front page's HTML holds three links for the menu (`index.html` `#links`, words
  in `src/copy-front-links.ts`): `/schools/`, `/?how` and `/about/`. The menu shows those same
  elements as its last rows. A person who opens a school's or a district's page goes on into the
  map, or has it on the page itself ("The map on the page", below). The lists (`/schools/`, a state's, its private schools) stay the pages they
  are: they say what is closed across a state, which the map says of no one place, and hold the
  button to `/?near`. Crawlers stay on every page (`CRAWLERS`).
- **`/about/`** (`src/pages/about.ts`, words in `src/copy-about.ts`) says what Snowlight is, for a
  person and for a search engine or an AI tool asked what "Snowlight Map" is. The build fills in the
  count of schools; the hours the closings are read are held to `pipeline/snowlight/live/cadence.py`
  by `web/tests/about-page.test.ts`. "How Snowlight guesses" opens `/snow-day-chance/#how`, which
  says it without a script. Under "Links for apps and other tools" (`toolRows`) stands every plain
  page and list as a link that works, with its whole address in words: `/ask` and two questions put
  to it, the example school's page, its state's, its list by name, its district's file by id, the
  sitemap and `/llms.txt`; beside them, how old what a page says can be.
  Its JSON-LD names the organization, with "Snowlight Map" as its
  other name and our accounts on Instagram, TikTok and X as `sameAs`; the front page's `WebSite`
  block gives that other name too. The menu's last row and the footer of each list (`/schools/`, a
  state's, its private schools') lead to it. The 136,000 school and district pages do not, for the
  bytes. It loads no script. While the API for other people's programs is on (docs/open-api.md) it
  ends with a row to `/developers/`, and `hubs-1.xml` lists that page: a build of its own writes it,
  so it has no lastmod.
- **`/snow-day-chance/`** (`src/pages/snow-day.ts`, words in `src/copy-snow-day.ts`, its heading and
  title in `HEADING` there alone) is for whoever asks how likely a snow day is tomorrow. One big
  number comes first: the highest chance on the map, with its day and its place in the same sentence,
  so nobody takes it for their own school's. Under it are the time, the box to find a school (the
  page's one white button), and each state over 5% as a row whose bar is as long as its number: six at
  once, the others unfold. How the chance is made and what it can't know, as `/?how` says it, unfold
  too, with no script (`web/tests/snow-day.test.ts` holds the two together).
  - _What it says of the whole map_ goes by the front page's rules and code ("The front page's
    answer", above): the days still ahead, 90 minutes, and the words for a break ("Most schools are on
    winter break. Snow day chances are back Sun, Jan 3, 2027."), which take the number's place. With
    every state at 5% or less, "5% or less" does. "In every other state on the map" is said only where
    each has a chance for that very day; else the states with none are named.
  - _At dawn_ today and tomorrow both have a chance. Tomorrow's is the big one, as the heading says,
    unless it is low everywhere and today's is not. From 7:30 AM in the east today's is not said.
  - _Who has posted_ is left out of the numbers, and the number is then "the highest left". A state with
    something posted is named, never counted as low. Without the closings the page says it cannot know.
  - It gives no number for how often the chance was right, as the site publishes none. Its dates are
    never "today" or "tomorrow", and its time stands right under the number: with no script it cannot
    take its words back should builds stop, so they must be true when read later.
  - Its box opens the map with what was typed in the search field: the words go after the `#` of the
    address (`/#find=`), which no browser sends, and a script in `index.html` takes them out again, so
    a ZIP code stays on the device. With scripts off the box sends nothing and opens the front page's
    words. The front page, `/schools/`, each state's page and `/about/` lead to it. It has no lastmod,
    as what it says moves with every forecast.
- **The picture of a link.** `/about/`, `/snow-day-chance/` and the lists (`/schools/`, a state's, its private schools')
  name the front page's picture (`og:image`, `PREVIEW_PICTURE` in `render.ts`; docs/live.md, "The
  picture of a link") under their own title, so a phone shows it when their link is texted. The
  school and district pages do not, for the bytes, but in the states where the page is the place's one
  address ("The map on the page", below): there people are sent that address, so each page names the
  picture alone (78 B), and an app that makes a preview takes the page's own title and description. It
  counts as no change of a page (`changes.ts`), so no lastmod moved for it.
- **One canonical address per place** (`src/app/page-link.ts`). The map's own addresses all serve the same
  `index.html`, a static host's one file for them all, so as served it names no canonical address: a
  script in its head adds the front page's where the address is the front page's own, or the front page
  at a view of the map (`?at=`) or a ZIP code (`?zip=`). A school's
  link so never says it is the front page, to a reader with scripts or without. (Google's advice for
  a page that cannot name the right one in its HTML: leave it out and set it by script, never set one
  and change it; developers.google.com/search/docs, "Understand the JavaScript SEO basics".)
  Once the app's services start, the page has exactly one: the open school's or district's own page (`SchoolView.page`, `DistrictView.page`,
  made by `slug.ts` as the build makes it), `/?privacy`, `/?terms` or `/?how` while that page is
  shown (at a school's or a district's own address, `…/?privacy`, it stays that page's own), and
  `https://snowlightmap.com/` for anything else (`?at=`, a ZIP code, a past day, an id that is no
  school's and no district's, once the directory has said so). Over the directory of Dec 27 the
  address the panels give is a page the build writes for all 118,211 schools and all 18,227
  districts. `node scripts/crawler-view.mjs <dist>` prints what a crawler finds at each kind of
  address of a finished build: title, canonical address and links.
- **`/404.html`** (`site-files.ts` `notFoundPage`, some 1,900 B), which GitHub Pages serves for every
  address with no file. Its markup says how to find a school: first, for a person, the live map
  and then the states (`/schools/`), each a link; under "For apps and other tools:", by name
  through `/schools/<st>/names/<ab>.txt`, small letters only, and by NCES id through
  `/schools/ids/<key>.txt`. It has two scripts, for a visitor or tool with JavaScript on. The
  inline one, at `/schools/<st>/<anything>-<id>/` (or `/schools/<st>/<id>/`), with a 12-digit public
  id or an 8-character private one, reads the id's file and goes to the page its line names. The
  other, `/pages/not-found.js` (`notFoundFinder`, written by hand, 5.6 KB), is for an address with no
  right id. A state by its name or in capitals (`/schools/missouri/`, `/schools/MO/`) goes to its
  page. A school's name is looked up in the state's name list, with and without "The", and a
  district's (`/districts/<st>/<name>/`) in the state's page. Where exactly one has exactly that
  name it goes there; else "Did you mean one of these?" offers up to five that are most like it,
  or nothing. It reads this site's own files and sends nothing anywhere. The page is not indexed,
  carries no credit line, and is written apart from `index.html` and the map's scripts.
- **`/llms.txt`** names the id files beside the name lists, says where a capital letter matters, and
  says: "Never guess a page's
  address; take it from the name lists or the id files."

## What a name list says of today

An AI tool that opened a list of schools by name found a school there without a word on closings, and told its user
nothing was posted, or that it was open. So each list says it itself (`nameLists`, words in `copy-pages.ts`
`lookupFormat`), as old as the site's last deploy, like the pages:

- The second line: the day and time of the reading, then "none of the 41 schools in ... whose names start with ... has a
  closing, delay or remote day posted for" the day it would be asked for (from 3:30 PM the next school day), or how many
  have something. It counts all schools of those letters, also where the list only points to longer ones.
- A school with something posted has its page's own words at the end of its line, each with its day. They come after the
  page's address, as the Worker and older tools take the address as the fifth part.
- The third line: when chances are back, where all schools wait for the same day, or that each school's page has its
  chance. Without a forecast to say so there is none.
- If the closings could not be read, or the forecast, which knows each school's clock, the second line says that the list
  can't say what is posted and where the live map is.

What is posted never changes which lists there are (their size is taken without it), and no list is in a sitemap, in the
record of changed pages or told to a search engine.

The lists by one letter lead only to lists and to districts' pages. They say that what is posted is on each page, and the
same on every day.

## When a page last changed

A search engine trusts a sitemap's lastmod only where it is right every time, and the site is
rebuilt every few minutes with live files of new times, so neither time is one. A page's lastmod
(`src/pages/changes.ts`), and its JSON-LD's `dateModified`, the same instant, is when a build
first found the page saying something new:

- a closing, delay, remote day or early dismissal posted, changed or taken down, or over: for the
  school's page, its district's and its state's list (and the private schools'), but not for a page
  that names it only under "Near here";
- a chance for another day, or for the same day one that climbs to 10%, 30% or 50% (`chanceKey`). It
  climbs each step once a day: one that falls is no change, nor is one that rises again over the same
  step. Within a step the number moves with every forecast and is none either;
- on a school's page, which gives the chance's one plain reason, an alert that comes, goes or is
  over: the reason is another then, whatever the number. Over the forecasts of Dec 13 to 16, 2026, the
  steps and the alerts together made 1% to 8% more changes than the new days alone;
- a chance that leaves the page: its day is under way (7:30 AM) and no school day comes right after
  it, on a Friday or on the last day before a break. What stands in its place then (when the next one
  shows) turns with the calendar and is no change, whatever it says, and nor are the words that point
  to the live map where a live file could not be read (`lines.ts` `Block.key`). So a weekend is two
  changes, Friday morning's and the Sunday's on which Monday's chance is there, and a winter break
  has none between its last school day and the Sunday before school (`web/tests/pages-wait.test.ts`);
- the school's or the district's own facts, by a new directory or a new standing file (its past
  winters);
- the words all of these pages share, written anew. No build can tell that by itself, so `REWRITTEN`
  in `src/pages/changes.ts` says when it last happened, and is moved by hand to the day such a change
  goes live. The first build that has another `REWRITTEN` than the record dates every school's and
  every district's page by itself, once: the new words are first on them then.
  `web/tests/page-words.test.ts` fails when the words change, and says what to do;
- a page that is new on the site: its first build;
- for `/about/`, its words, its links for tools and the row to `/developers/` among them, or its
  count of schools.

Each build keeps what it saw of every page in `web/.pages/seen.json` (5.4 MB for the 136,438
pages of Dec 27; about 0.5 s of the build), and the next reads it. `preview.yml` carries it from
run to run in the Actions cache, under `page-changes-<hash of its content>`, so a build that saw
nothing new keeps nothing new. Beside the pages it keeps the posted rows of each page that has any,
by day, which tell a closing that is over from one taken back ("Telling search engines", below). A
build from before Dec 29, 2026 passes over them and keeps none; after such a record a closing that
is over is told as a status once, and nothing is told again. A live file that a build could not read
changes nothing. When the record is lost, no page has a lastmod until something of it changes, on a
school day the same morning: no date is better than a wrong one. `/schools/` and the map never have
one. The record also keeps the `REWRITTEN` it was made with, and when a build first had it. A record
without it is an older build's (December 2026), and every page of it is dated by the build that
follows. The `Updated` times on the page
are the files' own, as before.

## Telling search engines

IndexNow (https://www.indexnow.org/documentation) lets a site tell Bing and the other engines that
take it which addresses changed, instead of waiting for their next visit. Google does not take it.
It is on: turn it off by `"on": false` in `web/indexnow.json`, and on again the same way. The key
beside it is no secret: `web/public/<key>.txt` serves it, which is how an engine knows the sender
has the site; a new key needs both changed.

While it is on, the build picks from the addresses that changed since the last one
(`tools/indexnow.ts`), at most 10,000 a UTC day and at most 5,000 of them for anything but a status,
so that the morning every chance turns to a new day leaves a storm's closings their 5,000. In this
order:

1. what a status changed;
2. a school's or a district's page whose posted day is only over, with nothing else new, at most
   1,000 a day. Midnight in the east is 05:00 UTC, and after a storm day thousands of them would
   otherwise use up the UTC day before the new morning's closings are posted. A closing taken back
   while its day goes on is a status, and so is every change of a state's list, of which there are
   few;
3. a chance of 30% or more that is new: for a new day, or risen to 30% or 50% on its day, or with
   another reason; the highest first;
4. new facts, a new page among them;
5. the rounds (below), districts before high schools.

A page's lastmod moves in every case, told or not.

### Rounds

New words (`REWRITTEN`, above) are on all 136,591 school and district pages at once, and so is a new
chance day each school morning: a day has no room for that. So two kinds of page have rounds, the
18,227 districts and the 19,066 high schools (grades 9 and up), and the other schools' pages are left
to their lastmod in the sitemaps.

**New words** have one round, in which each of those pages is told once: by address, so every district
before the first high school, at most 5,000 a day, in 8 days or more. It begins at 16:00 UTC on the
second day after the words came (`WORDS_WAIT`; the day's new chances are on the pages by that hour), so
words that change twice within two days are told once. `web/.pages/indexnow.json` keeps the last
address told (`round`), and a day the closings took only makes the round longer, up to 21 days after
the words came (`WORDS_DAYS`): then they are not new any more, and it is over however far it got. So
rounds turned on a month later tell nothing old. A page with something posted, or with a chance of 30%
or more, is passed over: it is told of the closing, and of the chance when it climbs there and on each
new day of it. `REWRITTEN` moved again begins the round anew.

**A new chance day**, once no such round is open, is told for 8 parts of about 4,700 of those pages, one
a day by the page's address: such a page is told when its chance turns, or climbs a step, on its own
day. What is left of a part when the UTC day ends is not told later (`waiting`).

**The closings go first.** The rounds take at most 500 addresses with one build (`PARCEL`), after all
else that build tells, and only while 5,000 of the day's 10,000 are left when they have (`ROUNDS_LEAVE`).
So a storm's evening has its 5,000 whatever the rounds took before it, and on a day on which 5,000 or
more closings were told by 16:00 UTC there is no round. A small parcel also keeps small what is lost
to an answer of too many (below).

`"rounds": false` in `web/indexnow.json` stops the rounds alone; a file without the word has them off.
With `"on": false` a build picks nothing and keeps the record as it was, so a round goes on from where it
was once that is turned on again, and never starts over.

What IndexNow's own rules say (read Dec 30, 2026) sets the limits of this:

- it is for an address "which has been added, updated, or deleted"
  (https://www.indexnow.org/documentation), "not intended for retroactive submission of older
  changes", and unchanged pages are not to be sent again (https://www.indexnow.org/faq). So there is
  no round for pages an engine only holds an old copy of: every address told has something new on it
  since the build before, or the new words of all pages, and is told once for it;
- "If your entire site has been recently updated ... it is acceptable to submit all URLs" (the same
  page): the ground for a round after new words;
- the same page also says to "focus IndexNow submissions on meaningful changes" and "avoid submitting
  every small layout or cosmetic change", and gives as one reason for an answer of 422 that "the same
  URL is being submitted repeatedly without meaningful changes". So `REWRITTEN` moves only for words
  that tell a reader more, never for looks or a comma; changes of the words that are close together go
  live within two days, for one round; and a page is told at most when a closing, the day, the step or
  the reason of its chance, or a fact is another. If the log shows 422, turn the rounds off first;
- at most 10,000 addresses in a request, and an answer of 429 means too many: wait as long as its
  Retry-After says. `scripts/indexnow.mjs` then writes until when into `web/.hold/`, a day where the
  answer does not say and at most seven, and `preview.yml` keeps that in a cache of its own
  (`indexnow-hold-<time>`), which the build and the deploy both read. Until then nothing is told, the
  closings neither: they are left to the sitemaps, as are the addresses of the request that was turned
  down, at most 500 of them a round's. The builds pick nothing meanwhile, so no day's room is used up and
  a round waits where it is; the log says "told to wait until" and when.

### What is kept, and the one request

The pick and the day's count are kept with the record above before anything is sent; with no record
at all, today counts as used, and sending starts with the first build of the next UTC day. While the
switch is off the builds keep the record, so the first one after it is turned on again tells what
changed since the build before it. After the deploy, `scripts/indexnow.mjs` sends that pick in one request, only from this
repository's default branch, and says in the run's notices how many it sent and what the answer was.
It never tries twice and never fails a deploy. A run started again by hand (attempt 2 and up) sends
nothing: it could send the same addresses twice while the day counts them once.
`node scripts/indexnow.mjs .pages --dry` says what a build here would send.

## When the pages are built

PAGES-REFRESH (Dec 1). GitHub's schedule fires hours late or not at all on this repository, so
the site is redeployed by the live loops' own watch: `.github/scripts/ingest-start.sh` (in
`live-read.yml` and `flights-live.yml`) dispatches `preview.yml` with `ref` alone right after
each live-ingest dispatch it made answered 204, after the chances watch and flights-monthly
(docs/live.md, "live-ingest without the timer"). The preview's dispatch has its own state files
in `RUNNER_TEMP` (`ingest-start.preview.refused`, `.off`), its own 422 hold (one `::notice::`
per watch, none again for 30 minutes), its own time cap (`INGEST_START_PAGES`, 10 s, inside the
check's 36 s) and its own notices, and never changes live-ingest's or the chances watch's state
or the script's exit status. The log line is `ingest-start: preview: dispatched (HTTP 204)`.
A live-ingest run that the owner's timer starts, should it come back, starts one build through
`workflow_run`, as the watch dispatches nothing beside it (docs/live.md, "If the timer comes
back"); GitHub fires none for the watch's own runs, so they are not built twice.

- **How often.** One dispatch per live-ingest run the watches start: about 12 an hour, at most
  15 in any hour (up to about 24 beside the timer). A run takes about 4.7 minutes (3.5 build, 1.2 deploy: runs 46499938773 and
  46509347155), so runs follow each other about every 5 minutes.
- **Never a pile.** `preview.yml`'s concurrency group (`pages`, `cancel-in-progress: false`)
  keeps one run going and one waiting; a newer dispatch replaces the waiting one, which GitHub
  cancels before it starts (it built nothing and deployed nothing). A running deploy is never
  cancelled. A push's run and a dispatch's share the group, and each builds the branch's head.
- **Default branch only.** `workflow_dispatch` takes `ref` alone (its one input,
  `date_past_mismatch`, stays false), and the build job runs only on the default branch, and not
  for another branch's live-ingest run.
- **GitHub's limits.** "GitHub Pages sites have a soft limit of 10 builds per hour. This limit
  does not apply if you build and publish your site with a custom GitHub Actions workflow"
  ([GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
  read Nov 30), and this site is published by one. The same page: a deployment times out after
  10 minutes (ours are in progress 33 to 81 s), a published site may be at most 1 GB (642.6 MB, 147,583 files, Dec 1), and
  the bandwidth soft limit is 100 GB a month (a deploy uploads but serves nothing). So the
  shortest interval is the one the trigger already has, about 5 minutes: none is faster without
  a second trigger, and runs could not follow faster than one run's 4.7 minutes anyway.
- **Cost.** Nothing: standard GitHub-hosted runners in a public repository, and their artifact
  and cache storage, are free ("GitHub Actions billing": storage is billed for private
  repositories). Each run keeps two artifacts for a day: the site's (103,796,918 B,
  `size_in_bytes` of run 46531018600's, the 642.6 MB site) and `pages-directory` (below). Each run also reads the
  two live files from the live host, 672,685 B gzipped (nearly all `predictions/latest.json`,
  Nov 30): about 6 GB a month of that site's 100 GB soft bandwidth.
- **The deployed edition.** Each run uploads `pages-directory` beside the site's artifact:
  `index.html`, `data/schools/edition.json` and the meta and points it names, taken from the
  very tar the Pages upload sent. Every deployed-edition reader (the preview's own, the live
  reader's start and its 60-s checks, the serving passes) reads that, about 4 MB, instead of
  the whole site, and the whole site's artifact only when it cannot. The whole artifact read
  measured 5.2-5.4 s of unzipping and 254 MB of memory on a synthetic site of the same shape
  (147,583 files, 639 MB, a 141 MB artifact); the directory artifact 0.04 s and 54 MB. The readers that run once
  (the `deployed-edition` command and the serving passes) wait up to 4 minutes for a deploy in
  progress to end (33 to 81 s of each, Nov 30); the live loop keeps its last verdict meanwhile, as
  before. docs/live.md, "When the deployed directory changes", says why none of this can darken
  the live map.

## The live refresh

Each school page outside the states of "The map on the page" (below), in an open site built with a
live root (as deployed), also names `/pages/<hash>.js`; a page in those states adds it only where the
map does not come. It is `web/src/pages/live.ts`, bundled on its own by the plugin with the live
roots and the directory's stamp (about 64 kB, 22 kB gzipped, and `web/tests/pages-live-size.test.ts`
keeps it there: of the panel's words it takes single ones alone). The map's scripts are untouched,
its first script among them. For a visitor with JavaScript on, it reads `live/closings.json`
and `predictions/latest.json` from the live root the map reads (its second root when the first
cannot be reached), when the page is shown and then every 5 minutes while it is, and works the
status and chance lines, and the first sentence, out again with the build's own rules (`web/src/pages/lines.ts`) at the
visitor's time, each with its `Updated` time. Until both files are read, and while either is for
another directory than the page's, the page stays as built, and so does a section whose file is
the one it was built from and whose lines are the same (its reason under the chance too). The day
after which a copy is old is said once here as well, in the section the build would have it in. A
section from a newer file says its lines, its time and, under a chance, the sentence on which school it
is for (made from the name, grades and address on the page, and gone with the chance), but not the chance's plain
reason: that needs the panel's whole why and the standing file, so the script leaves it to the
live map (the build passes `reasonOf` to `chanceBlock`; the script does not, and carries none
of it). Where the newer file has no school day ahead, the section says when the next chance shows,
as the build does, and without that sentence. A line that cannot be said then (a file more than 90
minutes old) gives way to the words pointing to the live map, as at the build. The `<main>` of a
school page carries `data-live` (the school's and its district's positions in the directory) for it. District
pages have no live refresh.
Each refresh asks for both files with `cache: no-cache`, so an unchanged file is a 304; a changed
chances file is about 673 kB gzipped, as the map's own read of it.

**The page's own newer copy** (`web/src/pages/renew.ts`, a script of its own, 1 kB gzipped) is for a
page that stays up in the states of "The map on the page". The live refresh says nothing of a
district, nor of what is posted for the schools and districts in a page's lists: only a build works
that out, and the site is built every few minutes. So a page 5 minutes old is read again from its own
address, while it is seen, and where that is a newer build of the same page its lines take the place
of the ones that changed; the links and the reader's place stay. A school's day stays where the live
refresh said it from a newer file than that build had. It helps where a network blocks the live
files too, since the page's own address is one its visitor has reached. A page says itself when it was
built, or, a district's, its file's `Last-Modified` does.

## The map on the page

**Every state.** `ONE_ADDRESS_STATES` in `web/src/one-address.ts` is the one switch, and it says
`'all'`: everything below holds for each school and district with a page. That line is also the way
back: a list of states in its place (`['nc', 'oh']`) keeps it to them, an empty one turns it off.
In a state left out a page is as it was before: a script in its head sends a person on to
`/?school=<id>` (a district's: `/?district=<id>`), crawlers stay, and the address bar, Share and
`/post` give the address by id. The build says how many pages it made of each kind
(`oneAddress` and `sentOn` in its last line). `SNOWLIGHT_ONE_ADDRESS=ks` (or `all`, or empty) builds
with another list, for tests alone; no workflow sets it.

A page is one page for everybody: the same bytes and the same script, which asks nothing of who is
there (no user agent, no referrer, no `navigator.webdriver`) and sends nobody to another address.

1. **The page's text shows first**, as it was served.
2. **Can the map draw here?** The page names one small script, `/assets/p/<hash>.js`
   (`web/src/pages/takeover-start.ts`, 7 kB, 3 kB gzipped). It tries WebGL 2 first. Where there is
   none, as in a search engine's renderer, it asks for nothing of the map, and the page is its
   own files, 7 kB in all; what keeps its text up comes after a first sign of a person there, or 8
   seconds: the live refresh on a school's page, and the page's own newer copy on both kinds.
   For whoever has the map's service worker (`beenHere`) the map's files are asked for first, and
   the test is made while they come.
3. **The live map comes in the text's place.** The script holds the opener, so it asks at once for
   the answer ("How the map opens", below) and for the app's first files, and for a second script
   beside them (`takeover.ts`, 46 kB, 15 kB gzipped), which puts the map's page together out of sight
   and starts the app. Once the panel says its answer, the two change places in one step. A page that
   says its day, with its time, waits for that answer as long as it takes: a map that knows nothing of
   the day yet never takes the place of a page that says the school is closed. Where no live file ever
   answers that is about a minute, until the panel gives them up (`EARLY_WAIT_MS`, then
   `PREDICTIONS_READ_TIMEOUT_MS`), with the page's text up and kept up as in 2 all the while. A page
   that could say nothing of its day changes after 3 seconds.
   Both scripts are made at the end of the build by `web/tools/page-takeover.ts` from the built
   `index.html`: its head, its shell, its small scripts and its opener, so none of that is in the
   pages. A piece of `index.html` the tool does not know stops the build, so nothing goes missing on
   the pages without a word.
   It is the same for whoever has been here before, with the map's service worker: their worker may
   have only the files of the build before, and the text stays if a file of a newer one does not
   come. The keyboard's place, if it was at a link of the text, goes on in the panel; how far
   somebody had scrolled does not.
4. **The page's words stay in sight.** The panel says itself what the place is called, what it is and
   where, its facts, the schools near a school and a district's own schools. All else the page says
   stands at the panel's foot as plain text and links (`lasting` in `takeover.ts`): the way up to its
   state, the districts near by, the past winters, the way to all the district's schools and to the
   lists. The link to the live map is not among them: the reader is there, and on an iPhone the front
   page may lead to getsnowlight.com. What the page says of a day
   gives way to the panel's own, which says it from the live files: whether it is closed, the latest
   status, the chance, and what is posted for the districts in its list. Where nothing is posted the
   panel says so in the page's own sentence with the file's `Updated` time (`quietOf`: from a file of
   this directory no more than 90 minutes old, as on the page), under the chance where there is one,
   so that on a small phone the number is seen first. Another school's panel has none of it. The
   front page's words (`#words`) stay out of the page until its panel closes.
   Where the panel cannot say it, since the live files do not come, the page's own dated lines are not
   lost (`web/src/app/page-day.ts`): they stand in the panel's day, each with its `Updated` time, and
   what is posted stays in the lists (a district's list of its schools too, then), until the first
   file is read or they are 90 minutes old. The chance is so kept alone where only the chances do not
   come.
5. **Where the map cannot come** (no scripts, no WebGL 2, a file that does not load), the text stays
   as it was served, and with scripts it is kept up as in 2. It is so too while the map
   takes more than 20 seconds. If a script of the map is gone because the site is a newer build now,
   the page is loaded again, once.

**One address** (`web/src/state/url-store.ts`). There the address bar shows the page's address while
the school is open, however it was opened, and so do the share button and a link on `/post`. The
map's view is not in it: it is kept with the browser's history entry, so back, forward and a reload
find it. Closing the school goes to the front page's address. A link by id works for ever, and
becomes the page's address in place as soon as the panel knows it. A place with no page of its own (a
district with no school listed) keeps its address by id. A district of the Bureau of Indian
Education, whose id names no state, has its page under its schools' state: its small file (below)
says which, and `/post` links to it by its id.

The way not taken: fetching the front page's document and writing it over the page. It is less code,
but it throws the text away, costs a trip to the server before the app starts, and a search engine's
renderer may not follow it.

**The service worker** (`web/src/pwa/config.ts` `isPageVisit`) keeps no copy of these pages, in any
state. A visit gets the site's own page, and with no network the app's `index.html`, which reads the
address and opens the map on that school. It keeps the two scripts and the pages' style sheet with the
site's other files, so a link opens as fast for someone who has been here before.

The lock, a base path other than `/` and a build without data have no pages, and there the map keeps
the addresses by id (`__ONE_ADDRESS__`, set by `web/tools/school-pages.ts`).

## How the map opens on a school

On a slow phone a link to a school used to say nothing for 11 seconds (a district's 18): the panel
waited for the map's code, the directory and the whole chances file. It now opens in this order, on the
school's page and at a link by its id alike:

1. **The answer.** One line in the head of `index.html` (`web/tools/opener.ts`), run only for an
   address with a school or a district, or on a device with a school pinned, loads
   `web/src/app/opener.ts`; a page's own script carries it. That asks at once for the panel's code, the school's own small file,
   `live/closings.json` and the school's part of the chances (`docs/predict.md`, "The parts").
   It only asks: the panel's own code reads each answer by the rules it always had, and says it is
   loading until it holds both live files. Where a small file does not come within 6 seconds, is
   not this directory's, or is too old, the panel reads the whole ones as before. While the
   closings file got no answer (a request that failed, a busy host), no panel gives a chance, a
   school's, a district's or a ZIP code's: the day may be called off, and a chance alone would say
   it is not. The file is asked for again after 1, 2, 4, 8 and 16 seconds.
   On a storm's day the standing file, which changes the numbers of the chance's rows, is read with
   the answer; on any other day it waits with the rest.
2. **The map around it**, made at the place where its small file said in time where that is
   (`web/src/app/near-tiles.ts` asks for its street tiles as the last of the map's code comes);
   else it starts on the country and goes there, as before.
3. **Everything else.** The country's borders come as soon as the map shows. The rest comes once
   it is drawn, 3 seconds after it shows at most (it shows 4 seconds after it is made at most,
   sooner where its street tiles fail or someone puts a hand on it), once someone moves it or
   closes the panel, or 12 seconds after the answer and the map's code at most: the
   whole chances file, the directory, the other schools' lights, accounts, Flights, the service
   worker (`web/src/app/opening.ts`).

**The small files.** The build writes `data/schools/open/<version>/` (`web/tools/open-files.ts`):
4,093 files of schools and 1,021 of districts, gzipped, found from the id alone
(`web/src/data/open-address.ts`). The version is made from the names of the directory's own files,
so a page never reads another directory's. On Dec 24 they were 5,114 files and 23.1 MB, about 3.5
seconds of the build: the site is then about 819 MB, under Pages' 1 GB.

`npm run perf:open` in `web/` times it, and `web/e2e/open-first.spec.ts` fails if the order is lost.
On Dec 25, on a slow phone (its line 1.6 Mbit/s, its processor held to a quarter), a school's answer
came after 1.9 seconds (11.1 before), its map after 7.8 (24.5) and the country's counts after 21.7
(18.3). Where the live host has no small chance files, the answer comes after 7.9 seconds. The map
opened without a link took what it took before: 4.4 seconds, and 20.2 to its counts.

## /?near

`/?near` is the map's own "Show my area" button as a link (`web/src/app/near-link.ts`, loaded for
that address alone: 811 B). The browser asks the person where they are, as the button does, and the
map goes to their area at the button's zoom. A no, a place off the continental US, or a phone that
does not know leaves the country, and the search field takes the focus with the hint "Type your
town or ZIP code". So does 8 seconds without an answer, though an answer that comes later still
counts. Someone who typed or opened a school meanwhile is left alone. The pinned school does not
open. `near` leaves the address at once, so a reload asks nothing; the place is in no address, in
no request and kept nowhere. A link with a school, a district, a ZIP code or a view beside it opens
that instead.

## The lock

Nothing is written, and `robots.txt` stays `User-agent: *` / `Allow: /`, while the site is
locked: the waitlist on (`VITE_WAITLIST_KIT_FORM`), the code screen in `web/index.html`
(`lock-form`), a base path other than `/`, or a build without data. No page, name list, id file
or `404.html` then (a missing address gets GitHub's own 404 page). The preview's check after the
build fails a locked build that wrote any of them, and an open one with no `404.html` or
`/about/`, or whose school pages do not number the directory's schools.

## Checking a page

`curl -s https://snowlightmap.com/schools/ks/shawnee-mission-east-high-201164001574/` shows the
name, district, town, and the dated status and chance with their `Updated` times, with no script
run (and, in a state outside `ONE_ADDRESS_STATES`, the link to the school on the live map). `curl -s https://snowlightmap.com/schools/ids/2011640.txt`
shows the same lines for each school of that district, by id. After the first deploy with pages, submit
`https://snowlightmap.com/sitemap.xml` in Google Search Console (Sitemaps).
