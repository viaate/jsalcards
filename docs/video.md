# Videos: short upright clips of the map

One command makes three kinds. `storm` (the default) is a day's closings, below. `why` and `ready`
tell something in words, with captions: "The spoken videos", at the end. Where a video has a voice,
it is always the same one, and she never says the address: that stands on the screen.

# Storm videos: a day's closings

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

# The spoken videos

```sh
npm run video -- --kind why --list                 # the stories, the best first
npm run video -- --kind why --story chickens-philadelphia-pa-2008
npm run video -- --kind ready                      # tonight's chances, or no video
npm run video -- --kind ready --made-up            # an invented evening, to look at
```

Each is made in two steps, for her words are paid for by the letter:

```sh
npm run video -- --kind why --story KEY --silent   # a rehearsal: no letters, no sound
npm run video -- --kind why --story KEY --speak    # she says it, once; prints when she says what
npm run video -- --kind why --story KEY            # the video, from the voice that was kept
```

- **`why`** tells one true, odd, harmless reason a school closed, over a street map that turns
  around that very school.
- **`ready`** says, the evening before winter weather, where there may be no school tomorrow: up
  to three areas and the chance in each, and what is coming.

Each is 1080x1920, H.264 with AAC sound, 30 frames a second, 12 to 26 s, under 20 MB. She starts on
the first frame, and the video ends about 0.2 s after her last word. There is no music and no
other sound in the file. Beside `name.mp4` the command leaves `name.jpg`, a frame of every caption,
and `name.json`: her words, the post's words, what was measured, and for `ready` the facts and the
last moment it may go out. What is measured is what a storm video with a voice is held to
(`web/video/look.ts`): the loudness, both ends, every pause, that something moves in every half
second, no flicker, the size. A video has its own name, and its note beside it, only once it has
passed every check; until then it ends in `.part.mp4`, and the command says `WRONG` and exits 2.

| Option                                          | What it does                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `--story KEY`                                   | Which story of `web/video/stories.json`; `--list` names them.                                                            |
| `--made-up`                                     | `ready` only: an invented evening. The file's name must say `MADE-UP`, and its note holds no words for a post.           |
| `--speak`                                       | Has the words said and shows when she says what, and every pause worth a look. No video. Words said before cost nothing. |
| `--silent`                                      | A rehearsal: her usual pace with no sound. The file's name must say `SILENT`, and its note holds no words for a post.    |
| `--voices FOLDER`                               | Where her voice is kept; `web/video/out/voices` by default.                                                              |
| `--out`, `--stills`, `--browsers`, `--chromium` | As for a storm video.                                                                                                    |

## A wrong fact must be impossible

Nobody looks at these before they go out, so no word in them is written by a machine on the day.

