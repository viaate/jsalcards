# Winter road reports: the collector

A small program that reads official winter road reports, keeps their history, and shows it as a table. It is there to answer one question later: do road conditions say something about a snow day that the forecast doesn't? Nothing here is part of the website, and the snow day chance does not use it.

It needs Python 3.9 or newer and nothing else. It runs on a Mac and on Linux.

## Run it

```sh
python3 collect.py run --to ~/road-reports                     # goes on until you stop it
python3 collect.py show --to ~/road-reports --area kansas-city # how are the roads, how old are the reports
python3 collect.py check                                       # does every source answer? (stores nothing)
```

| Command | What it does |
| --- | --- |
| `run` | Asks each source at its own pace, for ever. |
| `once` | Asks every source that is due, then ends. |
| `show` | A table for `--area kansas-city`, a state (`--area mo`) or `--area all`. `--at 2027-01-05T11:00Z` shows a past moment. |
| `check` | Asks every source now. With `--to` it tells from the history how the collector is doing, and asks nobody. |
| `export --out FOLDER` | One packed file per day (`.jsonl.gz`), one for the road lines, one for the calls. |
| `sources` | Every source with its credit, licence and pace. |

`--only iowa,oregon` asks only these. `--also NAME` asks one that is switched off.

**Stop it:** Ctrl-C, `kill`, or close its window. It finishes what it is writing and ends. A crash or a power cut is no harm: a reading is stored whole or not at all, and the next start goes on from there. A second copy for the same folder sees the first one and ends.

**Delete everything it keeps:** stop it, then delete the folder you gave with `--to` (`rm -r ~/road-reports`). It writes nowhere else.

## What it keeps

- `roads.sqlite`: the history. A report is stored when it changes, with the time we read it and the time the source gives. Once a day everything is stored in full. So any past moment can be put together again.
- `collector.log`: what happened, at most 3 MB.

**Size:** 3 MB on the first day. A whole winter stays under 100 MB, worked out for six months that are each as busy as January 2024 was in Iowa (27 bytes a change, half a million changes a month). It reads about 125 MB a day from the internet, up to 200 MB in a storm. More than half of that is Iowa's file, which can't be had smaller.

## The scale

| Value | Name | Meaning |
| --- | --- | --- |
| 0 | no report | The source says nothing, or its report is too old to believe. **Never the same as clear.** |
| 1 | clear | Dry, wet or "seasonal" |
| 2 | partly covered | Snow, ice, slush or frost on a part |
| 3 | covered | Snow, ice, slush or frost all over |
| 4 | travel not advised | |
| 5 | closed | |

- A word the program doesn't know gets no value. It is kept and marked "words not known".
- A road that disappears from a list is "no longer listed", never clear.
- `show` calls a report too old after 36 hours by its own time (24 in Kansas). The history still has it.
- When we could not read a source for two rounds, all its roads read "no report".
- When a feed goes on answering but nobody fills it any more, its roads read "no report" after 3 hours. The table then says "the feed stands still".
- A weather station looks at one spot, so snow there is "partly covered" and never more.
- A plow that passed is not a road condition. It has no value.
- **Never write that a road or a drive is "safe".** No source says that.

## Sources

Read on December 28, 2026. `python3 collect.py sources` prints the same with the pages where the terms are.

### Switched on

