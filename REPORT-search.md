# Search lane report

**Result: all seven parts are done, and every GitHub check is green on both branches.**

| Branch | Commit |
|---|---|
| `side/search` | `a84b30b74fdd7e994bb027e41e6f0f5eff94a409` (8 commits on `d9de8c6`) |
| `side/search-l4` | `18c9ae6ac8fcc9b30f6ff0a0ae1eecde22a6d595` (`side/search` merged with `eadff9c`) |

IndexNow is off. Nothing was sent to any search engine. Pushes that ran CI: 3 of 5.

## Decide before merging

1. **People are still sent off school and district pages to the map, and crawlers are not.** This was
   so before; I kept it. Google's spam rules forbid redirects meant to deceive. Ours leads to the same
   school's live view, so I judge the risk low, but it is a risk. Removing it is one line in `render.ts`.
2. **The menu has two more rows** (words below). It is the only change to how the map looks, and only
   with the menu open.
3. **IndexNow**: to turn it on, set `"on": true` in `web/indexnow.json`. Sending starts the next UTC
   day, because the first day has no count to go by.

## The parts

| Part | Commit | What is now true |
|---|---|---|
| 0 (extra) | `9a51132` | Front page HTML is about 260 B lighter, to make room for parts 1 to 3. |
| 1 Front page words | `c198107` | New title, description and WebSite data. Wordmark, Home Screen name and shared picture still say Snowlight. |
| 2 Links | `5e2420f` | Real links to `/schools/` and `/?how` in the served HTML; the menu shows those same links. |
| 3 One address | `055e054` | One canonical link at any moment, added by code that loads with the panels. |
| 4 Lastmod | `92e4909` | Moves only when a page really changed; left out where a build cannot know. JSON-LD follows it. |
| 5 Tools' note | `6d9c975` | Stays at the top of the page, marked `data-nosnippet`. |
| 6 Sitemaps | `a9c8f73` | `states.xml`, then `districts-<st>.xml`, then `schools-<st>.xml` (99 files). |
| 7 IndexNow | `a84b30b` | Key file, switch, picker and one send step after the deploy. Off. |

**What a visitor notices:** the browser tab's new title; the two menu rows; and `/schools/` and the state
lists now stay open for someone who follows a link from our own site. Before, every person was sent back
to the map, so the new menu link would have led nowhere.

## All new public words

- Title: "Snow day chance and school closings map | Snowlight"
- Description: "See the chance of a snow day at your school, and a live US map of school closings, delays and remote days."
- Menu and front page links: "Schools by state", "How Snowlight guesses"

## The brief's findings, checked

They hold, with these corrections:

- The old lastmod was the closings file's own time, not the build's. Still wrong, for the same reason.
- The front page HTML was already 15,986 B gzipped, not 15,827, so there was almost no room. Hence part 0.
- What Search Console shows cannot be checked from here.
- **No page is for a preschool only**, so there is no such group to take out of the index. Of 118,211
  schools, 2,129 stop at kindergarten (grades PK to K), 441 at PK to TK, 330 have K alone, 31 have
  TK alone or K to TK, and 76 have no grades. I would take none out now. The new sitemaps show
  per state what Google indexes; decide on those numbers.

## How lastmod works, and its limits

- It moves for: a closing, delay, remote day or early dismissal posted, changed, taken down or over; a
  chance for another day; new facts, by a new directory or standing file.
- It does not move when only the number of the chance or its reason text changes on the same day.
- A new day's chance moves nearly every page at once. That is the brief's rule, and it is true.
- **The first deploy has no lastmod at all.** Each page gets one when it first changes.
- Each build leaves a record (5.4 MB, 1.75 MB gzipped) in the Actions cache. On a busy day there is one
  for each build that found a change, perhaps 500 MB a day. GitHub drops old ones by itself, but they share the
  repository's cache space with the other jobs. If the record is lost, lastmod is left out until pages change.
- A file a build cannot read changes nothing. A trial run found that an unread predictions file had marked
  every page as changed (the past winters drop off the page then). Fixed, with a test.

## IndexNow's rules

- At most 10,000 addresses a UTC day; at most 3,000 of them for anything but a status, so the evening all
  chances turn to a new day leaves room for closings. Statuses go first, then the highest chances.
- The count is saved before anything is sent, so it cannot fall behind. A failed send is not tried again.
- The step runs only in the deploy job, after the deploy. The script also refuses pull requests, other
  branches and any computer that is not GitHub's. Each step has a 1-minute limit and cannot fail the deploy.

