# Reels: the morning after schools close

On the morning after a day schools closed, a reel of each area that was hit goes out on Instagram
and on TikTok, both **@snowlightmap**. This is the runbook, start to end. The posts are held and
sent by [Zernio](https://docs.zernio.com), so once they are scheduled this machine can be off, or
wiped: the reel still goes out.

Code: `social/zernio/` (the posting tool), `web/video/` (the video and the plan,
[video.md](video.md)).

**To stop it:** `npm run zernio -- list`, then `npm run zernio -- cancel <id>` for each line. No
machine at hand: sign in at zernio.com and delete the scheduled posts there, or cut the account's
connection there (a post whose account is cut off is held, not sent). A reel that is already out is
deleted in the Instagram or TikTok app. Nothing here starts by itself: with no new `schedule`,
nothing new goes out.

## Once on a new machine

A cloud session is a new machine each time. Every new shell forgets the `export`, so put it in front of
each command that asks Zernio (`accounts`, `reels`, `schedule`, `list`, `result`).

```sh
cd web && npm ci && cd ../social/zernio && npm ci
export ZERNIO_KEY_FROM_PROXY=1     # only where the network adds the key; else ZERNIO_API_KEY, below
npm run zernio -- accounts
```

`accounts` must show one `instagram snowlightmap` and one `tiktok snowlightmap`, both `connected`. If one
is not, `npm run zernio -- connect tiktok` prints an address; the owner opens it, signs in as
@snowlightmap and approves. A line that a `.env` file was not found is normal.

It needs Node 22.18 or newer, `ffmpeg` (with `ffprobe`) and a Chromium: `CHROMIUM=/path/to/chromium`, else
Playwright's own (`npx playwright install chromium` in `web`), else the one in
`$PLAYWRIGHT_BROWSERS_PATH`, as cloud sessions have. The run looks for all this before it pays for a voice.

**The keys.** Two services want one:

| Service | On your own machine | Where the network adds the key by itself (a cloud session) |
| --- | --- | --- |
| Zernio, the posts | `ZERNIO_API_KEY` in the `.env` file at the top of the repository, which git ignores | `export ZERNIO_KEY_FROM_PROXY=1`, and a network that adds it for `api.zernio.com` and `zernio.com` |
| ElevenLabs, the voice | `ELEVENLABS_API_KEY` in the environment | nothing to set; the network adds it for `api.elevenlabs.io` |

With the switch the tool sends a placeholder, and never sees the key. The videos go up to a third
host, which Zernio names each time: the network has to let it through too, and no key goes there (`The
upload to ... was refused` names it). Never put a key anywhere else, and never print that file.

## The evening

**When:** from 6:30 PM Eastern on the closing day, best about 7 PM. By then the map shows the next day
everywhere, and the day's story is whole. Closed on Tuesday: run it Tuesday evening, and the reels go out
Wednesday at 7:15 AM on the area's own clock. Closed on Friday: Saturday morning. After midnight is not
too late. From noon on the day after, it is: the tool refuses it.

**1. Plan.** The same command does every step of the videos, and may be run again at any time.

```sh
cd web
npm run reels
```

It takes the last day that is whole and names it first (`The day schools closed: 2026-12-15`); `--day
2026-12-15` names another. Then:

- `no reel for ...`: done, send nothing. Most days are like that.
- `STOPPED: ... has no script yet`: the normal first stop, also when it ends with an error code. Go on.
- `too late for the reels of ..., and too early`: it is between noon and 6:30 PM Eastern. Come back then.
- Anything else: "When something goes wrong", below.

**2. Write the words**, one `<area>.script.json` for each area, from the facts it printed, in the folder it
names (`web/video/out/reels-<day>`; the facts are in `<area>.facts.txt` too). "The script" says how. Trying
one costs nothing; mend it until it says `good`. That is about numbers, places and times: hold every
other word to the facts yourself.

```sh
node video/script-cli.ts check video/out/reels-2026-12-15/michigan.script.json
```

**3. Make the videos.** The same command, 2 to 7 minutes for each of up to four files. Where a command may
not take that long, run it in the background and look at the end of the log every few minutes:

```sh
nohup sh -c 'npm run reels; echo "exit $?"' > /tmp/reels.log 2>&1 &
```

`exit 0`: every file is ready. `exit 1`: a `NO INSTAGRAM` or `NO TIKTOK` line says which is missing and
why; the others are in the plan and may go. Stopped halfway: run it again, and it goes on where it was.

**4. Look at every file before it is sent.** Beside each video is a sheet of its frames, `<name>.jpg`, and
`report.txt` has what was measured. For a closer look, two frames a second:

```sh
ffmpeg -i michigan-tiktok.mp4 -vf "fps=2,scale=270:-1,tile=8x5" -frames:v 1 look.jpg
```

- The right area and the right date, and the day really was weather.
- The first and the last picture count what the caption says, closed and late.
- After the short rewind at the start every school comes on by itself: the lights and the count grow bit by
  bit, never all at once.
- No bright light where the facts name no school (the dim ones are the neighbor states). Blue is closed, amber is late.
- No flicker, no empty or torn picture, nothing that stands still.
- Instagram: her voice is there from the first frame, there is no pause before her last word, no word is
  cut off, and each number is on the picture as she says it. Names of places sound right.
- TikTok: the file is silent, and its song has no `Look at` line. Play the song in the app, words too.

An agent cannot hear. It goes by the lines in `report.txt` (when the voice starts, each long pause, what is on
the picture as she says each number, every `Look at`)
and says in its report that nobody listened.

Not happy with the words: change the script and run the command again. Not happy with the song: `npm run
reels -- --new-song michigan`.

**5. Send.** The run printed where `plan.json` is.

```sh
cd ../social/zernio
npm run zernio -- check /path/it/printed/plan.json             # must say: The plan is good
npm run zernio -- schedule /path/it/printed/plan.json          # shows what it would send
npm run zernio -- schedule /path/it/printed/plan.json --yes    # sends it
npm run zernio -- list
```

Look that the account is @snowlightmap, the time is the morning after, the hashtags name the area, and the
Instagram reel has `AI label: on` (it cannot be added or taken off later). `list` must then show one line
for each reel and platform, `scheduled`, with the right time and no `HELD`. Not sure that it went? Run the
`--yes` line again: it never sends a second one. Now this machine can be off.

**6. In the morning**, 15 minutes after the time, on any machine, for each area:

```sh
npm run zernio -- result 2026-12-15 michigan
```

It gives the link, or the platform's own reason. TikTok's link comes some minutes after the reel.
**Somebody opens the TikTok and listens**: Zernio does not check that the song plays. If it is silent, or
says the song is not available, delete the reel in the app and see "When something goes wrong".

### Send nothing, and tell the owner why, when

- the day was not weather, or you cannot tell;
- a number in the picture, the caption and the voice differ, and one new run does not mend it;
- a file fails a line of step 4 twice;
- `check` still says `WRONG`;
- it is noon or later on the morning after.

No reel is better than a wrong one. When only one file is bad, take that platform out of its reel in
`plan.json`, and the others may go.

## More about the run

- It says which areas get a reel and why, and picks a song for each TikTok: one that has not been used
  lately, read from the posts at Zernio, and never the same for two reels of a day.
- A day the site has no record of counts as quiet only when the site's own list of days, written after that
  day was over, does not name it either; else the command stops. It keeps nothing of a day without a reel.
- Everything it makes is in `web/video/out/reels-<day>` (`--folder` takes another). What is planned, spoken
  and drawn already stays as it is; a video that something was wrong with is drawn again. Only one run works
  in a folder at a time; a second one stops and says so.
- The sound of the two files differs. `<area>-tiktok.mp4` has none: TikTok plays the song itself, and the
  file has its tempo and length. `<area>-instagram.mp4` has the voice in it, and the picture's clock follows
  what she says. Never a song from TikTok's list there: its licence is for TikTok only.
- When there is no voice (the month's letters are used up, ElevenLabs does not answer, or she speaks with a
  hole in it) it says `NO INSTAGRAM for ...` with the reason, leaves that reel out of the plan, and TikTok
  still goes. Nobody to write or mend a script: `--tiktok-only` goes on without that area's reel on
  Instagram.
- A file with something wrong in it is never in the plan: a pause of more than 0.8 seconds, a flicker, a
  picture that stands still, a last picture that counts something else than the caption.

## The script

About 250 letters, 14 to 19 seconds, told the way a friend tells what happened last night. Each storm gets
its own words. The voice is ElevenLabs' Jessica; every letter is paid for, so the text is held to the record
first.

```json
{
  "day": "2026-12-15",
  "place": "michigan",
  "text": "Monday night, a few small towns call off school. And Michigan sleeps for almost seven hours. Then five A.M. hits. Two hundred closed. Three hundred! ...",
  "moments": [
    { "words": "Monday night", "at": "7:20 PM" },
    { "words": "a few small towns", "from": "7:31 PM", "at": "7:53 PM" },
    { "words": "Michigan sleeps for almost seven hours", "from": "9:55 PM", "at": "4:41 AM" },
    { "words": "five A.M. hits", "at": "5:00 AM" }
  ]
}
```

- **Only the story.** No address, no "look it up", no "free", nothing that sells. The address is on the
  screen.
- **A moment** is some words of the text and the time the picture's clock shows as she starts them; with
  `from`, the clock is there as they start and at `at` as they end. A PM time is the evening before. Every
  number, place and time she says needs one, and the clock only runs forward.
- **Every number is true at its moment.** The check compares it with what the picture shows then, and with
  the day or hour named before it in its sentence: "Monday night, six hundred closed" says six hundred on
  Monday night, also as two moments. A smaller place and its number go in one moment.
- **The clock runs on while she talks**, so give a number that is passed on the way a `from` and an `at` one or
  two minutes apart. Else the picture is past it before she has said it.
- **"A few" is a few on the big number too**, which counts the whole place, until the words around it are
  over. The clock runs on while she talks, so give those words a `from` and an `at` close to each other.
  Changing only the times costs nothing: the voice stays as it is.
- **Say what the first sentence is about**: "call off school", not "call it off".
- **Say whose number it is** right after naming a smaller place: after "Michigan wakes up", "five hundred
  closed" sounds like Michigan's. In a reel of the Great Lakes it is "five hundred closed across the Great
  Lakes". "Across the country" is only for a reel of the whole country.
- **Nobody, everybody, everything, "all of", "most of", "half of", "the whole"** never stand in a sentence
  with schools in it: the record does not say how many stayed open. "Everybody goes to bed" is fine.
- **Numbers and times in words** ("five thirty"), and only `. , ! ? ' -` as marks.
- **No odd pauses**: never a last sentence of one or two words, no two dots, no loose dash, and no hyphen in
  the last word ("seventy-three."): put a word after it.
- **People hear it the morning after.** "Last night" would be the wrong night: name the day.

## The plan file

`npm run reels` writes it, `plan.json` in the day's folder, and writes it anew each time (only `again`
and `gone` stay). `schedule` takes one written by hand just as well. A platform left out gets no post. Paths start
from the plan's own folder.

