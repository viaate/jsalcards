# Videos: short upright clips of the map

One command makes three kinds. `storm` (the default) is a day's closings with no sound, below.
`why` and `ready` have a voice and captions: "The spoken videos", at the end.

# Storm videos: a day's closings

One command turns a real storm on the map into a video to post by hand on TikTok, Reels and X:
the site's own map, every school that closed (blue) or started late (amber) lighting up in the
order the map first showed it, a clock and a running count.

```sh
cd web && npm ci
npm run video -- --day 2026-12-15 --place michigan
```

The file lands in `web/video/out/<day>-<place>.mp4` (git ignores the folder): 1080x1920, H.264,
30 frames a second, no sound, under 20 MB. It takes a few minutes. The command reads the
finished file and warns (and exits 1) if nothing moves for half a second or it is too large. It
needs Node, `ffmpeg` and a Chromium: Playwright's own (`npx playwright install chromium`, once)
or any other through `--chromium PATH` (or `CHROMIUM=PATH`). Nothing is posted, and nothing
leaves the machine but reads of the site's public files.

| Option          | What it does                                                                                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--day`         | The school day, `YYYY-MM-DD`.                                                                                                                                                                                                                                              |
| `--place`       | `us` (the default), a state's name (`michigan`, `new-york`) or a region: `midwest`, `great-lakes`, `upper-midwest`, `northeast`, `new-england`, `mid-atlantic`, `appalachia`, `south`, `plains`, `rockies`, `pacific-northwest` (`web/video/place.ts` lists their states). |
| `--why`         | What the label says the schools closed for: `weather` (the default), `snow`, `ice`, `cold` or `wind`. The record names a reason for very few schools and the site lights only closings for weather, so give another only when you know it is true for the whole place.     |
| `--seconds`     | 8 to 15; 10 by default.                                                                                                                                                                                                                                                    |
| `--bpm`         | 60 to 200: the beat setting, below.                                                                                                                                                                                                                                        |
| `--out`         | Another file to write.                                                                                                                                                                                                                                                     |
| `--stills 0,90` | Only those frames, as PNGs beside the video's name: a quick look before a full run.                                                                                                                                                                                        |
| `--browsers`    | How many browsers draw at once; up to 3 by default.                                                                                                                                                                                                                        |

**The beat setting.** The file has no music: the app it is posted in adds the track. Give the
track's beats per minute with `--bpm` and the lights come on in bursts that fall on its beats,
counted from the video's first frame; the clock waits with them, so a slow
track makes slow steps: 100 and up looks best. In the app, start the track on
a beat. A length that is a whole number of beats keeps the loop on the beat too (10 s at 120).

## Where the lights come from

- **The record** is `live/days/<day>.json` in the public live data (`docs/live.md`): for every
  school the map lit for that day, each change and the minute the map first showed it. A day
  that is not over gives the record so far. The minute is when Snowlight
  saw it, some time after the school or its station posted it. What the file does not hold is
  not in the video.
- **The school directory** is the site's own, by the names in `data/files.json`. A day's record
  points into the edition it was made with: once the site has a newer one, the command stops and
  says so. So make a storm's video while it is news.
- **One clock.** Each school's minutes are on its own clock. The video puts them all on the
  clock most of the place's lit schools keep, and names it (ET, CT, MT, PT).
- **A gap is not a change.** A light that comes back within 30 minutes never went dark: the
  whole map does that when the reader starts again. So it is with one lost between midnight and
  4 AM that comes back the same in the morning: the reader is known to drop the evening's word
  then (`docs/live.md`). The count can so be a little higher than the live map's was at that
  minute, and a video made before those lights are back counts fewer. Any other light that goes
  dark is a school that took it back, and goes dark in the video too.
- **Closed and late only.** A school that went remote or let out early stays plain and
  uncounted.
- **The count is the lights.** It counts the schools lit in the place, public and private, at
  that minute. Schools outside the place keep the map's own small glow and are never counted.
- **The lead** is the closed count. On a day with more than twice as many late as closed, it is
  the late one.
- **The end** is the first minute the lead count is highest (and, with it, the other count),
  noon at the latest; what the day did after it is left out.

## The picture

The ground is the site's own map code (`web/src/map/basemap`, `web/src/map/glow`), drawn on a
page of the tool's own (`web/video/stage.ts`), never a recording of the site. The lights of the
place are the approved storm card's marks (`docs/social.md`, "The picture"): their sizes, colors
and falloff are held to the card's own code by `web/tests/storm-video.test.ts`, and they come on
with the site's own pulse. The marks are as large on a phone as a card's (a card is 1600 pixels
wide, a video 1080). Schools outside the place have the map's own glow at half strength, so
nobody takes them for the ones counted. The camera stays far enough out that the map needs no
street tiles, so no map credit is due.

## The ten seconds

`web/video/count.ts` is the design:

- **0 to 0.6 s**: the finished map and the full number, the camera already moving in.
- **to 1.4 s**: "Rewind": the clock runs back to the first light, and the camera pulls out (for
  `us`, to the whole country, so a stranger sees which part the storm hit).
- **to 9.1 s**: the lights come on again in their true order. The number swells with each burst.
  The clock hurries through the quiet hours and slows where many schools light.
- **to 10 s**: the full number with snowlightmap.com. The last frame runs into the first, so the
  loop has no seam.

The words stay inside x 40 to 296 and y 96 to 292 of a 360x640 screen (120 to 888 and 288 to 876
of the video), which is free in all of these:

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
off, and posted while the news is fresh. So **post a storm the same morning**.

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

- **`why`** tells one true, odd, harmless reason a school closed, over a street map that turns
  around that very school.
- **`ready`** says, the evening before winter weather, where there may be no school tomorrow: up
  to three areas and the chance in each, what is coming, and to look at the map.

Each is 1080x1920, H.264 with AAC sound, 30 frames a second, 13 to 28 s, under 12 MB. Beside
`name.mp4` the command writes `name.json`: the post's words, whether the voice is synthetic, and
for `ready` the facts and the last moment it may go out. The checks at the end are the storm
video's: it fails if nothing moves for half a second or the file is too large.

| Option                                          | What it does                                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--story KEY`                                   | Which story of `web/video/stories.json`; `--list` names them.                                                                                         |
| `--made-up`                                     | `ready` only: an invented evening. The file's name must say `MADE-UP`, and its note holds no words for a post.                                        |
| `--voice`                                       | `kokoro` (the default: free, on this machine), `elevenlabs` (costs money) or `none` (silence at a reader's pace).                                     |
| `--voice-id`, `--model`, `--speed`              | Which voice, which ElevenLabs model, and 0.7 to 1.2 of its pace.                                                                                      |
| `--voices FOLDER`                               | Where voice files are kept; `web/video/out/voices` by default.                                                                                        |
| `--python PATH`                                 | Kokoro's Python (or `KOKORO_PYTHON=PATH`).                                                                                                            |
| `--music FILE`                                  | Quiet music under the voice: looped, faded, and turned down while the voice speaks. None by default; whoever gives one must hold the right to use it. |
| `--out`, `--stills`, `--browsers`, `--chromium` | As for a storm video.                                                                                                                                 |

## A wrong fact must be impossible

Nobody looks at these before they go out, so no word in them is written by a machine on the day.

**`ready`** asks the chance posts' own code. `pipeline/snowlight/social/ready.py` runs
`find_chance` (`docs/social.md`, "Chance posts"), so the threshold, the hours it may speak (4 to
7 PM on the area's clock), days off, the age a file may have, the areas and their names are the
same rules, not a copy. It adds a few facts of its own, each only when most of the area's schools
have it: snow or ice, the National Weather Service's warning by name, cold, and the heaviest
hours. `web/video/ready-words.ts` puts those values into fixed sentences, and says of the weather
only what is true of every area told. No amounts, no promise, no advice.

- With nothing to tell (a calm evening, an old file, the switches in `social/facts.md`) it prints
  `no video: ...` with the reason, writes nothing and exits 0.
- It first deletes the `ready` videos of earlier runs, so an old one is never left to be posted.
- Drawing takes minutes, so it asks again at the end. If any number or word has changed, the
  video is deleted. A video has its own name, and its note beside it, only once it has passed
  every check; until then it ends in `.part.mp4`.
- **Whoever posts it must ask once more, just before**: `npm run video -- --kind ready --check
NOTE.json` (the note beside the video). It reads the site's files again and exits 0 when the
  video still stands, and 3 with the reason when it does not: after `until`, made up, or any
  number or word changed.

It needs [uv](https://docs.astral.sh/uv/) for the pipeline's code.

**`why`** reads `web/video/stories.json`: every story with its script, each fact the script uses,
and the sources that say it. There are 40. Each has at least two that are independent
(two news outlets, or one and the district's own words). One agent found it, another checked it from the sources alone, and
a third held the finished script against them; any doubt left the story out. So did any death,
injury, illness, violence, threat, crime, lawsuit, or joke at the cost of a person or a school.
`share` is a guess at how much a stranger would want to send it on. To add a story, do the same,
and run `npx vitest run tests/spoken-video.test.ts`: it refuses one that is not whole.

`how` says whether the school closed or only sent its students home early, and the first line must
say the same. The light is on the school's own place in the school directory (`schools` holds its
NCES ids; a district's are those it has today, and `visit` is the one the camera goes to), or at
`place` for one the directory no longer has.

## The voice

`web/video/voice/voice.ts` is one step: text in, a sound file and the time of every word out.
The captions and the picture follow those times. What an engine answers is kept under a name made
from the engine, its settings and the text, with the sound's hash, so the same script is never
bought twice. A paid answer is written down as it came before anything reads it. Keep that folder
between runs, or the same words are paid for again.

- **Kokoro** ([Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0) is free and
  runs here. Its newer parts do not fit together, so install these:

  ```sh
  uv venv --python 3.12 ~/kokoro && export VIRTUAL_ENV=~/kokoro
  uv pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
  uv pip install kokoro==0.9.4 misaki==0.9.4 'numpy<2' spacy==3.7.5 thinc==8.2.4 soundfile
  uv pip install "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.7.1/en_core_web_sm-3.7.1-py3-none-any.whl"
  export KOKORO_PYTHON=~/kokoro/bin/python
  ```

- **ElevenLabs** (`--voice elevenlabs --voice-id ID`) uses
  [text to speech with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps).
  The key goes in the header `xi-api-key`, which **the network must add**: this code never holds
  one. It asks once and never again by itself, as a call that failed late may have been charged.
  Its test runs on a made-up answer; it has not been run against the real service.

**Say that the voice is synthetic.** Every post's words end with "The voice is computer made."
Set the platforms' own flag too, on every one:

| Where     | What to set                                                                                                                               | What their pages say (read Dec 2026)                                                                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TikTok    | `is_aigc: true` in `post_info` ([Direct Post](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post))               | [Creators must label](https://www.tiktok.com/community-guidelines/en/integrity-authenticity) AI-made content "that shows realistic-looking scenes or people". It does not speak of a voice alone, and their help page on it could not be read. |
| Instagram | `is_ai_generated=true` on [`/media`](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media) | Meta labels AI-made ["video, audio and image content"](https://transparency.meta.com/governance/tracking-impact/labeling-ai-content/).                                                                                                         |
| Facebook  | The AI label in the post's settings; no field for it was looked up.                                                                       | The same.                                                                                                                                                                                                                                      |

## The captions and the picture

One short phrase at a time (34 characters at most), each word bright from the moment it is said.
In a script, `/` ends a caption and `{73%|73 percent}` shows the first and says the second.
Words stay inside x 40 to 320 above y 280, x 40 to 260 under it, and y 96 to 420 of the 360x640
screen: the free part of all three tables above.

Close to the ground the map is OpenStreetMap's data, so `why` carries **OpenFreeMap ©
OpenMapTiles © OpenStreetMap contributors** in the picture for as long as the map is there. Do
not crop it out. `ready` stays as far out as a storm video, where none is due.

**`why`** (`web/video/looks/why.ts`): the headline over the real school, lit, with its town. As the
voice says where it is, the camera jumps out to the whole country and dives back. The school is
dark then but for one point of light, until the turn of the story, when the light runs through it.
At the end it is one light among every school on the map, with snowlightmap.com. Its walls are at
least 9 m high: the map data rarely says.

**`ready`** (`web/video/looks/ready.ts`): the question, the chance as one huge number, and the area
glowing under it, brighter where the chance is higher. The camera flies from area to area, then
shows them all together for the weather, then the whole country with the address.

**How they were picked.** Three designs of each were made apart. Four AI viewers for each kind
saw only still frames and said what they understood and where they would leave. For `why` all four
picked this one (7, 6, 7 and 8 of 10), and all four named the same weak spot, where the place
was told a second time over an empty map: so the jump to the country, and only the town under the
headline. Two also asked for a bridge from the joke to the map: hence "Got snow instead?". For
`ready` three of four picked this one (6, 7, 7, and 6.5 from the fourth), and those three asked for the same
repair: no number may count through chances that are no one's. They are not real viewers. A
fifth saw the four finished samples with no word of what they were (`why` 8, 8 and 7, `ready`
7 of 10); what it found wrong in the picture was repaired after.
