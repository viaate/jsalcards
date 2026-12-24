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

On the evening of the day schools closed, or before 7 AM ET the next morning. The map turns to the
next day at 3:30 PM Pacific (6:30 PM ET), and from then on the day's story is whole. Before that the
plan stops, for its numbers could still change. The reel goes out at 7:15 AM on the area's own clock.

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
  songs" below), a part of it as long as the video, and give the video its beat (`--bpm`): the
  build starts on a beat and ends on one, and between them every school comes on by itself.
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
  caption match the last picture? With the song
  playing beside it, do the first light and the full count land on a beat?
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
  whose schools were only shown closed after noon, and one whose lights all came on in one minute (a
  video of it would stand still). A school that names another reason than weather is never counted, but
  the record names one for very few schools, so **a person still looks** that the day was weather.

The 100 comes from the 30 days the public record held on Dec 24, 2026. The nine heaviest state days were
687, 645, 197, 160, 138, 129, 117, 86 and 69: 100 lies in the gap. Of the days without such a state, Dec 18
weighed 215 in the South, and the next one, Dec 17, 78 in the whole country. What those days give:

| Day | Reels | Hardest hit states: closed / late |
| --- | --- | --- |
| Mon, Dec 14 | Missouri, Arkansas | MO 643 / 7, AR 160 / 0, NM 29 / 27 |
| Tue, Dec 15 | Michigan, Indiana | MI 673 / 55, IN 46 / 368, MO 129 / 1 |
| Wed, Dec 16 | Kentucky | KY 96 / 84, TN 53 / 62, WV 0 / 139 |
| Fri, Dec 18 | The South | TN 66 / 6, VA 57 / 0, KY 39 / 37 |
| Wed, Dec 23 | Minnesota | MN 197 / 0, WI 61 / 0, IA 37 / 0 |
| the 25 others, Nov 12 to Dec 24 | none | at most CO 15 / 94 (Dec 3), IN 0 / 75 (Nov 16), NY 33 / 31 (Nov 13) |

`--now 2026-12-16T03:00:00-05:00` plans a past day as if it were then.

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
  within 40 miles, from the cities the site's own map names. A city needs 10 of the schools, 10% of
  the students and 5% of all the schools around it, so an open city is not named, and two cities within
  40 miles of each other are one. Where the map names none, the town of the schools' addresses, from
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

`nextSong(songs, log)` in `social/zernio/next-song.mjs` picks the next one: `log` is the clip ids that went
out, oldest first, and no song comes twice before every other came once. Give a song that TikTok turned
down `"refused": true` and it is passed over.

**Upbeat songs only**: fast, with drums on most beats, like What You Saying. The owner turned down Off The
Ground as too calm; the calm ones are marked `refused` and stay out.

Throw out last month's songs that are on no list any more: a song that left the library fails in the
morning. Do not give two reels of one morning the same song.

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
cd social/zernio && npm test
```

They use the official SDK with a fake Zernio in memory, and never the network. No GitHub check runs
them: run them after any change here.
