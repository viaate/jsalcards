# Storm videos: a day's closings as a short upright clip

One command turns a real storm on the map into a video. The reels for Instagram and TikTok are made
with it the morning after schools close ([reels.md](reels.md) has that run, and which places of a
day are worth one). It shows the site's own map, every school that closed (blue) or started late
(amber) lighting up in the order the map first showed it, a clock and a running count.

```sh
cd web && npm ci
npm run video -- --day 2026-12-15 --place michigan
```

The file lands in `web/video/out/<day>-<place>.mp4` (git ignores the folder): 1080x1920, H.264,
30 frames a second, no sound, under 20 MB. It takes a few minutes. The command measures the
finished file and says `WRONG` (and exits 2) if nothing moves for half a second, if it flickers or
if it is too large. Beside it are a sheet of its frames (`.jpg`) and what was measured (`.json`).
When all of a place's lights came on in the same minute (one big district, a small state) there
is nothing to build up: the command stops and says to try a bigger place. It needs Node,
`ffmpeg` and a Chromium: any through `--chromium PATH` (or `CHROMIUM=PATH`), else Playwright's own
(`npx playwright install chromium`, once), else the one in `$PLAYWRIGHT_BROWSERS_PATH`. Nothing is
posted, and nothing leaves the machine but reads of the site's public files.

