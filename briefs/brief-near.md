# Lane "near": a search like "school closings near me" lands on your own area

Never stop to ask. Decide, and write the decision in your report.

## Why

Search Console shows how people find the site. Most of them type no place at all: "school closings", "is school closed today", "is there school tomorrow", "school closings and delays for tomorrow near me". Google works out where they are and shows one of our district or school pages from around there, at the bottom of its first page. Others type a town, county or state: "<town> school closings", "schools closed tomorrow in <state>". For those we stand far down.

What they get today does not answer them:

- A district's page speaks of that one district. It does not say what is closed around it.
- A state's page is a list of district names. It never says what is closed today.
- `/schools/` is a list of states. Nothing takes a visitor to the place they are in.
- The front page opens on the whole country.

And the same place has two addresses in Google: the clean page and the map's own (`/?school=`, `/?district=`). The map's are shown more often in what we can see, and almost nobody picks them. The lane "search" (branch `side/search`, orders in briefs/brief-search.md) gives them a canonical link. You build on it.

## What to build

Branch `side/near`. Start from the newest `side/search`; it is still being built, so start from d9de8c6c29675ce020c7b907046eecb6b398f1ae if it is not there yet, and merge `side/search` before each push and once more at the end. One commit per numbered part.

1. **State pages say what is closed.** At the top, before the list of districts: the districts and private schools with a closing, delay, early dismissal or remote day posted for today and for the next school day, each with its status and a link to its page, in the site's own words, with the time it was read. When nothing is posted, one line says so. A long list is grouped by county or by letter, whole, never cut without saying so.
2. **District and school pages say what is closed near here.** A short section "Near here": the nearest districts (about 8, by distance, across state lines too) with what is posted for each, linked. It stands under the page's own status. When the live files can't be read, the section keeps to names and links.
3. **`/?near`: the map at your own place.** Opening this address asks for the location as the locate button does and shows the map there, close enough to tell the schools apart. No answer or a no: the country stays, and the search field is ready with a hint to type a town. The place never leaves the phone or computer, as today. Reuse the locate code. The front page itself still opens as it does now.
4. **`/schools/` starts with "School closings near you"** and one button, "Show my area", that opens `/?near`; the states stand below it. The same button stands at the top of the state pages. The front page's own links (part 2 of the search lane) lead here.
5. **Titles and first lines that answer the question.** For a district: what is closed today and tomorrow there, with town and state, in the words people type ("school closings", "closed today", "snow day chance"). For a state: "School closings in <state> today and tomorrow". The first sentence of a page answers "is it closed?", with its day. No date in a title, since Google may keep it for weeks. No title that promises what the page doesn't show. No word stuffed in twice.
6. **Links between neighbors** come with part 2. Check that every district and school page can be reached from `/schools/` in at most four clicks.

## Rules for the pages

- No new kinds of pages: no county, town or topic pages. What a county or town search needs goes onto the pages that exist (the county and the towns a district serves may be named on its page, from the federal directory).
- The pages' look stays as it is.
- What a page says comes from the same live files and the same code as today, with the same age limits. A closing that the map doesn't show is never on a page.
- The first script stays under 28,820 bytes gzipped and the front page's HTML under 16,000; another branch that lands on Jan 2 brings them to 28,626 and 15,827, and side/search takes some of the rest. Put `/?near` behind a script that loads only for that address.
- The site stays under Pages' 1 GB (say what your parts add), and the build takes at most 15 seconds longer.
- lastmod follows the search lane's honest rule. A change in "Near here" alone does not move it.
- The copy lint stays as strict as it is. Public words are plain, for a 12-year-old. List all new ones in your report.

## Prove it

- Tests for each part, with a made-up storm day too: a state with 0, 1 and 400 closings; a district at a state line; a private school; the live files missing, old, or for another directory; the location allowed, refused, slow, and outside the country.
- A rehearsal build with the real closings of a past storm day from the public record: time, size, and ten pages read by eye.
- Phone and desktop pictures of a state page, a district page, `/schools/` and `/?near`, with made-up schools only.
- GitHub's CI green on `side/near`. Then `side/near-l4`: `side/near` merged with eadff9c01bcd9ab8347513215164b04151d1022b (what lands on Jan 2), green too.

## Report

`REPORT-near.md` on `side/near-report` (one orphan commit, [skip ci]): the shas, what a visitor sees now, all new words, sizes and times, what you checked, what you did not, how it lands and the way back. It must be ready by December 31.
