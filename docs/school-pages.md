# School pages

On the open site, every deploy also writes one plain HTML page for each school on the map, each
district, each state and each state's private schools, with the sitemaps, `robots.txt` and
`/llms.txt`, so search engines and AI tools can read and index each school on its own.

## What is built

| Address | What it is |
|---|---|
| `/schools/` | every state |
| `/schools/<st>/` | a state: its districts (and any public school outside one) |
| `/schools/<st>/private/` | a state's private schools |
| `/schools/<st>/<name>-<NCES id>/` | a school |
| `/districts/<st>/<name>-<NCES id>/` | a district: every school of it |
| `/schools/<st>/names/<ab>.txt` | plain text for tools: a state's schools whose names start with `<ab>` (letters and digits only, lower case), one line each, `name \| city \| grades \| Public or Private \| page`; a list over 16,000 B points to longer ones by the next letter (in no sitemap) |
| `/sitemap.xml`, `/sitemaps/*.xml` | every page, with its lastmod |
| `/robots.txt` | every crawler let in, the main AI crawlers by name, the sitemap |
| `/llms.txt` | what the site is, how to tell a user when the data was last updated and where to check it, and the credit request |

A school's page says its latest status and its chance of a snow day as Snowlight had them when
the site was built, each line dated and with its `Updated` time (the live file's `generated_at`,
in the school's own time zone). Where the live files could not be read, are for another
directory, are more than 90 minutes old, or the school has no time zone, the page says the status
or the chance is on the live map instead. Under the chance is the one plain reason the school
panel shows for it (`chanceView`'s why headline, from the same predictions file and the standing
file it names, which `fetch-live.mjs` fetches too), and none where the panel shows none or its
reason points at the panel's rows; then one sentence on what the forecast is for: the school as
the federal directory lists it, one entry, with its grades and address. No page carries a credit,
source or license line: the credit request is in `/llms.txt` alone (the owner's ruling of Nov 30).

The pages are written by `web/tools/school-pages.ts` (with `web/src/pages/`) at the end of
`vite build`, from the directory `npm run stage` staged and the live files
`web/scripts/fetch-live.mjs` fetched into `web/.live/` just before (the preview's build step).
They are rebuilt with every deploy, and the site is deployed about every 5 minutes (below), so
the raw HTML that crawlers and AI tools read is at most about 10 minutes behind the live files.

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
its lines, its time and the sentence of what the forecast is for, but not the chance's plain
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
(`lock-form`), a base path other than `/`, or a build without data. The preview's check after the
build fails a locked build that wrote any page, and an open one whose school pages do not number
the directory's schools.

## Checking a page

`curl -s https://snowlightmap.com/schools/ks/shawnee-mission-east-high-201164001574/` shows the
name, district, town, the dated status and chance with their `Updated` times, and the link to the
school on the live map, with no script run. After the first deploy with pages, submit
`https://snowlightmap.com/sitemap.xml` in Google Search Console (Sitemaps).