| Option               | What it does                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--day`              | The school day, `YYYY-MM-DD`.                                                                                                                                                                                                                                                                                                                                                       |
| `--place`            | `us` (the default), a state's name (`michigan`, `new-york`) or a region: `midwest`, `great-lakes`, `upper-midwest`, `northeast`, `new-england`, `mid-atlantic`, `south`, `plains`, `rockies`, `pacific-northwest` (`web/video/place.ts` lists their states). A number counts whole states, so there is no Appalachia (most of its states are only partly in it) and no single city. |
| `--why`              | What the label says the schools closed for: `weather` (the default), `snow`, `ice`, `cold` or `wind`. The record names a reason for very few schools, so give another only when you know it is true for the whole place.                                                                                                                                                            |
| `--seconds`          | 8 to 15; 10 by default.                                                                                                                                                                                                                                                                                                                                                             |
| `--bpm`              | 60 to 200: the beat setting, below.                                                                                                                                                                                                                                                                                                                                                 |
| `--out`              | Another file to write.                                                                                                                                                                                                                                                                                                                                                              |
| `--script FILE.json` | A script in place of `--day`, `--place`, `--seconds` and `--bpm`: "With a voice", below.                                                                                                                                                                                                                                                                                            |
| `--keep`             | Leaves the file as it is when it was made from the same record, options and voice, and nothing was wrong with it.                                                                                                                                                                                                                                                                   |
| `--stills 0,90`      | Only those frames, as PNGs beside the video's name: a quick look before a full run.                                                                                                                                                                                                                                                                                                 |
| `--browsers`         | How many browsers draw at once; up to 3 by default.                                                                                                                                                                                                                                                                                                                                 |

The browsers take the frames in turn, so each first draws the same two frames as the first one: if
any pixel differs the command stops, because that video would flicker.

## The beat setting

The file has no music: the app it is posted in adds the track. Give the track's beats per minute
with `--bpm` and the lights start on one of its beats, counted from the video's first frame, and
the last one is on by another. Only those two moments sit on the beat. Between them each school
comes on by itself, in the storm's own time: lights held back to land on every beat come in
blocks, and look worse. In the app, start the track on a beat. A length that is a whole number of
beats keeps the loop on the beat too (10 s at 120).

## With a voice

`--script FILE.json` makes the video a voice tells ([reels.md](reels.md), "The script"). The voice has to be
there already: `node video/script-cli.ts speak FILE.json` buys it, once.

- **The clock follows her.** Each moment of the script is a time the clock shows as she says it
  (`web/video/voice-times.ts`); between two of them it runs evenly, and it never runs back once the
  storm starts. The lights still come one by one, each at its own minute.
- **She starts on the first frame.** The full map stands for 0.2 s, runs back in 0.3 s, builds up as she
  talks, and stands whole for the last 0.3 s. The video ends about 0.2 s after her last word.
- **The address** is on the screen the whole time but for the run back, for she never says it.
- **The sound** (`web/video/voice-mix.ts`) is AAC at -14 LUFS, its true peak under -1 dB, and fades in and out
  within a few milliseconds, so neither end clicks. The command says `WRONG` when it is not so, or when
  she is silent too long.

## Where the lights come from

- **The record** is `live/days/<day>.json` in the public live data (`docs/live.md`): for every
  school the map lit for that day, each change and the minute Snowlight first saw it, some time
  after the school or its station posted it. A day that is not over gives the record so far.
  What the file does not hold is not in the video.
- **The map's hours.** The map shows a school's next day from 3:30 PM on the school's own clock,
  and that day until 3:30 PM (`docs/live.md`, "What the page lights"). So a closing put up two
  days ahead lights at 3:30 PM the day before, as it did on the map, and one that comes under a
  day's date after 3:30 PM of that day is not in its video. Nothing the record learns after that
  changes the video either, so from 3:30 PM Pacific on the same record gives the same video.
  Before that the command says that it tells the record so far.
- **The school directory** is the site's own, by the names in `data/files.json`. Its files are
  kept in `web/video/out/cache`, checked against the hash in their names. A day's record points
  into the edition it was made with. After the site takes a newer one, the command stops and
  says so until the live reader has written the day again: it does so for its last 30 days with
  a record (`docs/live.md`), and an older day stays unreadable.
- **One clock.** Each school's minutes are on its own clock. The video puts them all on the
  clock most of the place's lit schools keep, and names it (ET, CT, MT, PT).
- **A gap is not a change.** A light that comes back within 30 minutes never went dark: the
  whole map does that when the reader starts again. So it is with one lost between midnight and
  4 AM that comes back the same in the morning: the reader is known to drop the evening's word
  then (`docs/live.md`). So the count can be higher than the live map's was at that minute:
  mostly by a few (Dec 15, 2026: 928 against 920), but by half on a day the reader lost many
  (Dec 18: 199 against 106). The command says how many of the counted schools the map had dark.
  A video made before those lights are back counts fewer. Any other light that goes dark is a
  school that took it back, and goes dark in the video too.
- **Closed and late only.** A school that went remote or let out early stays plain and
  uncounted. A place where every late school then went remote has no video.
- **One telling.** `web/video/day.ts` tells a day in a place: its schools, counts, clock and last
  minute. The captions of the reels take their numbers from the very same code.
- **For weather.** Few closings name a cause. One that names a cause other than the weather (a
  power outage, heat, or one with no name yet) stays plain and uncounted, though the map lights
  it.
- **The count is the lights.** It counts the schools lit in the place, public and private, at
  that minute. Schools outside the place keep the map's own small glow and are never counted.
- **The lead** is the closed count. On a day with more than twice as many late as closed, it is
  the late one.
- **The end** is the first minute the lead count is highest (and, with it, the other count),
  noon at the latest; what the day did after it is left out. Late starts often turn into
  closings, though. Where more than a tenth of the late schools go on to close or go remote that
  morning, the story runs on to the minute with the most closings after that, and the lead is
  told from the counts there (Indiana, Dec 15, 2026: 368 late and 46 closed at 8:36 AM, not 545
  and 1 at 7:01). So a place that is mostly late is best made after 9 AM; before that the command
  says so.

## The picture

The ground is the site's own map code (`web/src/map/basemap`, `web/src/map/glow`), drawn on a
page of the tool's own (`web/video/stage.ts`), never a recording of the site. The lights of the
place are the approved storm card's marks (`docs/social.md`, "The picture"): their sizes, colors
and falloff are held to the card's own code by `web/tests/storm-video.test.ts`, and they come on
with the site's own pulse. The marks are as large on a phone as a card's (a card is 1600 pixels
wide, a video 1080). Schools outside the place have the map's own glow at half strength, so
nobody takes them for the ones counted. The camera stays far enough out that the map needs no
street tiles, so no map credit is due.

A state is framed by its biggest piece of land, so its shape is known at once; a storm on
another piece (Michigan's Upper Peninsula) is framed by the pieces it is on
(`web/video/aim.ts`). Anything bigger is framed by its lit schools.

## The ten seconds

`web/video/count.ts` is the design, without a voice:

- **0 to 0.6 s**: the finished map and the full number, the camera already moving in.
- **to 1.4 s**: "Rewind": the clock runs back to the first light, and the camera pulls out (for
  `us`, to the whole country, so a stranger sees which part the storm hit).
- **to 9.1 s**: the lights come on again, one by one, in their true order. The number swells as
  many come at once. The clock hurries through the quiet hours and slows where many schools light.
  The record learns of many schools in the same minute: they take turns until the next ones, 15
  minutes at the most and never early, so no count is more than the map had by the time shown.
- **to 10 s**: the full number with snowlightmap.com. The last frame runs into the first, so the
  loop has no seam.

The words stay inside x 40 to 296 and y 96 to 292 of a 360x640 screen (120 to 888 and 288 to 876
of the video). That is free in all of these but for TikTok's lower right corner (x over 780
below y 840), which the short last line stays clear of:

| Where          | Top | Bottom | Left | Right                 | Source                                                                                               |
| -------------- | --- | ------ | ---- | --------------------- | ---------------------------------------------------------------------------------------------------- |
| TikTok (ads)   | 240 | 660    | 120  | 120 (300 below y 840) | [ads.tiktok.com](https://ads.tiktok.com/help/article/video-ads-specifications)                       |
| Reels (ads)    | 269 | 672    | 65   | 65                    | Meta's ads guide (percentages there, pixels worked out)                                              |
| YouTube Shorts | 288 | 672    | 48   | 192                   | [Google's safe zone sheet](https://services.google.com/fh/files/misc/universalsafezones-youtube.pdf) |

X and TikTok's ordinary posts name no official area.

## Why it looks like this

**What does well** (public pages, counts read in Dec 2026). The most watched map clips found are
short time-lapses tied to that day's news:

| Clip                                                                                                                 | Views | Length |
| -------------------------------------------------------------------------------------------------------------------- | ----- | ------ |
| [Daily Mail, planes leave Iran's sky](https://www.tiktok.com/@dailymail/video/7515364811937729838) (TikTok)          | 18.9M | 8 s    |
| [US Stormwatch, the CrowdStrike ground stop](https://x.com/US_Stormwatch/status/1814268813879206397) (X)             | 14.6M | 7 s    |
| [the same clip, Daily Mail](https://www.tiktok.com/@dailymail/video/7393381703793970478) (TikTok)                    | 13.9M | 7 s    |
| [Daily Mail, the no-fly zone over Paris](https://www.tiktok.com/@dailymail/video/7396063230965157163) (TikTok)       | 6.0M  | 14 s   |
| [Smithsonian, the sky on 9/11](https://www.youtube.com/watch?v=bo1ZtpKqlYw) (YouTube)                                | 4.2M  | 23 s   |
| [Flightradar24, a day of flights](https://www.youtube.com/watch?v=J93qjCJSmGU) (YouTube)                             | 1.1M  | 15 s   |
| [US Stormwatch, a ground stop, with a clock and a count](https://x.com/US_Stormwatch/status/2121407993627722117) (X) | 981K  | 9 s    |
| [CIRA, lightning in hurricane Milton](https://x.com/CIRA_CSU/status/1844119816535408948) (X)                         | 535K  |        |
| [Belgherze, storm Boris on radar](https://x.com/WxNB_/status/1835276554424697325) (X)                                | 399K  | 6 s    |

No school closings map that moves was found among them. Reels shows no counts to a visitor. What
they share, read from this small sample: the full map from the first frame, one change anyone
can see, one plain label that stays, clock and count, 6 to 15 seconds, readable with the sound
off, and posted while the news is fresh. The reels go out **the morning after**
([reels.md](reels.md)).

**How the design was picked.** Three designs of the same storm were made: this one, one that
opens in the morning rush with a big clock and never runs back, and one that opens close in on
the thickest cluster and pulls out. Six AI agents who knew nothing of the project were shown
still frames, two for each design. All understood it within half a second. They gave this design
7 and 7, the clock 6 and 6.5, the close-up 7 and 7. All missed the reason the schools were
closed, three of the four who saw a rewind took it for a glitch, and all three country viewers
asked why "United States" showed only the Midwest: so the label names the weather, the rewind
says so, and the country starts whole. Four new viewers of the result all took the rewind as
meant, and gave it 6.5, 6.5, 6.5 and 7. They are not real viewers: the numbers a post gets are
the test.