```json
{
  "day": "2026-12-15",
  "reels": [
    {
      "area": "michigan",
      "at": "2026-12-16T07:15:00-05:00",
      "caption": "...\n\nsnowlightmap.com\n\n#Michigan #SnowDay #SchoolClosings",
      "instagram": { "file": "michigan-instagram.mp4", "syntheticVoice": true },
      "tiktok": {
        "file": "michigan-tiktok.mp4",
        "song": {
          "clip": "7483181394770675713",
          "name": "S'enfuir par les toits",
          "artist": "Skabe",
          "startMs": 0,
          "endMs": 10000
        }
      }
    }
  ]
}
```

| Field | What it is |
| --- | --- |
| `day` | The day schools closed, not the day of the post. |
| `area` | As in `npm run video -- --place`. |
| `at` | The next day between 5 AM and noon, on the area's clock with its offset. |
| `caption` | For both platforms. One inside `instagram` or `tiktok` replaces it there. |
| `syntheticVoice` | Needed when the Instagram file has sound: `true` puts Instagram's AI label on. |
| `song.clip` | The clip's id, **in quotes** (JSON numbers lose its last digits). |
| `song.startMs`, `song.endMs` | The part of the clip that plays, as long as the video. |
| `song.volume` | 1 to 100; 100 when left out. |
| `coverMs` | The moment used as the cover. Left out: the start, where the whole map stands. |
| `again` | Only for a new try, below. |
| `gone` | The id of a post you deleted in the app, below. |

