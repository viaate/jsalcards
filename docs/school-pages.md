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
They are rebuilt with every deploy, and only then.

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