**`ready`** asks the chance posts' own code. `pipeline/snowlight/social/ready.py` runs
`find_chance` (`docs/social.md`, "Chance posts"), so the threshold, the hours it may speak (4 to
7 PM on the area's clock), days off, the age a file may have, the areas and their names are the
same rules, not a copy. It adds a few facts of its own, each only when most of the area's schools
have it: snow or ice, the National Weather Service's warning by name, cold, and the heaviest
hours. `web/video/ready-words.ts` puts those values into fixed sentences, and says of the weather
only what is true of every area told. No amounts, no promise, no advice. Her last sentence says that
Snowlight checks for closings all night: true of any evening, for the reader of the closing lists
runs around the clock ([live.md](live.md), "The reader"), and nothing is made while closings are off
in `social/facts.md`. It does not say that a school will close, nor that every school is on a list.
The more areas there are, the fewer words are left for the rest. If the words would still take more
than 26 s, some are left out, one after the other, until they fit: the crossed fingers, the cold or
where alerts are, "for closings", the heaviest hours. With three of the longest names even that can
be too much; then the area with the lowest chance is not told, nor is it in the post.

A district is told on its own only when it has 20 public schools or more and no area qualifies. Of
the 700 it could be, 27 have a name too long for one caption (34 characters, with "for" before it).
19 of them go by the shorter name people there use, in `web/video/district-names.ts` ("Detroit
Public Schools"), in her words and in the picture; the post under the video keeps the whole name. The
other eight, and any new one, stand whole over two captions. `web/tests/district-names.test.ts` holds
all 700 to that, and that no short name is another district's of its state. Its list is made again
with `web/scripts/big-districts.py` when the directory is a new one.

- With nothing to tell (a calm evening, an old file, the switches in `social/facts.md`) it prints
  `no video: ...` with the reason, writes nothing and exits 0.
- It first deletes the `ready` videos of earlier runs, so an old one is never left to be posted.
- Drawing takes minutes, so it asks again at the end. If any number or word has changed, the
  video is deleted.
- Her words are those of the evening's facts. If a number changed after `--speak`, nobody has said
  the new words, and the command stops and says so: it never buys any by itself.
- **Whoever posts it must ask once more, just before**: `npm run video -- --kind ready --check
NOTE.json` (the note beside the video). It reads the site's files again and exits 0 when the
  video still stands, and 3 with the reason when it does not: after `until`, made up, a
  rehearsal, or any number or word changed.

It needs [uv](https://docs.astral.sh/uv/) for the pipeline's code.

**`why`** reads `web/video/stories.json`: every story with its script, each fact the script uses,
and the sources that say it. There are 34. Each has at least two that are independent
(two news outlets, or one and the district's own words). One agent found it, another checked it from the sources alone, and
a third held the finished script against them; any doubt left the story out. So did any death,
injury, illness, violence, threat, crime, lawsuit, or joke at the cost of a person or a school.
`share` is a guess at how much a stranger would want to send it on. To add a story, do the same,
and run `npx vitest run tests/spoken-video.test.ts`: it refuses one that is not whole.

A script says what happened first, then where and when in the short way ("Philadelphia, 2008."), then
two or three things that make the story, then the sentence with Snowlight in it. The school's
own name is not said: it stands in the post's words. A story leaves the list when there is nothing in
it to see, or when its one odd detail is at somebody's cost.

`how` says whether the school closed or only sent its students home early, and the first line must
say the same. The light is on the school's own place in the school directory (`schools` holds its
NCES ids; a district's are those it has today, and `visit` is the one the camera goes to), or at
`place` for one the directory no longer has.

## The voice

She is the reels' own voice ([reels.md](reels.md)): Jessica from ElevenLabs, through the same code.
`web/video/voice.ts` buys a text once and keeps the sound and the time of every letter under a name made
from the text; `voice-times.ts` finds her words in them; `voice-mix.ts` lays her under the picture at
-14 LUFS. The captions and the picture follow those times. Keep the folder of voices between runs,
or the same words are paid for again. The key is the network's to add, or `ELEVENLABS_API_KEY`.

**She tells the story, or the weather, and one sentence brings it back to Snowlight.** That is the last
one, and only there does she say the name: "Snowlight can't predict chickens, only snow days." It
grows out of the story or the evening and calls nobody to anything: the address stands on the picture.
`web/video/spoken-voice.ts` refuses, before a letter is paid for:

- a last sentence without the name Snowlight, or the name in any other;
- the address, or any call to look something up;
- a last sentence of one or two words, or a mark before the last word: she would wait there;
- a text that would take her less than 12 or more than 26 seconds.

Changing one sign of a text means paying for all of it again: a story whose voice is kept keeps its
words (`chickens-philadelphia-pa-2008`).

Once she has said it, a pause over 0.8 s stops the video and one over 0.5 s is told: change the text
there. `--silent` puts the same words on her pace (right within 2% for the four takes it was
measured in), so the picture can be judged before any letter is paid for.

**The label.** The post's words say nothing of the voice. Instagram's own AI label is set by the tool
that posts: `"syntheticVoice": true` in its plan ([reels.md](reels.md)).

## The captions and the picture

One short phrase at a time (34 characters at most), each word bright from the moment it is said.
In a script, `/` ends a caption and `{73%|73 percent}` shows the first and says the second.
Words stay inside x 40 to 320 above y 280, x 40 to 260 under it, and y 96 to 420 of the 360x640
screen: the free part of all three tables above.

Close to the ground the map is OpenStreetMap's data, so `why` carries **OpenFreeMap ©
OpenMapTiles © OpenStreetMap contributors** in the picture for as long as the map is there. Do
not crop it out. `ready` stays as far out as a storm video, where none is due.

Its tiles are fetched once and kept in `web/video/out/cache/tiles` (`tiles.ts`), for every browser
of a film and for the next film of the same place: an edition's tile never changes.

**`why`** (`web/video/looks/why.ts`): the headline over the real school, lit, with its town. As the
voice says where it is, the camera jumps out to the whole country and dives back. The school is
dark then but for one point of light, until the turn of the story, when the light runs through it.
While she tells the end, the camera leaves for good, to every school on the map, gray-white.
snowlightmap.com stands small under her words from the first scene on. The walls are at least 9 m
high: the map data rarely says.

**The ending** is the same for every story, and a stranger must learn there what Snowlight is. As the
country comes under the picture, the address goes down once and the name comes in large where it
was, with "The chance of a snow day at your school" under it. Both stand for two seconds, below both
rows of her last words, so nothing moves again. Only then comes the small line about the closings.
Snow falls, fainter over the land, where a white speck would look like one more school.

Blue means closed, there as on the site. So the end lights in blue only the schools that did close
on one real day, each by itself, in the order they closed: `web/video/closings.ts` has the day and
the number beside each other and reads them from the same record as the storm videos. If the record
no longer has that number, the video stops. A small line says what they are ("928 schools closed
Tue, Dec 15"). Each has only a small glow: with more, a hundred of them are one cloud, and the open
schools between them look closed.

The camera flies through ten steps of the zoom in under a second, so nothing on the map may come or go
within less than a whole step: the site's own fades are too short here, and `why.ts` sets longer ones
for the roads, the coasts and the houses. No frame is without a caption: the headline goes in the very
frame the next words come.

A story may be acted out on that map: `web/video/looks/plays.ts` names those that are. A play has
its own camera and draws on the streets with lines of light; every shape is this project's own
code, and every frame depends on nothing but its time. `chickens.ts` is the first. Its figures
stand in the same room as the map and are right from every side: `hen.ts`, `person.ts` and
`truck.ts`, with the lines they share in `strokes.ts`. Every hen counts: twelve in the ring,
seventy-three more, and all eighty-five go through the two doors, the last one late. At the end each
egg becomes the lights of real schools, none of them one that turns blue.

To have a story acted out:

1. Write its play in a file of its own beside `chickens.ts`: a function that is given the school,
   the way its building lies, the schools, and `said("word")`, the moment she says a word; it
   answers with the parts of `Play` (`play.ts`). Take every time from `said`, so that the picture
   follows her voice, and every number from the story's facts.
2. Name it in `plays.ts` under the story's key. If something stands where the map has houses, name
   that place in `PLAYS_CLEAR`.
3. Rehearse it: `--silent --stills 0,90,180`, then the whole of it. Look at the frames one by one where
   something comes, turns or goes: a figure is there whole or not at all, and things come one by one.

**`ready`** (`web/video/looks/ready.ts`): the question, the chance as one huge number, and the area
glowing under it, brighter where the chance is higher. The camera flies from area to area, then
shows them all together for the weather, then the whole country with the address. Above it all
stands small whose number it is and of when ("Our estimate at 5:04 PM ET"), so she need not say it,
with the address beside it.

**How they were picked.** Three designs of each were made apart. Four AI viewers for each kind
saw only still frames and said what they understood and where they would leave. For `why` all four
picked this one (7, 6, 7 and 8 of 10), and all four named the same weak spot, where the place
was told a second time over an empty map: so the jump to the country, and only the town under the
headline. For
`ready` three of four picked this one (6, 7, 7, and 6.5 from the fourth), and those three asked for the same
repair: no number may count through chances that are no one's. They are not real viewers.

# The "In this town" videos

```sh
npm run video -- --kind town --story KEY --times --silent       # her lines on the bars, and every cut
npm run video -- --kind town --story KEY --silent --stills 0,90 # pictures, before a letter is paid for
npm run video -- --kind town --story KEY --speak                # she says it, once
npm run video -- --kind town --story KEY --song SONG.m4a        # the video, and one with the song under her
```

The same stories told dry over a song, 10 or 12 bars of it and one and a half more for the line all of
them end on: 29.43 or 34.53 s, 883 or 1,036 frames. It starts at the song's own start, so where an app
plays that song under the plain video, the cuts lie on its beats. The song is nobody's in this
repository: its path is given, and nothing of it is kept.
`NAME.mp4` has her voice alone, `NAME-with-song.mp4` the song under it. Beside them stand
`NAME.jpg` (a frame of every caption), `NAME.json` (what was measured), `NAME-caption.txt` and
`NAME-thumbnail.png`.

| Option                                   | What it does                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `--times`                                | Only prints the bars, the cuts, when each line is said and its captions. With `--silent` it is free. |
| `--silent`, `--speak`                    | As for the other spoken videos.                                                                      |
| `--song FILE`                            | Also makes `NAME-with-song.mp4`.                                                                     |
| `--mix VIDEO.mp4`                        | Only that, for a video that is there: with `--song`.                                                 |
| `--thumbnail "a / *b*"`, `--at SECONDS`  | Only the thumbnail, from the picture of that second.                                                 |
| `--block FILE.json`                      | The words of this file instead of the story's own, to try some.                                      |
| `--voices`, `--out`, `--stills` and more | As above. A rehearsal's name must say `SILENT`.                                                      |

## Its words

A story's block is `inThisTown` in `web/video/stories.json` (`web/video/town-words.ts`):

```json
{
  "bars": 12,
  "lines": [
    {
      "bar": 0,
      "say": "In this town, the *chickens* go to school.",
      "shot": "what is seen",
      "fact": "deadpan, no claim"
    }
  ],
  "caption": "In this town, the chickens go to school. Would you go to class with them?",
  "thumbnail": { "words": "School closed by / *85* / *chickens*", "at": 11.7 }
}
```

- `bar` is where the line's shot is cut, from 0; a quarter is a beat. With `"stay": true` the line
  goes on in the shot before it.
- `after` is the pause before the line, in seconds. Without it the tool shares the pauses out. A line that
  has it may start up to 0.2 s before its cut: she is heard, and the caption waits for its picture.
- `"pace": 0.975` beside `bars` reads her take 2.5% slower (0.95 is the least), for a text that is short
  for its bars and would leave holes between its lines.
- `fact` is one of the story's facts or a part of one, word for word, or a list of them. A line that
  claims nothing says `deadpan` first.
- `*word*` is yellow, `/` ends a caption, and `{85|eighty-five}` shows the first and says the second.
- The first line stands on the town, "This one is real" on the real place, the last on the ending;
  the others are the story's own. `"scene"` (`town`, `real`, `end`, `play`) says so where that is wrong.
- `caption` may leave the hashtags out: they are added.

It is refused unless its first words are "In this town,", one line says that the town is real, she
names the town and the year, the last sentence and no other names Snowlight, and it has at most
480 letters. She never says the address or the school's name. The caption asks something. The
thumbnail has at most five words.

## Her lines on the bars

She says the whole text in one take (`web/video/town-voice.ts`). It is cut only in the silences between
two lines, never in a word, and each line is put on its bar. If a line would run into the next shot,
the whole take is read faster, evenly, by at most 8%. A pause over 0.8 s stops the video, and so do a
last word more than 0.6 s before the end and lines that do not fit at all: the text or the bars change
then, not she. In these she reads more evenly than in the others, so a text is never the same purchase
as one of theirs. She says about 2.6 words a second: 12 bars hold 62 to 72 words.

## The line all of them end on

After a story's own last sentence comes one that is the same in every video: "It tells you the chance at
your school the night before." It stands once, as `NIGHT` in `town-words.ts`; a story says nothing about
it, and `bars` stays the story's own. `"nightBefore": false` beside `bars` leaves it out.

It is a take of its own, kept in the `--voices` folder under a name made from its text, like the others.
So `--speak` buys it once, for the first story that needs it, and all the others take it from there: no
story's own take changes or is bought again. Alone she says it quickly, in 2.7 s. `web/video/town-night.ts`
reads it at 0.85 of that pace, close to that of the sentences before it, makes it as loud as the story's
last sentence, and starts it with its cut, on the first beat after the story's bars. No word and no cut
before it moves. More than 0.6 s of silence before it stops the video, and so does a
take that is not over 0.3 to 0.6 s before the end: it needs another `pace` or other `bars` in `NIGHT` then.
`--times` prints it below the story's lines.

Its picture is the same everywhere too (`looks/town-night.ts`). The country goes dim behind it, and a
school stands in the snow at night with the app's ring around it on the ground. With "the chance" the
ring fills to 82% and the number stands under it, with "at your school" the sign and the windows light up,
with "the night before" the moon comes out and "tomorrow" follows. It is nobody's school and the 82% is an
example: never put a real school's name or chance there. The number lands whole and does not count up. It
is in the app's teal, because blue says closed. The captions stand higher there, at 38% of the height.

The snow falls behind the sign and is gone before the number, where a white speck would read as a part of
it. The cat's and the sunny video were finished before that, with a smaller sign: they are drawn as they
were, so that the same video comes out again.

Behind it the story's own ending goes on. A play is told the time to the end of the whole video (`now.left`),
so what it does there to lead back to its first frame happens at the real end, when this picture has gone.
What a story has standing at our name does not stand in this picture: `now.aside` is 1 while it has the
place, from its cut to the last half second, and what is the story's own is drawn at `1 - now.aside`, or not
at all. `now.small` says how much of the two small lines under our name is left to cover. Only the cat, asleep
on the name since its own last line, stays there. `tests/town-shared.test.ts` looks at every frame of it.

## Its picture

`web/video/looks/town-look.ts` gives every story the same frame:

- **The opening**: the real town at night from above, its own streets and houses with lit windows,
  cars on the roads and a sign of light with its name. It is whole in the first frame.
- **The cuts**: hard, on a beat, with a push of a few pixels that is over in three frames.
- **"This one is real"**: a drop from the region onto the real school, in 1.3 s.
- **The ending**: the country, the name, what it is, and the schools that closed on one real day. A yellow
  "snow days" in its captions is blue there, the color of those schools.
- **The captions**: one to three words, 105 to 130 px, in the middle at 46% of the height, from their own
  first letter to the next one's. The address stands at one place at the top, the map's credit at the
  bottom wherever the street map is seen.

The school is lit in a warm light, and turns blue only in the shot in which it closes, if it does at all: blue
means closed, here too. Its name stands nowhere. Where the map cuts its building in two, it is drawn as one. The map's data knows few houses in some towns, and sometimes not the school's building. There
`town-ground.ts` puts plain toy houses along the small streets and one plain block at the school's
point. They are a stand-in for a town, not a picture of these streets: say nothing about them.

**A play** is what the story itself draws (`town-play.ts` has its types). It is named by the story's
key in `town-plays.ts`, and has a shot for every line with the scene `play`, by the line's number from 0. A
shot stands either on the real map (`seat`) or on a dark floor measured in meters (`stage`), and draws
from the frame and from `now` alone: seconds since the cut and to the next, the share that is over, beats, and
`pulse`, which is 1 on each beat of the song. `clock.said("twelve")` is the moment she says a word.
A shot may move the captions (`captions`), leave out one that says what stands there large (`written`), and
draw over our name at the end (`over`; `name` says where it stands). On the night town it may light the
houses' windows one by one (`windows`), say how many rows the school has (`rows`), and hang a small board under
the sign (`plate`). `closed` turns the school from its warm light to blue: only in the shot in which it does
close. `places` are all schools of the story, and `school-yard.ts` has a flag on its pole and the light a
school is from far above. Figures for the `why` stories fit in as they are: both draw in the same room. `town-chickens.ts`
is a small one to start from; its words are the test's (`tests/fixtures/video/town-chickens.json`).
`town-bobcat.ts` has a scene for each of its lines, on the map and on stages, and `town-school.ts` the
things of a school to draw them with: lockers, a clock, a desk, a book, a pencil, a board, lamps, a tray.
A pause in her words is filled with one small thing that happens: lockers slam, a pencil falls off the desk.

Ten stories have a play for every line. Six are 12 bars, and with the line all of them end on 34.53 s,
1,036 frames; four are 10 bars, and 29.43 s, 883 frames with it. The cat's is `town-bobcat.ts`, the sunny
day's `town-sunny.ts`, both of 12 bars; the other eight:

| Story                                      | Bars | Its play           | What it draws with                                                             |
| ------------------------------------------ | ---- | ------------------ | ------------------------------------------------------------------------------ |
| `cookie-bribe-duluth-mn-2024`              | 12   | `town-cookies.ts`  | `sweets.ts`, `parcel.ts`, `snowfall.ts`, `cookie-rooms.ts`, `cookie-things.ts` |
| `mountain-lion-pescadero-ca-2022`          | 12   | `town-lion.ts`     | `cougar.ts`, `lion-class.ts`, `lion-tales.ts`                                  |
| `sink-left-running-mukwonago-wi-2025`      | 12   | `town-sink.ts`     | `basin.ts`, `goose.ts`, `sink-rooms.ts`                                        |
| `bears-bridger-mt-2026`                    | 12   | `town-bears.ts`    | `bear.ts`, `tree.ts`, `bear-things.ts`                                         |
| `earthquake-prediction-new-madrid-mo-1990` | 10   | `town-quake.ts`    | `quake-things.ts`, `quake-recorder.ts`, `quake-river.ts`                       |
| `olympics-lake-placid-ny-1980`             | 10   | `town-olympics.ts` | `olympic-things.ts`, `winter-games.ts`                                         |
| `bus-fuel-turned-to-gel-trumbull-ct-2026`  | 10   | `town-jelly.ts`    | `jelly-bus.ts`, `jelly-engine.ts`, `jelly-rooms.ts`, `jelly-things.ts`         |
| `build-a-snowman-jefferson-county-wv-2020` | 10   | `town-snowman.ts`  | `snowman.ts`, `snow-rooms.ts`, `jefferson.ts`                                  |

```sh
npm run video -- --kind town --story bears-bridger-mt-2026 --silent # the whole video without her voice
```

A silent one checks the pictures, not the voice: her real words may fall a little earlier or later, and
what a shot does on a word moves with them. So look at the frames again once she has spoken. Once `bar`
and `after` are set to her take, `--times --silent` may call the same bars wrong: then `--times` alone counts.

`snowfall.ts` lets the snow fall in front of everything in a room or a town. Where a sign or a date must be
read, give `drawSnowfall` its place as `boards`: the flakes pass behind it.

Keep y 270 to 330 px free for the address, and y 810 to 950 for the captions: no face and nothing the line is about stands there.
Below y 1536 and right of x 960 (from y 850 down) the app lays its own words and buttons: no face stands there.

**The people** are of blocks (`block.ts`), our own shapes, and one model from every side. They
stand, walk, run, sit, turn the head, point, throw the arms up, shrug and carry a thing; there are
grown-ups and children of any size, told apart by hat, scarf, bag, vest and hair. `someone(7, 'child')` is
always the same child, `pose(t, from)` moves into a pose and out of it, and `strideOf` keeps the feet
from sliding. They can wear big sunglasses (`shades`) and sunscreen on the cheeks (`cream`), and lie on the back
(`onBack`, in a room turned for it, as in `town-sunny.ts`).
