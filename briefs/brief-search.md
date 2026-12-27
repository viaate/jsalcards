# Lane "search": Google, Bing and AI assistants can find Snowlight

Never stop to ask. Decide, and write the decision in your report.

## Why

An AI assistant told the owner that only the front page of snowlightmap.com is indexed, and it recommends other sites for "will I have a snow day". The site has 118,211 school pages, 18,227 district pages and 100 state pages, an open robots.txt, sitemaps and /llms.txt. What was measured on the live site on Dec 27, 2026:

1. **The front page tells a search engine almost nothing.** Its title is the one word "Snowlight". Once its scripts have run it shows about ten words, and its only four links go to map credits. Nothing on it links to /schools/, so every page below is reachable from the sitemap alone.
2. **Every school page claims to change every 5 minutes.** All 118,211 lastmod values in the sitemaps are the last build's time. Google uses lastmod only if it is "consistently and verifiably accurate" and means "the last significant update" (https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
3. **One district has several addresses.** A web search shows addresses such as `/?at=32.193,-83.207,8.43&district=1301770` beside `/districts/<st>/<name>-<id>/`. The map's addresses carry no canonical link.
4. **The first words of each school page are a note for tools** ("Page built ... load the page again with ?t="), so they can become the text under the search result.
5. On Dec 5 Search Console said "Crawled - currently not indexed" for school pages.
6. Nothing tells Bing (and what reads Bing) about changed pages.

Check each of these yourself first. If one is wrong, say so.

## What to build

Base: the live commit d9de8c6c29675ce020c7b907046eecb6b398f1ae. Branch: `side/search`. One commit per numbered part, so each can be taken or left.

1. **Front page words.** Title about "Snow day chance and school closings map | Snowlight" (under 60 characters), a description that says what a visitor gets in plain words, and a WebSite JSON-LD block if it fits. The name on the screen, the wordmark, the app's name on a Home Screen and the picture of a shared link stay "Snowlight". Do not use the name of another product as ours.
2. **Links from the front page.** Real `<a href>` links in the served HTML to `/schools/` and what helps most beside it, in a place a visitor can really reach (for example the menu), never hidden text. The map must look the same when nothing is opened.
3. **One address per place.** On `?school=` and `?district=` the page sets a canonical link to that school's or district's own page; with only `?at=` or other view parameters it is `https://snowlightmap.com/`. Exactly one canonical at any moment, and none on `?privacy`, `?terms` that points elsewhere. Reuse the page address code; do not guess an address.
4. **Honest lastmod.** A page's lastmod moves only when its content really changed: a closing, delay or remote day posted or taken down, a new day's chance, or a new standing file. If a build can't know, leave lastmod out. The JSON-LD dateModified follows the same rule; the visible "Updated" time stays.
5. **The tools' note.** Keep it readable for tools and mark it `data-nosnippet`, or move it to the page's end.
6. **Sitemaps by state,** so Search Console can show per state what is indexed; the state and district sitemaps first in the index.
7. **IndexNow** (https://www.indexnow.org/documentation): a key file and a small step that sends only addresses whose content changed since the last build, at most 10,000 a day, never from a pull request or a side branch, with its own time limit, and never failing the build. Off by a switch in a file of the repository; the lead turns it on.

**Do not** make new kinds of pages (no county, town or topic pages), do not restyle the school pages, and do not take pages away. If your numbers say that some of the pages should leave the index (for example preschools), write that in the report with numbers.

## Limits

- First script at most 28,820 bytes gzipped, front page HTML at most 16,000 gzipped. Both are nearly used up: another branch that lands on Jan 2 brings the HTML to 15,827 and the script to 28,626. So parts 1 to 3 may add at most about 120 bytes to the HTML and 150 to the first script, gzipped. Put the canonical code where the panels are loaded, not in the first script.
- The site must stay under Pages' 1 GB, and the build may take at most 10 seconds longer.
- The copy lint stays as strict as it is. New public words are plain, for a 12-year-old. List them in your report.
- The iPhone app reads some of the site's words: run `ios/tools/check-ios.mjs` and say what it says.

## Prove it

- Tests for each part, and the whole of GitHub's CI green on `side/search`.
- A script that opens the built site with scripts on, as Google's crawler does, and prints title, canonical and links for: the front page, `?school=`, `?district=`, `?at=`, `?privacy`, a school page, a district page, a state page.
- Then `side/search-l4`: `side/search` merged with eadff9c01bcd9ab8347513215164b04151d1022b (what lands on Jan 2), CI green too.

## Report

`REPORT-search.md` on `side/search-report` (one orphan commit, [skip ci]): the shas, what changed for a visitor, all new words, what you checked, what you did not, the way back, and a short list of what only the owner can do in Google Search Console and Bing Webmaster Tools, each step checked against those companies' own help pages.