`check` holds the files to what both take: upright 9 by 16 and at most 1080x1920, H.264, 5 to 90
seconds, 100 MB at most, the index (moov atom) at the front, and no sound track at all for TikTok.
A plan is refused as a whole: one wrong line and nothing of it is sent.

## It never posts twice

Every post carries a name made of the closing day, the area and the platform
(`reel-2026-12-15-michigan-tiktok`, its `externalId` at Zernio). Nothing about it is kept on this
machine.

- Before the upload and again before the post, the tool asks Zernio what it holds under that name.
  Anything waiting or out: it says `already there` and sends nothing. So running the same command
  again is always safe, and it is what to do after a crash.
- The post is sent with an idempotency key made of the same name. Of two runs at the same moment,
  Zernio takes one and refuses the other. Zernio remembers a key for 24 hours.
- A post that failed or was cancelled is not sent again by itself. Put `"again": 1` beside its
  `"file"`, then 2, and so on; the tool says which number it wants. One that was cancelled, somebody
  stopped: leave it so unless a person asks for it.
- A day has two areas at most, also when it was planned twice, on two machines. When Zernio holds reels
  of the day that this plan does not know, no third area goes out, nor one that shows the same schools
  as they do.
- A post that is there but will not go out in time (a draft, another time, an account cut off) is not
  sent again either; the tool says what is wrong and ends with an error.
