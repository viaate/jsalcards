# School pages

On the open site, every deploy also writes one plain HTML page for each school on the map, each
district, each state and each state's private schools, and each county and town that has more
than one school district, with the sitemaps, `robots.txt` and `/llms.txt`, so search engines and
AI tools can read and index each on its own. What people search for, which page answers it, and
the search engines' rules these pages follow: docs/search.md.

## What is built

| Address                             | What it is                                                                                                                                                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/schools/`                         | every state                                                                                                                                                                                                                                                      |
| `/schools/<st>/`                    | a state: its status and chance together, its counties, towns and districts (and any public school outside one), each district with what is posted and its chance                                                                                                 |
| `/schools/<st>/private/`            | a state's private schools                                                                                                                                                                                                                                        |
| `/schools/<st>/<name>-<NCES id>/`   | a school                                                                                                                                                                                                                                                         |
| `/districts/<st>/<name>-<NCES id>/` | a district: how many of its schools have which status, its chance, its past winters, every school of it, and the counties and towns they are in                                                                                                                  |
| `/counties/<st>/<name>/`            | a county with more than one school district (below)                                                                                                                                                                                                              |
| `/towns/<st>/<name>/`               | a town with more than one school district (below)                                                                                                                                                                                                                |
| `/schools/<st>/names/<ab>.txt`      | plain text for tools: a state's schools whose names start with `<ab>` (letters and digits only, lower case), one line each, `name \| city \| grades \| Public or Private \| page`; a list over 16,000 B points to longer ones by the next letter (in no sitemap) |
| `/schools/ids/<key>.txt`            | plain text for tools: the schools whose NCES ids start with `<key>`, one line each, `NCES id \| name \| city, state \| latest status · Updated time \| snow day chance · Updated time \| page` (below; in no sitemap)                                            |
| `/404.html`                         | what GitHub Pages serves for any address with no file: how to find a school (below)                                                                                                                                                                              |
| `/sitemap.xml`, `/sitemaps/*.xml`   | every page but the second one of a school (below), with its lastmod                                                                                                                                                                                              |
| `/robots.txt`                       | every crawler let in, the main AI crawlers by name, the sitemap                                                                                                                                                                                                  |
| `/llms.txt`                         | what the site is, how to tell a user when the data was last updated and where to check it, never to guess a page's address, the name lists and id files, and the credit request                                                                                  |

A school's page says its latest status and its chance of a snow day as Snowlight had them when
the site was built, each line dated and with its `Updated` time (the live file's `generated_at`,
in the school's own time zone). Where the live files could not be read, are for another
directory, are more than 90 minutes old, or the school has no time zone, the page says the status
or the chance is on the live map instead. Where the file gives no chance, as over winter break, the
page says when the next one comes, in the panel's own rule and nearly its words
(`app/chance.ts` `waitInput`, `copy-pages.ts` `waiting`: "Most schools are on winter break. Snow
day chances are back Sun, Jan 3."), or that a status is already posted. Under the chance is the one plain reason the school
panel shows for it (`chanceView`'s why headline, from the same predictions file and the standing
file it names, which `fetch-live.mjs` fetches too), and none where the panel shows none or its
reason points at the panel's rows; then, only under a chance, one sentence on what the forecast is
for: the school as the federal directory lists it, one entry, with its grades and address. Under
the status is how many days this school year the school had one (`live/season.json`, the line the
panel shows), where that file counts any. A school page ends with when it was built, and the note
for tools that keep old copies. No page carries a credit,
source or license line: the credit request is in `/llms.txt` alone (the owner's ruling of Nov 30).

Under the map link, a school's page and its district's page have a section headed "Past winters"
(`history.ts`): what that standing file says of the district (a private school's own row), in the
words the school panel's why gives it (`app/steps.ts`): for each kind of alert (winter advisory,
storm warning, cold warning), how often it comes here and the snow usual on its days (the place
row's title and count, and the snow row's usual), then the district's past days of the kind (the
habit box's title, key, lead and text). The parts that speak of a day's chance (the place row's
last sentence, the habit box's ending) are left out, so the section reads the same from build to
build until the predictions file names a new standing file. It gives pages that otherwise differ
only in their names and addresses facts of their own (Search Console's "Crawled - currently not
indexed", Dec 5). The usual snow is left out where the file says it was topped up from the region or the country
(`flags`: a Florida page once said 1.4 inches of snow was usual), and where such days almost never
come. There is no section where the standing file could not be read, is for another
directory than the predictions file's (or that file for another than the pages'), or says
nothing of the district.

### Counties and towns

`places.ts`. A county or a town has a page only when two or more districts with a regular public
school (not charter or online alone) have schools there: with one district its page would say again
what the district's page says. A prison system, a county's office of education or another agency
the federal list has as a district (`AGENCY`) is no second one. A town and a county of which each
holds nine tenths of the other's schools are one place: over 60 schools the town has the page
(Brooklyn, not Kings County), else the county. Each
lists its districts, with how many of their schools are there, what is posted and each one's
chance; its private, charter and online schools; and, up to 60 schools, every school. A town is the
town of the school's address, its name the spelling most schools give, without schools whose ZIP
code is far from the rest (another town of that name); New York City is its five
counties. On the directory of Oct 14: 2,101 counties and 2,741 towns.

### Statuses and chances together

`lines.ts` `placeStatus` and `placeChance`. A district, county, town or state says how many of its
schools have each status ("Closed Mon, Jan 11: 43 of 45 schools"), or that nothing is posted, and
only when every school's status can be told. Its chance is from the lowest to the highest of its
districts' for the earliest day any gives one. A day that more than half a place's schools have a
status for is decided: its page and the lists give no chance for that day. Where some have one, the
line says the chance is "where nothing is posted yet". A place in two time zones tells the time most
of its schools are on.

### Two pages of one school

`build.ts` `samePages`. The federal list has some private schools twice (one name, street and
town, and grades that meet), and a district whose one school has its name says no more than the school's page. Both pages
stay open; the canonical address names one, and the sitemaps list that one alone. The lists link
such a school, not its district. On the directory of Oct 14: 247 private pages and 2,670 district
pages.

### Dates

A page's `lastmod` and its JSON-LD `dateModified` are when what it says last changed (the posting's
time, the time of the last different chance, or the start of the day it speaks of; `lines.ts`
`changed`), not when a file was last read: Google and Bing ignore dates that move with nothing new
(docs/search.md). What the live files do not say is missed: a status taken back, or one posted with
no time, leaves the date as it was.

### Going on to the map

A school's and a district's page send a visitor with a script on to the map, that school or
district open; a reader that names itself as a crawler (`render.ts` `CRAWLERS`) stays. Lists (states,
counties, towns, private schools) send nobody anywhere: the map has no view of them.

The pages are written by `web/tools/school-pages.ts` (with `web/src/pages/`) at the end of
`vite build`, from the directory `npm run stage` staged and the live files
`web/scripts/fetch-live.mjs` fetched into `web/.live/` just before (the preview's build step).
The writing itself runs in a Node process of its own (`web/tools/school-pages-writer.ts`), which
loads `web/src/pages/` from source with Node's loader alone, whatever process runs the build: the
e2e specs build in Playwright's workers, whose loader once handed a build a module it was still
writing, empty (CI, Dec 7 and Dec 12).
They are rebuilt with every deploy, and the site is deployed about every 5 minutes (below), so
the raw HTML that crawlers and AI tools read is at most about 10 minutes behind the live files.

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
  `Updated` times, a status of several lines joined by `; `, and where the page points to the
  live map, its same words. They are rebuilt with every deploy, as the pages are, and are in no
  sitemap. The open build of Dec 1 (directory of Oct 14, live files of that hour): 18,951 files
  (18,227 districts, 724 private keys), 41,426,295 B together; the largest 262,747 B
  (`0622710.txt`, Los Angeles Unified, 783 schools), the median district's 862 B, the largest
  private one 112,661 B. With them the site is 695,337,557 B in 166,537 files, under Pages' 1 GB.
- **`/404.html`** (`site-files.ts` `notFoundPage`, 1,717 B), which GitHub Pages serves for every
  address with no file. Its markup says how to find a school: by name through
  `/schools/<st>/names/<ab>.txt`, by NCES id through `/schools/ids/<key>.txt`, or from
  `/schools/`. Its one inline script, for a visitor or tool with JavaScript on at
  `/schools/<st>/<anything>-<id>/` (or `/schools/<st>/<id>/`), with a 12-digit public id or an
  8-character private one, reads the id's file and goes to the page its line names. It is not
  indexed, carries no credit line, and is written apart from `index.html` and the map's scripts.
- **`/llms.txt`** names the id files beside the name lists, and says: "Never guess a page's
  address; take it from the name lists or the id files."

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

- **How often.** One dispatch per live-ingest run the watches start: about 12 an hour, at most
  15 in any hour. A run takes about 4.7 minutes (3.5 build, 1.2 deploy: runs 46499938773 and
  46509347155), so runs follow each other about every 5 minutes.
- **Never a pile.** `preview.yml`'s concurrency group (`pages`, `cancel-in-progress: false`)
  keeps one run going and one waiting; a newer dispatch replaces the waiting one, which GitHub
  cancels before it starts (it built nothing and deployed nothing). A running deploy is never
  cancelled. A push's run and a dispatch's share the group, and each builds the branch's head.
- **Default branch only.** `workflow_dispatch` takes `ref` alone (its one input,
  `date_past_mismatch`, stays false), and the build job runs only on the default branch.
- **GitHub's limits.** "GitHub Pages sites have a soft limit of 10 builds per hour. This limit
  does not apply if you build and publish your site with a custom GitHub Actions workflow"
  ([GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
  read Nov 30), and this site is published by one. The same page: a deployment times out after
  10 minutes (ours are in progress 33 to 81 s), a published site may be at most 1 GB (642.6 MB, 147,583 files, Dec 1; the pages alone, with counties, towns and breadcrumbs, 736 MB in 170,490 files, Dec 24), and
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

On the open site built with a live root (as deployed), each school page also names
`/pages/live.<hash>.js` (`web/src/pages/live.ts`, bundled on its own by the plugin with the live
roots and the directory's stamp; about 43 kB, 15 kB gzipped). The map's scripts are untouched,
its first script among them. For a visitor with JavaScript on, it reads `live/closings.json`
and `predictions/latest.json` from the live root the map reads (its second root when the first
cannot be reached), when the page is shown and then every 5 minutes while it is, and works the
status and chance lines out again with the build's own rules (`web/src/pages/lines.ts`) at the
visitor's time, each with its `Updated` time. Until both files are read, and while either is for
another directory than the page's, the page stays as built, and so does a section whose file is
the one it was built from (its reason under the chance too). A section from a newer file says
its lines, its time and the sentence of what the forecast is for (gone when there is no forecast now), but not the chance's plain
reason: that needs the panel's whole why and the standing file, so the script leaves it to the
live map (the build passes `reasonOf` to `chanceBlock`; the script does not, and carries none
of it). A line that cannot be said then (a file more than 90 minutes old) gives way to the
words pointing to the live map, as at the build. The `<main>` of a school page carries `data-school` and `data-district` (the school's and
its district's positions in the directory) for it. District pages carry no script. Each refresh
asks for both files with `cache: no-cache`, so an unchanged file is a 304; a changed chances file
is about 673 kB gzipped, as the map's own read of it.

## The lock

Nothing is written, and `robots.txt` stays `User-agent: *` / `Allow: /`, while the site is
locked: the waitlist on (`VITE_WAITLIST_KIT_FORM`), the code screen in `web/index.html`
(`lock-form`), a base path other than `/`, or a build without data. No page, name list, id file
or `404.html` then (a missing address gets GitHub's own 404 page). The preview's check after the
build fails a locked build that wrote any of them, and an open one with no `404.html` or whose
school pages do not number the directory's schools.

## Checking a page

`curl -s https://snowlightmap.com/schools/ks/shawnee-mission-east-high-201164001574/` shows the
name, district, town, the dated status and chance with their `Updated` times, and the link to the
school on the live map, with no script run. `curl -s https://snowlightmap.com/schools/ids/2011640.txt`
shows the same lines for each school of that district, by id. The owner's free
steps in the search engines' own tools are in docs/search.md.