## Limits

| | Limit | `side/search` | `side/search-l4` |
|---|---|---|---|
| Front page HTML, gzipped | 16,000 B | 15,914 B | 15,919 B |
| First script, gzipped | 28,820 B | 28,793 B | 28,792 B |
| Whole site | 1 GB | 812.8 MB | 796.4 MB |
| School pages' build time | +10 s | about +0.6 s (22.4 to 23.0 s) | not compared |

The site sizes are without lastmod; with it on every page they grow by about 6 MB.

## Checked

- CI on GitHub: every check passed on both commits above (web, all browser tests, perf, api, pipeline, storm drill). The live-site jobs are skipped on side branches, as they should be.
- Here: unit tests, `check`, ESLint, Prettier and the copy lint on both branches (the lint was not loosened;
  its string count now includes the new words' file). On `side/search` also the preview workflow's own tests,
  and the browser tests for school pages, smoke, app shell, install and legal pages on desktop.
- `node ios/tools/check-ios.mjs`: "check-ios: clean" (on both branches).
- `node web/scripts/crawler-view.mjs <dist>` on real-data builds of both branches, scripts on:

| Address | Title | Canonical |
|---|---|---|
| `/` | the new title | `/` |
| `/?school=<id>` | the school's | the school's own page |
| `/?district=<id>` | the district's | the district's own page |
| `/?at=…` | the new title | `/` |
| `/?privacy` | the new title | `/?privacy` |
| a school, district or state page | its own | itself |

  Each address also has the links to `/schools/` and `/?how`, or for the made pages, their own links up and down.
- The canonical address equals a page the build really writes for all 118,211 schools and 18,227 districts.
- A trial of two school days in a row on the real directory with made-up chances: the first build dated
  nothing, the next dated all 136,438 pages and picked exactly 3,000 addresses.

## Not checked

- `preview.yml` cannot run from a side branch. The cache and IndexNow steps are covered by tests of the file
  only. After the merge, look at the second deploy: its log line `school pages:` should show `changed` far below the page count.
- No request was made to IndexNow, so the key has never been accepted by it.
- `/?privacy`, `/?terms` and `/?how` keep the front page's title. Not in the brief, so left.
- Google's own rendering. Only the owner can see it, with the steps below.

## The way back

- IndexNow: `"on": false`.
- Any one part: revert its commit. Parts 4 to 7 touch the same files, so take the later ones out first.
- All of it: revert the merge. Nothing outside the repository needs undoing; the caches age out.
- The old names (`/sitemaps/schools-1.xml` and so on) are gone after the merge. `/sitemap.xml` stays and lists the new ones.

## What only the owner can do

Each step was read on the company's own help page on Dec 27.

**Google Search Console**
1. If the site is not there yet: open the property list, **+ Add property**, Domain, and verify by the DNS
   record it gives. Leave that record in place. ([add](https://support.google.com/webmasters/answer/34592), [verify](https://support.google.com/webmasters/answer/9008080))
2. **Sitemaps**: put `https://snowlightmap.com/sitemap.xml` in "Add a new sitemap" and press **Submit**. To follow
   states one by one, submit the state files too, such as `https://snowlightmap.com/sitemaps/schools-ny.xml`. ([help](https://support.google.com/webmasters/answer/7451001))
3. After a week or two, **Page indexing**: use the filter above the chart to pick one sitemap. Google's page says
   "Specific sitemap URL"; it does not say whether files known only through the index are offered, hence step 2. ([help](https://support.google.com/webmasters/answer/7440203))
4. **URL Inspection**: enter the front page, then **Test live URL**, then **Request indexing**. Do the same for
   `/schools/` and one school. There is a daily limit. ([help](https://support.google.com/webmasters/answer/9012289))
5. Now and then: **Settings, Crawl stats**. The host status should be green. ([help](https://support.google.com/webmasters/answer/9679690))

**Bing Webmaster Tools**
1. Sign in and choose **Import** from Google Search Console. That adds the site and verifies it. Or add it by hand and
   follow the steps shown. Numbers take about 48 hours. ([help](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b))
2. **Sitemaps**: check that `sitemap.xml` came along; if not, press **Submit sitemaps**. ([help](https://www.bing.com/webmasters/help/sitemaps-3b5cf6ed))
3. Once IndexNow is on, its page there should show the addresses Bing received. ([help](https://www.bing.com/indexnow/getstarted))