- A reel deleted in the app stays `published` at Zernio, which notes only later, up to some hours, that it
  is gone. To send another before that, name the old one too: `"gone": "<its post id>"` beside
  `"again"`. A post that is not out yet is never taken for gone.

The tool cannot see a reel posted by hand in the app, nor one made with `draft` and `publish`.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| TikTok refused the song, or it plays silent | Silent and out: delete the reel in the app first. Mark the song `"refused": true` in `songs.json` ("The songs" says how that is kept), then `npm run reels -- --new-song michigan` makes the video again to another one. In the plan put `"again": 1` beside the TikTok file, and for a reel you deleted `"gone": "<post id>"` too (`result 2026-12-15 michigan` names it); a new `at` if the time has passed. Go on from step 4. Instagram's reel is `already there` and stays as it is. |
| `play the same song` | `--new-song` for the area it names. |
| A song `is on none of the lists` | It is not on TikTok's lists any more, and may have left the library. Play it in the app: no sound there, no sound in the reel. `--new-song`, or new songs ("The songs"). |
| `another run is at work` | Let it finish and run the command again. If there is none, delete the file it names. |
| `does not say yet that no school closed` | The day is not over, or was typed wrong, or the live data has a gap for a moment. Look at the date, then try again. |
| `no song was picked` | The lines above it say why: Zernio did not answer, its key is missing, or an account is cut off. Mend that and run the same command again. `--used <clip>,<clip>` names the clips that went out by hand, oldest first. |
| `NO INSTAGRAM for ...` | The line says why. Once it is mended, the same command makes what is missing. |
| `can still change` | The line names the time in the East and the day to plan now. Before 6:30 PM Eastern, wait. |
| `the live data does not answer`, or a file `is not there` | The site is down or changing over. Run the same command again in a few minutes. No script is at fault. |
| `the record of ... changed since it was planned` | Delete the `day.json` it names and run the same command again. The scripts stay; mend the number that is wrong now. |
| `the time zones of ... are not known` | The site lost a file that every number needs. Send nothing while it says so, and tell the owner. |
| `no browser starts` | The line says how to get one. Nothing was paid for. |
| A video is `WRONG` twice in the same way | Leave that file out of the plan, and tell the owner. |
| `did not come in time` (the voice) | Run the same command again in 3 minutes. It looks for that voice first, so it is not paid for twice. |
| No song will do | Leave the area's `tiktok` out. A silent reel is worse than none. |
| `the morning after ... is over` | It is noon there or later: send nothing. Until noon a reel whose time has passed goes out at once. |
| `LATE: due ... and not out` | Ask again in 10 minutes. Still not out, or no longer morning: `cancel` the id it names, and tell the owner. |
| `another plan of ... has reels of ... there already` | The day was planned twice. Keep the reels that are there. |
| `Did not go out` in `list` | A reel of the last three days failed, with the reason. Never send it later: it is old news. When TikTok refused the song, see the first line here. |
| `account ... is not connected any more`, or `HELD: the account lost its connection` | `connect` for that platform, and the owner approves. Without it, the other platform's reels still go: take this one out of each reel in the plan. As far as Zernio's docs say, a held post then goes out by itself, even when its time has passed: cancel it first if it is no longer morning. |
| `WAITS on a TikTok limit` | TikTok takes 15 videos in 24 hours and 6 a minute. It goes out by itself later. Cancel it if that is too late. |
| The upload was refused | Run the command again. An upload no post uses is deleted after 7 days. `Proxy response (403)`, here or for the voice: this machine's network does not let the host through, and only its owner can allow it. |
| Post was made, `but it is "draft"` or `will not go out as planned` | `cancel` the id it names, and do not send more until you know why. |
| `the same reel is there twice` | `cancel` one of them at once. |
| `spam_risk`, or too many posts in 24 hours | TikTok's own limit. Do not try again that day. |
| A failure with no clear reason | `result <id>` gives the platform's own words and the request id to give Zernio's support. |