| Name | What | Every | Licence | Credit line |
| --- | --- | --- | --- | --- |
| `midwest` | Highways of Missouri, Kansas, Nebraska, Illinois, Minnesota and South Dakota, in one feed by Iowa's road department | 10 min | [CC BY 4.0](https://www.arcgis.com/home/item.html?id=c8475c490fd24aee8bdbbe5b2c0392c4) | Winter road conditions: Iowa DOT and the road departments of MO, KS, NE, IL, MN, SD, CC BY 4.0, put on our own scale |
| `lees-summit` | Lee's Summit, Missouri: streets as they get plowed. Empty until it snows | 60 min, 15 in a storm | [public record, open for copying](https://cityofls.net/city-of-lees-summit/privacy-policy). Nothing on passing it on, so `export` leaves it out | Plow reports: City of Lee's Summit, Missouri |
| `kansas-pavement` | Sensors in Kansas roads. Silent since August 27, 2026 | 7 days, 20 min once they are back | [public domain](https://mesonet.agron.iastate.edu/disclaimer.php) | Kansas road weather stations: KDOT, by way of the Iowa Environmental Mesonet |
| `kcmo-snow-calls`, `kcmo-snow-calls-2007` | Kansas City, Missouri: how many people called about snow on a street, per day and council district. No addresses. A week behind, so only for looking back | 7 days; once | [public domain](https://data.kcmo.org/d/d4px-6rwg) | Calls about snow on streets: City of Kansas City, Missouri, open data |
| `iowa` | Iowa's highways | 60 min, 30 in a storm | [public domain](https://mesonet.agron.iastate.edu/disclaimer.php) | Iowa road conditions: Iowa DOT, by way of the Iowa Environmental Mesonet |
| `new-mexico` | Roads with trouble only. A road that is not listed has no report | 30 min | [CC0 1.0](https://nmroads.com/nmroads.json) | New Mexico road conditions: NMDOT |
| `oregon` | About 100 stations by mile marker, no map points | 60 min | [use allowed, with credit](https://www.tripcheck.com/Pages/Frequently-Asked-Questions) | Oregon road conditions: courtesy of ODOT (TripCheck) |
| `new-england` | Weather stations beside the roads of Maine, New Hampshire and Vermont | 20 min | [free to use and pass on, with credit](https://nec-por.ne-compass.com/DeveloperPortal/Home/Terms) | Station data provided by Tri-State (the road departments of ME, NH and VT) |

### Switched off

| Name | Why |
| --- | --- |
| `modot`, `modot-table` | Missouri's own files are open and fresher, but no terms were found. Ask MoDOT whether a public website may use them with credit. |
| `midwest-nd-wi` | North Dakota and Wisconsin ask for a written yes first. |
| `olathe` | The city's terms allow our own use, but no handing on for profit. The host refuses `robots.txt`. |
| `oklahoma` | No terms found. |
| `maryland`, `pennsylvania` | Open and answering, but no terms found. |

A source marked for our own use only is left out of `export` unless you add `--own-use`.

### What to know about the values

- **Kansas** reports only when there is something to say. Value 0 there is "no report". Three roads said "Road Closed" with the value 0, so the words are read too.
- **Only Nebraska, Kansas, Oregon and New Mexico tell when a report was made.** For Missouri, South Dakota and Illinois the feed carries the minute it was put together. That is no age, so it is dropped, and `show` says "not given". In Minnesota a program renews the time of nearly every road every ten minutes. It is kept to notice when that stops, but `show` says "not given" there too.
- **An age in `show` can be too high,** by up to 6 hours for a clear road and 1 hour for the others. When a road says the same again with a newer time, that is stored in steps. It is never too low.
- **Missouri's "clear" can be many hours old.** On December 28 at 11:30 AM Central, most reports in MoDOT's own table were from 11:12 PM the evening before. Our feed does not say so. It only marks these rows "ACTIVE-STALE", without explaining the word. We compared them with MoDOT's own data: the mark means that nothing but clear is on file. It is kept in the history.
- **Iowa's "clear" means that nobody has said anything else since.** On December 28 the middle report was four days old. The file has no times. If Iowa State's archive lost touch with the road department, nothing in the file would show it. The file also leaves out "icy bridges": roads with that remark say "seasonal".
- **Missouri's "mostly clear"** has the value 1 in the feed, so it counts as clear here too. On December 28 that was 31 pieces. Their mark is "ACTIVE-CURRENT", so they can be told apart later.
- **Missouri:** 39 road pieces in the feed no longer exist and say "clear" for ever. They are left out.
- **Kansas in the feed:** the row's own mark says it was last filled on December 23. It moves only while Kansas has something to say, so it can't warn us when the line to Kansas breaks.
- **The host of `midwest`** (ArcGIS Online) answers 403 "Invalid URL" when asked for `robots.txt`. It says the same for every address that does not exist, so it looks like "no such file". The feed is on because Iowa's road department publishes it for others to use, under a named licence.
- **New England's** clock is UTC though its label says otherwise. The label is never used: it would make five hours old look new. Should they repair the clock, all stations read "no report" and the log says why. Most stations in Maine are offline.
- **Oregon** allows the use of what is on its page. For programs it offers a cleaner feed with a free key.
- **Using New England's data means accepting its terms,** and Iowa's road department asks its users to stand in for harm that comes from their use. Whoever runs this should have read both pages.

## Manners

One request at a time, at least 1.2 seconds apart for each host, with the name `snowlight-pipeline/1.0`. A 401, 403 or 451 is a no: the source is asked again after a day, then two, four and seven. A source that is down is asked again after two minutes, then ever less often. An empty answer or one that was cut off is not believed. One with less than half of the roads is believed only after it has stayed that way for a day.

When the disk is full, nothing is stored and nothing is half stored. It tries again after a minute, then ever less often, up to an hour. The missing time shows as a gap.

No camera pictures are read or kept.

## Change it

```sh
python3 -m unittest                          # 1 second, no internet
uvx ruff check . && uvx ruff format --check .  # the pipeline's rules, for Python 3.9
```

A new source is one class in `road_reports/sources/`: its facts (credit, licence, pace, hosts) and a `read` that puts its words on the scale. Then add it to `ALL` in `road_reports/sources/__init__.py`, and give it a test with a few rows in its own form.
