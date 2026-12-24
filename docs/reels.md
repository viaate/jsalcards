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

## When to run it

On the evening of the day schools closed, or before 7 AM ET the next morning. The day's story is
whole at noon Pacific; the reel goes out at 7:15 AM on the area's own clock.

- Closed on Tuesday: run it Tuesday evening, the reel goes out Wednesday morning.
- Closed on Friday: it goes out Saturday morning.
- Too late for the morning: skip the day. It is old news by noon, and the tool refuses it.

## Once on a new machine

```sh
cd web && npm ci && cd ../social/zernio && npm ci
```

It needs Node 22.18 or newer and `ffmpeg` (with `ffprobe`). The key is `ZERNIO_API_KEY` in the
`.env` file at the top of the repository, which git ignores. Never put it anywhere else, and never
print that file. Then look at the accounts:

```sh
cd social/zernio
npm run zernio -- accounts
```

It must show one `instagram snowlightmap` and one `tiktok snowlightmap`, both `connected`. If one is
not, `npm run zernio -- connect tiktok` prints an address; the owner opens it, signs in as
@snowlightmap and approves.

## The run

The commands below are for schools closed on Dec 15, 2026. Put the day's files in one folder outside
the repository (here `/tmp/reels`).

**1. Plan.** Which areas get a reel, when, and the words under it:

```sh
cd web
npm run reels -- --day 2026-12-15 --plan /tmp/reels/plan.json
```

No reel for the day: stop here. That is most days.

**2. Make the videos.** For each area in the plan two files, since the sound differs:

- **TikTok**: no sound in the file. TikTok plays the song itself. Pick a song from the list ("The
  songs" below), a part of it as long as the video, and make the video on its beat (`--bpm`).
- **Instagram**: the sound is in the file, a voice that tells the storm. Never a song from TikTok's
  list: its licence is for TikTok only.

```sh
npm run video -- --day 2026-12-15 --place michigan --bpm 120 --out /tmp/reels/michigan-tiktok.mp4
```

**3. Finish the plan.** Add the files and the song to each reel ("The plan file" below).

**4. Check.** Reads the files and the plan, and never the network:

```sh
cd ../social/zernio
npm run zernio -- check /tmp/reels/plan.json
```

Mend every `WRONG` line. Read every `Look at` line.

**5. Look before the yes.** Without `--yes`, `schedule` sends nothing and prints
exactly what it would send:

```sh
npm run zernio -- schedule /tmp/reels/plan.json
```

- Watch each file from start to end. Is it the right day and the right area? Does the count in the
  caption match the last picture? Did the lights fall on the beat with the song playing beside it?
- Listen to the Instagram file: the names of places, the numbers, no song from TikTok.
- The account is @snowlightmap, the time is the morning after.
- The hashtags name the area. Five at most: both apps stop there.
- `AI label: on` for a voice made by a computer. The label cannot be added or taken off later.
- The song's name and artist are the ones you picked.

**6. Send it to Zernio.**

```sh
npm run zernio -- schedule /tmp/reels/plan.json --yes
npm run zernio -- list
```

`list` must show one line for each reel and platform, `scheduled`, with the right time. A line that
says `HELD` will not go out until it is mended.

**7. In the morning**, some minutes after the time, ask how each did:

```sh
npm run zernio -- result 2026-12-15 michigan
```

It gives the link, or the platform's own reason. TikTok's link comes some minutes after the reel.
**Open the TikTok and listen**: Zernio does not check that the song plays. If it is silent, or says
the song is not available, delete the reel in the app and see below.

## The plan file

`web/video/reels.ts` writes `day` and, for each reel, `area`, `at` and `caption`. You add
`instagram` and `tiktok`; a platform left out gets no post. Paths start from the plan's own folder.

```json
{
  "day": "2026-12-15",
  "reels": [
    {
      "area": "michigan",
      "at": "2026-12-16T07:15:00-05:00",
      "caption": "...\n\nsnowlightmap.com\n\n#Michigan #SnowDay #SchoolClosings",
      "instagram": { "file": "michigan-voice.mp4", "syntheticVoice": true },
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
  `"file"`, then 2, and so on; the tool says which number it wants.

The tool cannot see a reel posted by hand in the app, nor one made with `draft` and `publish`.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| TikTok refused the song, or the song is not available | Pick another song from the list. A new song has another beat, so make the TikTok video again with its `--bpm`. Put the new file and song in the plan with `"again": 1`, a new `at` if the time has passed, and run steps 4 to 7. Instagram's reel is `already there` and stays as it is. |
| No song will do | Leave the area's `tiktok` out. A silent reel is worse than none. |
| `"at" passed ... minutes ago` | Up to 30 minutes late it goes out at once. Older: write a time a few minutes from now, before noon. |
| `account ... is not connected any more`, or `HELD: the account lost its connection` | `connect` for that platform, and the owner approves. As far as Zernio's docs say, a held post then goes out by itself, even when its time has passed: cancel it first if it is no longer morning. |
| `WAITS on a TikTok limit` | TikTok takes 15 videos in 24 hours and 6 a minute. It goes out by itself later. Cancel it if that is too late. |
| The upload was refused | Run the command again. An upload no post uses is deleted after 7 days. |
| Post was made, `but it is "draft"` or its time is wrong | `cancel` the id it names, and do not send more until you know why. |
| `the same reel is there twice` | `cancel` one of them at once. |
| `spam_risk`, or too many posts in 24 hours | TikTok's own limit. Do not try again that day. |
| A failure with no clear reason | `result <id>` gives the platform's own words and the request id to give Zernio's support. |

`again` for a failed post: first look in the app that the reel is really not there.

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
`endMs`), and the `--bpm` and `--seconds` for `npm run video`: the lights then fall on the song's beat
from its first bar, and the video is a whole number of bars long. A slow song has twice its count as
`bpm`, because slow steps look dull. `lists` says where it stood and at which place. `"sure": false`
means its beat is hard to pin down: listen to it with the video before it goes out. Tempo and bars were
measured, not heard, so **a person listens to a new song's part, words too, before its first reel**.

`nextSong(songs, log)` in `social/zernio/next-song.mjs` picks the next one: `log` is the clip ids that went
out, oldest first, and no song comes twice before every other came once. Give a song that TikTok turned
down `"refused": true` and it is passed over.

Throw out last month's songs that are on no list any more: a song that left the library fails in the
morning. Do not give two reels of one morning the same song.

## What is sent

`social/zernio/post.mjs` builds it, for Zernio's API v2:

- **Instagram**: a Reel that shows in the feed too (`shareToFeed`), and `isAiGenerated` only when the
  plan says the voice is synthetic.
- **TikTok**: public, with comments, duets and stitches on; marked as our own brand
  (`commercialContentType: brand_organic`, which TikTok asks of a business and shows as "Promotional
  content"); the two consent flags TikTok wants, which stand for the look in step 5; the song by its
  clip id, and the video's own sound at 0.

Traps found on the way: a post whose time has passed goes out at once; `isDraft` wins over
`publishNow`, so a draft goes out only when both are sent; Zernio's `published` for TikTok means that TikTok
took the post, not that the song plays; the same words and the same video sent twice in 24 hours are
refused (`duplicate_content`).

## Tests

```sh
cd social/zernio && npm test
```

They use the official SDK with a fake Zernio in memory, and never the network. No GitHub check runs
them: run them after any change here.