`again` for a failed post: first look in the app that the reel is really not there.

## Which reels a day gets

`web/video/area.ts` decides, from the day as each place's video ends. The code that makes the video
tells the day here too (`web/video/day.ts`; [video.md](video.md), "Where the lights come from"), so a
caption has the numbers of the last picture.

- **A state weighs** its closed schools, and a quarter of its late ones. **100** makes a reel: 100
  closed, or 400 late.
- **Two reels at most**, the hardest hit state first.
- **A region** goes instead when no state weighs 100, but one region holds 80% of the day and weighs
  200. When three states or more are over 100 and none has a third of the day, the region (or the
  whole country) goes first and the hardest hit state second.
- **Left out**: a place where fewer than 5 districts closed (a power cut or a threat closes one), one
  where more than a tenth of the closed schools name something else than weather as their reason, one
  whose schools were only shown closed after noon, one where more than a tenth of the closings turned into
  late starts by noon, and one whose lights all came on in one minute (a
  video of it would stand still). A school that names another reason than weather is never counted, but
  the record names one for very few schools, so **a person still looks** that the day was weather.

The 100 comes from the 30 days the public record held on Dec 24, 2026. The nine heaviest state days were
687, 645, 197, 160, 138, 129, 117, 86 and 69: 100 lies in the gap. Of the days without such a state, Dec 18
weighed 215 in the South, and the next one, Dec 17, 78 in the whole country. What those days give:

| Day | Reels | Hardest hit states: closed / late |
| --- | --- | --- |
| Mon, Dec 14 | Missouri, Arkansas | MO 643 / 7, AR 160 / 0, NM 29 / 27 |
| Tue, Dec 15 | Michigan, Indiana | MI 673 / 55, IN 46 / 368, MO 129 / 1 |
| Wed, Dec 16 | Kentucky | KY 96 / 84, TN 53 / 62, WV 3 / 127 |
| Fri, Dec 18 | The South | TN 66 / 6, VA 57 / 0, KY 39 / 37 |
| Wed, Dec 23 | Minnesota | MN 197 / 0, WI 61 / 0, IA 37 / 0 |
| the 25 others, Nov 12 to Dec 24 | none | at most CO 15 / 94 (Dec 3), IN 0 / 75 (Nov 16), NY 33 / 31 (Nov 13) |

`--plan` only says which areas a day gives. `--now 2026-12-15T19:00:00-05:00` runs a past day as if it were
then, to try the whole evening; with `--used <clip>` it does not ask Zernio.

**The time** (`web/video/when.ts`) is 7:15 AM the next day on the clock most of the area's lit schools
keep. Planned later than that, the reel goes out at once; from noon there on it is not planned.

## The caption

One or two sentences with the numbers the video ends on, the address, the hashtags; the same on both
apps (`web/video/caption.ts`). `web/tests/storm-reels.test.ts` holds the words to the copy lint.

**Five hashtags**, for both apps stop there. Instagram said so in
[Dec 2025](https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/),
TikTok's app has done it since
[Aug 2025](https://www.socialmediatoday.com/news/tiktok-implements-five-hashtag-limit-per-post/757857/).

- **The state**, or the two or three hardest hit states of a region or the country.
- **Up to two cities** (`web/video/towns.ts`): the ones with the most students of closed schools
  within 40 miles, from the cities the site's own map names. A city needs 10 of the schools and 10% of
  the students, and 10% of all the schools within 12 miles of its middle, so an open city is not named
  for what closed in the towns around it (Indianapolis, Dec 15, 2026: 2 of 338). Two cities within 40
  miles of each other are one. Where the map names none, the town of the schools' addresses, from
  10 schools and 5,000 students on. Never a school or a district.
- **`#SnowDay`**, November to March, unless the record names floods, storms or a hurricane more
  often than snow and ice. Without it a third city fits.
- **`#SchoolClosings`**, or `#SchoolDelays` on a day that is mostly late.

A name that is also a word or a better known place has its state's letters (`#MobileAL`,
`#PortlandME`), by the same list as the posts on X; so has every town the map does not name
(`#LondonKY`). The states' weather tags (`#MIwx`) are left out: they are in use on X, but nothing
found shows people use them on Instagram or TikTok.

## The songs

