# Being found by a search

What people type into a search engine before and on a snow day, which page of ours answers it, the
search engines' own rules those pages follow, and the free steps only the owner can take. What each
page is and how it is made: docs/school-pages.md.

## What people type, and the page that answers

Read on Dec 24, 2026, from the suggestions Google
(`https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us&q=…`) and
DuckDuckGo (`https://duckduckgo.com/ac/?q=…`) give as someone types: 52 places in 5 wordings, and
the question forms below. A suggestion shows that people use a wording, not how many do: Google
Trends gave no numbers that day, and it was winter break. The words change in a storm week.

| What is typed                                                             | Our page                                                               | How it answers                                              |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| `<district> closed tomorrow`, `… closed today`, `… schools closed monday` | the district's                                                         | how many of its schools are closed or delayed, by date      |
| `is there school tomorrow <district>`                                     | the district's                                                         | the same, and the description asks that very question       |
| `<county> school closings`, `school closings by county`                   | the county's (new)                                                     | each district with what is posted                           |
| `<town> school closings`                                                  | the town's (new) where several districts share it, else the district's | the same                                                    |
| `nyc schools closed`, `nyc snow day`                                      | New York City's (new)                                                  | all its districts on one page                               |
| `<state> school closings`, `… and delays`, `… by county`                  | the state's                                                            | counts, then its counties, towns and districts              |
| `<school> closed`                                                         | the school's                                                           | its own status by date                                      |
| `snow day chance <place>`, `snow day predictor <place>`                   | the school's, district's, county's, state's                            | the chance where there is one; else when the next one comes |
| `2 hour delay <district>`                                                 | the district's                                                         | "Delayed start Mon, Jan 11 · 2-hour delay: 9 of 9 schools"  |
| `private school closings <city>`                                          | the town's, else the state's private schools                           | private schools listed under their town                     |
| `school closings`, `… near me`, `… map`                                   | the map                                                                | the map                                                     |

No page of ours answers these, and none is made up for them:

- **Initials and short names** (a big district by its letters). A page needs the name people really
  use, checked district by district; the directory has only the legal name, a few of them long or
  odd. The town and county pages help where the district's own name does not.
- **Break calendars and delay bell times** (`… winter break`, `2 hour delay schedule`): we have no
  such data.
- **TV and radio stations' own lists** (`<station> school closings`): the searcher wants the station.
- **Named areas** (`metro detroit`, `long island`): searched, and could be built from county pages
  later. Each needs a checked list of its counties.

## What a visitor sees

Measured on Dec 24 on the live site with a phone's screen, a slowed processor and a slowed 4G
line (headless Chromium, 3 runs a page; not real phones):

| Landing on                                            | First sight of the answer | What it took                                            |
| ----------------------------------------------------- | ------------------------- | ------------------------------------------------------- |
| a school's page, as a person (sent on to the map)     | 14.0 s                    | 1.3 MB, 127 requests                                    |
| a district's page, as a person (sent on to the map)   | 19.4 s                    | 3.5 MB, 149 requests                                    |
| a state's page, as a person (sent on to the bare map) | never                     | 2.8 MB, 99 requests                                     |
| the same pages read in place, as a crawler gets them  | 0.4 to 0.9 s              | 4 to 24 kB (a school's then reads 0.6 MB of live files) |

So a list page now keeps its visitor.

## The rules, from the search engines themselves

Read on Dec 24, 2026.

- **Same page for people and crawlers.** Google calls it a sneaky redirect to show "search engines
  one type of content while redirecting users to something significantly different"
  ([spam policies](https://developers.google.com/search/docs/essentials/spam-policies)). Bing:
  "Showing different content to search crawlers than to users is a manipulative practice"
  ([webmaster guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a)).
- **No pages made only for searches.** The same Google page names doorway pages and scaled content.
  So a county or town page exists only where it says what no district's page does.
- **One address for one thing.** A canonical address names it
  ([consolidate duplicate URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)).
  The map's `/?school=…` addresses all name `/`.
- **`lastmod` is the last significant change**, and Google uses it only when it is "consistently and
  verifiably" right
  ([build a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap));
  Bing may disregard dates always set to now
  ([lastmod](https://blogs.bing.com/webmaster/2023/2/The-Importance-of-Setting-the-lastmod-Tag-in-Your-Sitemap/)).
  A sitemap holds at most 50,000 addresses and 50 MB.
- **Titles and descriptions** are short, different on each page and true of it
  ([title links](https://developers.google.com/search/docs/appearance/title-link),
  [snippets](https://developers.google.com/search/docs/appearance/snippet)). Neither has a length
  limit; what does not fit is cut, so the place comes first.
- **Structured data** says only what the page shows
  ([policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)).
  Google shows breadcrumbs
  ([breadcrumb](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb))
  and reads the site's name from the home page's `WebSite`
  ([site names](https://developers.google.com/search/docs/appearance/site-names)). It shows nothing
  extra for a school or a web page, and no longer has a kind for special announcements.
- **Links** are plain `<a href>` elements, and each page is linked from another
  ([crawlable links](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)).

No rule promises a place in the results: a page can follow all of them and not be shown.

## The owner's free steps

Nobody else can take these: they need the owner's own accounts. None costs money.

1. **Google Search Console** (`https://search.google.com/search-console`). Check that
   `snowlightmap.com` is there as a domain property.
2. In it, open **Sitemaps** and enter `https://snowlightmap.com/sitemap.xml`. If it is there
   already, look that it says "Success".
3. Open **Security & Manual Actions**, then **Manual actions**. It should say "No issues detected".
4. Open **Indexing**, then **Pages**. Look how many pages are indexed, and the reasons for the rest.
   Look again a week after the new pages are live.
5. Paste these into the box at the top (**URL inspection**) and press **Request indexing** for each:
   the home page, `/schools/`, and the state pages with the most snow. A few a day is enough: the
   sitemap covers the rest.
6. In late January open **Performance**. It lists the words people typed, and which page they saw.
   That is the best source for the next names to add.
7. **Bing Webmaster Tools** (`https://www.bing.com/webmasters`). Sign in, choose **Import from
   Google Search Console**, then look that the sitemap is listed.
   [DuckDuckGo](https://duckduckgo.com/duckduckgo-help-pages/results/sources) takes most of its
   links from Bing, and [Yahoo](https://help.yahoo.com/kb/SLN2217.html) asks for this very step.