TikTok gives a business account a list of the 100 songs that trend now among the ones a business may
use (its Commercial Music Library), one list for each country. Other songs are not allowed for a
business, whatever plays in the app. The list moves, so refresh it **each month**, and before the
first storm after a quiet stretch:

```sh
cd social/zernio
npm run zernio -- songs /tmp/reels/lists
```

This saves 17 lists, `c_US.json` and so on: US, CA, GB, IE, AU, NZ, ZA, PH, MX, BR, ES, FR, DE, IT,
NL, SE, PL. (It asks `GET /v1/accounts/{id}/tiktok/commercial-music?countryCode=US` for each.) Go
through the names by hand, `tracks[].name` and `artist`, the US list first, and keep a song only when all
of this is true:

- **A real artist**: search the name; there are other songs, listeners, a page of their own.
- No sound effects, and no stock music: names like "Uplifting feeling, innovation(1080469)".
- No Christmas or holiday songs after December.
- Nothing that was a big TikTok sound around 2020: it makes the reel look old.
- No orchestras and no classical pieces.
- It has a clip (`clip.id`). Take that id. The track's own `id` can show people in other countries
  that the song is not available, and `commercialMusicId` is refused.
- Listen to the preview (`clip.previewUrl`): a clear beat, 100 a minute and up looks best, and a part
  as long as the video that starts on a beat. `startMs` and `endMs` count from the start of the clip,
  which is often only 60 seconds, sometimes 15.

The songs kept are in `social/zernio/songs.json`, each with the part of its clip that plays (`startMs`,
`endMs`), and the `--bpm` and `--seconds` for `npm run video`: the lights then start on one of the song's
beats and the last one is on by another, and the video is a whole number of bars long. Between the two
the lights come one by one, not on the beat. A slow song has twice its count as `bpm`, for its half beats
sound too. `lists` says where it stood and at which place. `"sure": false` means its beat is hard to pin
down: listen to it with the video before it goes out. Tempo and bars were measured, not heard, so **a
person listens to a new song's part, words too, before its first reel**.

`npm run reels` picks the next one (`social/zernio/next-song.mjs`), and no song comes twice before every other
came once. Which ones went out is read from the TikToks Zernio holds (`social/zernio/used.mjs`), so
nothing is kept on this machine. It also reads the lists each song was picked from: of the songs whose turn
it is, one that is still on a list goes first. When none is, it takes the next one and says so, for
a list is only what trends now, not the whole library. `npm run zernio -- next-songs 2026-12-15 michigan`
shows the choice. Give a song that TikTok turned down `"refused": true` and it is passed over.

**Commit and push every change of `songs.json`** to the branch the evening runs from: a mark that stays on
this machine is gone with it, and the song comes back. Who may not push tells the owner the clip's id.

**Upbeat songs only**: fast, with drums on most beats, like What You Saying. Off The Ground is
too calm; the calm ones are marked `refused` and stay out.

Throw out last month's songs that are on no list any more: a song that left the library fails in the
morning. The songs in the file now were picked in December 2026, so refresh them before the first school
days of January.

## What is sent

`social/zernio/post.mjs` builds it, for Zernio's API v2:

- **Instagram**: a Reel that shows in the feed too (`shareToFeed`), and `isAiGenerated` only when the
  plan says the voice is synthetic.
- **TikTok**: public, with comments, duets and stitches on; without the "Promotional content" label
  (`commercialContentType: none`). That is the owner's choice (Dec 24, 2026), so do not turn it on
  again without asking. TikTok's own rule asks a business for the label (`brand_organic`) on a post
  that promotes it, and TikTok may hold back or take down one it thinks should have had it; once a reel
  is out the label cannot be added or taken off. Also sent: the two consent flags TikTok wants, which
  stand for the look in step 5; the song by its clip id, and the video's own sound at 0.

Traps found on the way: a post whose time has passed goes out at once; `isDraft` wins over
`publishNow`, so a draft goes out only when both are sent; Zernio's `published` for TikTok means that TikTok
took the post, not that the song plays; the same words and the same video sent twice in 24 hours are
refused (`duplicate_content`).

## Tests

```sh
cd social/zernio && npm ci && npm test
```

They use the official SDK with a fake Zernio in memory, and never the network or a key. They make
small videos, so they need `ffmpeg`. The `social` job of `ci.yml` runs them on every push. The evening's run, the words and the pictures have theirs in
`web/tests/storm-*.test.ts`, which every push runs.
