# The Snowlight API

Other people's programs can ask Snowlight whether a school, a district or a whole state is closed,
delayed, remote or dismissing early. Part one is for people who build things with it. Part two,
"For us", is for whoever runs it.

`<root>` below is `https://api.snowlightmap.com`. `OPEN_API` in `api/wrangler.toml` is the switch
("The switch"): while it is off, every address below answers as one that never existed.

## Start

1. Log in on snowlightmap.com, open <https://snowlightmap.com/developers/> and make a key. You see it once: save
   it. An account can have two keys, and they share their calls.
2. Send it with every question, in a header and never in the address:

```
curl -H "Authorization: Bearer <your key>" "<root>/open/v1/closings?school=269999000001"
```

In the PowerShell that comes with Windows, write `curl.exe` for `curl`. Pine Hollow and every other
school in this file is made up, and a question for an id that nobody has is counted: put in a real one,
which `find` below gives you. An answer:

```json
{
  "school": {
    "id": "269999000001",
    "name": "Pine Hollow Elementary",
    "city": "Pine Hollow",
    "state": "MI",
    "district": { "id": "2699990", "name": "Pine Hollow Area Schools" }
  },
  "days": [
    {
      "day": "2027-01-12",
      "which": "today",
      "status": "closed",
      "reason": "winter_storm",
      "posted_at": "2027-01-12T10:14:00Z",
      "minutes": null,
      "time": null,
      "known_from": null
    },
    {
      "day": "2027-01-13",
      "which": "next_school_day",
      "status": "no_report",
      "reason": null,
      "posted_at": null,
      "minutes": null,
      "time": null,
      "known_from": null
    }
  ],
  "read_at": "2027-01-12T11:00:41Z",
  "age_seconds": 73,
  "late": false,
  "next_due": "2027-01-12T11:08:00Z",
  "not_known": [
    "no_report means no list we read named the school. It does not mean the school is open.",
    "We do not know holidays or breaks."
  ],
  "calls": { "cost": 1, "used": 1, "left": 99, "starts_over": "2027-02-01T00:00:00Z" },
  "credit": "Closings from Snowlight, https://snowlightmap.com",
  "link": "https://snowlightmap.com/?school=269999000001"
}
```

One answer of every kind and one error of every code, as the tests get them from the real routes, are
in `api/test/open-golden.json`.

## Questions

All are `GET`, all answer in JSON, and a web page on any site may ask them. A key in a web page can
be read by everyone who opens it, so ask from your own server where you can.

### `GET /open/v1/closings`: 1 call

| Parameter | What it takes |
|---|---|
| `school` | 12 digits, or 8 letters and digits for a private school |
| `district` | 7 digits |
| `state` | two letters: the 48 states and `dc`, not Alaska, Hawaii or the territories |
| `day` | leave it out for both days, or `today`, `next_school_day`, or one of those two as a date |
| `fresh` | `now`: look for a newer reading before answering |

Send exactly one of `school`, `district` and `state`. The ids are the ones in our own links
(`?school=...`), and `find` below gives them. They are the numbers of the federal school directory.

"Today" is the date in the zone where most of the school's state lives. In a state with two time
zones a few schools so get their new day an hour early or late, and in that hour around midnight a day
of theirs can say `no_report` where `too_early` would be right. `next_school_day` is the next Monday to
Friday.

**A district** adds, to each day, `counts` (`closed`, `delayed`, `remote`, `early_dismissal`,
`no_report`) and `schools`: every school that has a report, with its `id`, `name` and `status`. The
others are only counted.

**A state** has, for each day, `totals`, `districts` (every district with at least one report, with
its counts) and `schools` (schools without a district). Whoever is not listed has no report. A few
districts have schools in two states: each state's answer counts only its own.

### `GET /open/v1/find`: free, 50 a day

`name` (3 letters or more) and `state`. Up to 5 districts and up to 8 schools the name fits, best
first; `more` is true when there are others. Type it as you say it, with the town if you like
(docs/ask.md, "What a name can be"). Where nothing fits all of it, you get the schools whose name
starts with it. It never says whether anyone is closed. A find is no call, but it counts toward the
ten a minute.

An id stays the same all school year, so find it once, save it and go by it. A name can be written in
two ways: a few hundred schools with a name like "Community High School" have their district's name in
front in `find` and in a state's answer, as on the site, and not in the answer about one school or
district.

### `GET /open/v1/usage`: free, 10 a minute

Your plan, and the calls and finds used and left.

### `GET /open/v1/chance`

`not_in_plan`, for everyone but the project's owner ("The owner's plan"). A program that wants one
school's chance does not need it: the site's public search answers a school's name with its closing and
its chance, and takes no key (docs/ask.md). Its address is not `<root>`: it stands in
<https://snowlightmap.com/llms.txt>, under "Search by name".

## What the words mean

| `status` | |
|---|---|
| `closed`, `delayed`, `remote`, `early_dismissal` | what a list we read said. For a district: what more than half of its schools have, with no school saying another thing |
| `some_schools` | a district where only some schools have a report, or they differ: read `counts` |
| `no_report` | no list we read named it. **It does not mean open** |
| `too_early` | we can't say anything about this day yet: ask again on `known_from`. On a Friday or Saturday it is so for Monday, and `known_from` is Sunday |

- `reason` is `winter_storm`, `ice`, `extreme_cold`, `flooding`, `hurricane`, `severe_storms`,
  `heat`, `power_outage` or null. New ones can come: treat a word you do not know as null.
- `minutes` is how much later school starts, or how much earlier it ends. `time` is that time at the
  school, `"10:30"`. Many lists give one of the two, or neither.
- `posted_at` is when it was posted: the time the list itself gives, or when we saw it come up on the
  list. It is null when we know neither.
- For a district, `reason`, `minutes` and `time` are there only when all its reports agree.

**There is no status "open".** We read lists of closings. A school that is on none of them may be
open, on a holiday, or closed on a list we do not read. If your program shows "open" for
`no_report`, it will be wrong on somebody's snow day. Do not use this for anything where a wrong
answer could hurt someone, and always link to the school's own page.

## How new an answer is

We go through the lists every five minutes, and a reading is on our host about a minute later. From 6
to 11 PM and 4 to 9 AM at the place, and while a weather alert is out there, every list is opened each
time; at other hours a list is opened every half hour.

- `read_at` is when we last read, `age_seconds` how long ago that was, `next_due` when it pays to
  ask again. It is null when that moment is past already: then wait five minutes.
- An ordinary answer can come from a copy up to a minute old. `fresh=now` looks for a newer reading
  first. It costs the same, and it never makes us read a list more often.
- `late` is true when the reading is over 15 minutes old. Over three hours we give no answer.

## Calls

The free plan has 100 calls a month, 10 calls and finds a minute, and 50 finds a day, for both keys
together. Months, days and minutes are in UTC. Every answer says what it cost and what is left.

**Counted:** an answer, and a 404 for an id that no school or district has. **Not counted:** every
other error, `find`, `usage`.

There is also a limit for all keys together, 1,000 calls and 300 finds a day, `all_used_today`: on a
day when everybody asks at once, the site itself comes first.

100 calls go a long way when they are asked well: ask at `next_due` and not every minute, ask only on
evenings and mornings with snow around, ask for a district and not for each of its schools, and keep
what you got.

## Errors

```json
{ "error": "too_fast", "message": "At most 10 calls a minute. Wait and ask again.", "help": "https://snowlightmap.com/developers/", "retry_after": 6 }
```

Go by `error`: these words never change, the sentences may. `retry_after`, in seconds, comes with
every 429 and 503, also as the header `Retry-After`.

| Status | `error` | What to do |
|---|---|---|
| 400 | `bad_question` | The message says what is wrong with the address, and what it takes |
| 400 | `not_covered` | Alaska, Hawaii or a territory: we do not read lists there |
| 400 | `bad_day` | Only today and the next school day can be asked; the message names both dates |
| 400 | `key_in_address` | Move the key to the header, and replace it: addresses end up in logs |
| 401 | `no_key` | Send the header |
| 401 | `wrong_key` | Copy the key again, or make a new one |
| 403 | `key_stopped` | We stopped it: write to us |
| 403 | `not_in_plan` | Your plan does not have this |
| 404 | `no_such_path` | Look at the address, and use GET |
| 404 | `no_such_school`, `no_such_district` | Look for the id with `find`. This one was counted |
| 405 | `only_get` | Use GET, not HEAD |
| 429 | `too_fast` | Wait until the next minute |
| 429 | `month_used_up` | Wait until the first of next month |
| 429 | `finds_used_up` | Wait until tomorrow, and save the ids you find |
| 429 | `all_used_today` | All keys together used the day's calls, or its finds: tomorrow |
| 503 | `too_many_today` | The storm is too big for this question: ask by district or by school |
| 503 | `updating` | Our list of schools is changing: ten minutes |
| 503 | `no_fresh_data` | Our last reading is too old to trust |
| 503 | `try_again` | It did not work on our side: a minute |

A program that is refused again and again waits for each answer, up to 20 seconds. So stop at the
first 401 or 403, and after a 429 or 503 wait for `retry_after`.

## The rules

- You are 13 or older.
- Show "Snowlight" with a link to snowlightmap.com where you show our data. `credit` and `link` in
  each answer are made for that.
- Do not sell the data or pass on whole lists of it.
- Your key is yours: do not share it or put it into public code.

## What stays the same in version 1

Fields may be added, and so may `reason` words. A field that is there does not go away, change its
name or change its type, and the `status` and `error` words stay. Anything else becomes `/open/v2/`.
If version 1 ends, the page for developers says so first.

---

# For us

## The switch

`OPEN_API` in `api/wrangler.toml`. Only `"on"` is on; a push of that file to the live branch deploys
it, which takes a few minutes. Turning it off the same way is the emergency stop: keys and counts
stay in the database and work again when it is on. It is read once per request, at the top of
`handle()` in `api/src/index.ts`. While it is off:

- every address under `/open/` answers what an unknown one does, byte for byte, and asks no database
  (a test compares them for each route, method and origin);
- the daily sweep still runs, and deleting an account still takes its keys and counts with it;
- the page for developers is not built, nor are the files for whole states: the deploy writes the same
  site, byte for byte, as without them.

## Where things are

| File in `api/src/open/` | |
|---|---|
| `index.ts` | which paths there are, the order of the checks, the waits |
| `plans.ts` | every number: plans, prices, the day's limits, the largest file |
| `keys.ts` | making, naming, replacing and deleting keys; the daily sweep |
| `count.ts` | looking a key up, and counting |
| `source.ts` | fetching, memory, both files of one directory |
| `answer.ts`, `zones.ts` | the answers, worked out without fetching anything |
| `chance.ts` | the chance of no school, by the site's own rules |
| `find.ts` | ids by name, by the finder of the site's search (`api/src/finder.ts`) |
| `slow.ts` | the waits |
| `admin.ts` | what the admin sees, and stopping a key |
| `errors.ts` | every error |

`0009_open.sql` adds three tables: `open_accounts` (one row for each account with a key),
`open_keys` and `open_days` (the sums of a day). Tests: `api/test/open*.test.ts`, with a made-up
world in `open-world.ts`.

## The page for developers

`/developers/` on the site says what one can ask, shows an answer of each kind, the limits and the
rules, and has "Your keys" for whoever is logged in on the map in the same browser. It has no log in of
its own. A key just made stands in the first call too, as long as it is shown. "Try it" makes that same call from
the page and says in words whether the key works: with the key just made, or with one pasted into its field,
logged in or not. It counts like any other call. The admin also sees "Your
own keys" there, and "Everyone's use" with a button that stops a key.

| File in `web/` | |
|---|---|
| `developers.html` | the page; it reads whole without a script |
| `src/copy-developers.ts` | its words. The numbers come from `plans.ts` |
| `src/copy-developers-keys.ts`, `-use.ts` | the words of the keys and of the admin's part |
| `src/copy-developers-try.ts` | what "Try it" says after it asked |
| `src/developers/` | its script: the keys, Try it (`try.ts`), and the admin's part in a file of its own |
| `tools/developers-page.ts` | puts the calls and answers in, from `api/test/open-golden.json` |
| `vite.developers.config.ts` | a build of its own after the site's, into the same `dist/` |

`/about/` links to it and the sitemap names it. The map does not: its first files have no room left. The
build reads the switch from `api/wrangler.toml` too: off, it writes none of this, so `/developers/` is an
address with nothing at it. To look at it:

```
cd web && VITE_API_ROOT=https://api.example.org npx vite build --config vite.developers.config.ts --mode show --outDir /tmp/developers
```

The page prints `https://api.snowlightmap.com` as the API's address (`OPEN_ROOT`). "Try it" asks that address, so
it goes the way a program's call goes. The keys and the admin's part ask the Worker where the map asks it
(`VITE_API_ROOT`), and the page's policy lets the page ask these two and nothing else. A key is shown once and
kept nowhere in the browser; one pasted into the field is gone when the page is left.

## The owner's plan

The admin's account has a plan of its own (`OWNER` in `plans.ts`), and no other account can have it.
Each question works it out from the account behind the key, which must have the admin's role and the
admin's login (`isOwner` in `count.ts`). The word stored in `open_accounts.plan` cannot give it, not
even the word `owner`.

- **No limit** a month or a day. It takes nothing from what all others have together, and works when
  that is used up. Nothing it asks is written to the database, so nobody can tell how much it asks.
- **One brake:** 600 calls a minute for both keys together, against a program gone wild. It is counted
  in memory, so each running copy of the Worker lets 600 through. A refused question waits longer each
  time, as everybody's does; an answered one never waits. **What it does not stop:** a program that asks
  without a pause can use up the day's requests of the whole Cloudflare account ("The day's limits").
- **The same questions as every key**, and the chance. No key opens a route of the account, the keys
  or the admin's pages: those take a session.
- In its answers `calls` is `{ "cost": 0, "used": null, "left": null, "starts_over": null }`, `finds`
  has the same nulls, and `usage` says `"plan": "owner"` with `"limit": null`. The page says "No limit".
- **To make the key:** log in on the map as the admin, open <https://snowlightmap.com/developers/>, name
  a key and press "Make a key". It is shown once. It needs no free place and none of the day's
  changes; ten changes a day are the most here too.
- **To take it away:** delete or replace it there; not even an answer that is being made goes out after
  that. A new admin password does not stop it. "Stop" on that page is for other accounts. If the key
  leaks, nothing here shows it but the Worker's own number of requests. The page says all this to the
  admin, under "Your own keys", with the two questions about the chance.

### The chance

`GET /open/v1/chance?school=` or `?district=`: the chance of no school, and of a delay, as the site
shows them. The chance answers:

```json
{
  "district": { "id": "2699997", "name": "Quiet Lake Schools", "state": "MI", "schools": 2 },
  "day": "2027-01-12",
  "no_school": 38,
  "no_school_text": "38%",
  "delay": 25,
  "delay_text": "25%",
  "why_none": null,
  "comes_on": null,
  "message": null,
  "made_at": "2027-01-12T10:40:00Z",
  "age_seconds": 1314,
  "calls": { "cost": 0, "used": null, "left": null, "starts_over": null },
  "credit": "Chances from Snowlight, https://snowlightmap.com",
  "link": "https://snowlightmap.com/?district=2699997"
}
```

`no_school` and `delay` are whole percent; the two texts are what the site writes (`"<1%"`, `">99%"`,
never a flat 0 or 100). `day` is the day the site would name: today until 7:30 AM at the school or its
buses' start, then the next day. Where the site shows no number there is none here. All five are then
null and `why_none` says why, with a sentence in `message`:

| `why_none` | |
|---|---|
| `posted` | a closing, a delay or a day online is posted for the days that could have a chance: ask `closings`. A district counts as posted when every one of its schools is |
| `no_school_day` | a weekend, a holiday or a break. `comes_on` is the day the next chance comes |
| `not_yet` | the forecast for the next school day is not made yet |
| `not_here` | the forecast has nothing for this place |
| `too_old` | the forecast is over 90 minutes old |

`made_at` is when the forecast was made. The rules are the school panel's own, written again in
`chance.ts`; `api/test/open-chance.test.ts` holds the two to each other over 6,000 made-up moments.

It reads one of the 127 parts of the forecast (docs/predict.md, "The parts"), kept for a minute, and the
closings. **Whole states are left out** and answer `bad_question`: a state's districts lie in all 127
parts, more files than a request may ask for, and reading the whole forecast took 28 ms where a
request has 10.

## Keys

`snow_` and 32 characters. The last six are worked out from the others, so a mistyped key is refused
without the database. The database has only its SHA-256, its name and its last four characters. The
key itself is in one answer, once, and in no log.

These routes take a session of the site, not a key, and only from our own pages:

| | |
|---|---|
| `GET /open/v1/keys` | the account's keys, and its calls and finds |
| `POST /open/v1/keys` `{ name, terms: 1 }` | a new key; 409 `two_keys`, 503 `full`, 400 `terms` |
| `PUT /open/v1/keys/<1 or 2>` `{ name }` | another name |
| `POST /open/v1/keys/<1 or 2>/replace` | a new key in its place; the old one stops at once, the count stays |
| `DELETE /open/v1/keys/<1 or 2>` | gone at once |

An account can make 10 such changes a day and all accounts together 50; deleting is never held back.
At most 300 accounts have keys (`MAX_ACCOUNTS`). A key the admin stopped cannot be replaced or
deleted, and no new one can be made beside it, or stopping it would mean nothing. Deleting the
account works.

A name is 1 to 40 characters without `<`, `>` or marks that turn text around, and has something to see.

The daily sweep drops days older than two months, accounts that asked nothing for a year and made no
key in it, and accounts without a key once their month is over (before that, making a new key would
give 100 new calls). The calls of a deleted key stay in the account's month, and a new key in its
place starts at 0 of its own.

## Counting

An answer is made first and counted after. If the count does not go through, the answer does not go
out. One `UPDATE` holds every condition: the month's calls, the minute, the day's sum, the key not
stopped, the account not disabled. It leaves a random mark, and the day's sum goes up only if that
mark is there. So calls at the same moment cannot pass a limit together. At the turn of a month a
server whose clock is a moment behind cannot bring the old month back.

| | Rows read | Rows written |
|---|---|---|
| A question, a find, a 404 for an unknown id | 10 | 2 |
| `usage` | 4 | 0 |
| What the owner's keys ask: the key is looked at before the answer and after it | 8 | 0 |
| A key with a mistake in it, a wrong question | 0 | 0 |
| The same refusal again within a minute | 0 | 0 |
| An account's first key | 15, and 2 for each account that has keys | 6 |
| Its second key, one in a deleted one's place | 25, 24 | 4, 5 |
| A replaced key, another name, a deleted key | 9, 9, 3 | 4, 3, 1 |

Refused tries at a new key cost no written row, so they can be repeated for nothing. That is why the
accounts are counted only for one that has no key yet, and once a minute when every place is taken.

## The day's limits

The database writes 100,000 rows a day for the whole site. When they are gone nobody can log in and no
alert goes out until midnight UTC. So all keys together, the owner's left out, have 1,000 questions,
300 finds and 50 changes a day: 2,000 + 600 + at most 300 rows. That is 2,900, and the most we have
reckoned for everything else on a storm day is 93,000, more than today's 49,000 (docs/notify.md).

**Few accounts can use up everybody's day.** Ten of them at ten calls a minute take the 1,000 questions
in ten minutes, six take the 300 finds in five, and five take the 50 changes; then everybody else waits
until midnight UTC, and nobody can make a first key. The site itself and the owner's key go on. "Everyone's
use" on `/developers/` shows who it was: stop their keys.

Requests are 100,000 a day for the whole Cloudflare account, refused ones too, and one through
`api.snowlightmap.com` can count twice (docs/open-door.md). When they are gone nobody can log in, and the
API and everything else on the Worker stand still until midnight UTC. One program in a loop could use
them up in hours. That is what the waits are for: the first three refusals are answered at once, then each
waits 2, 4, 8, 16 and 20 seconds, which leaves such a loop about 4,300 requests a day. Ten minutes
without a refusal start it over; a good answer in between does not. `usage` is never counted in the
database, so its ten a minute are counted in memory, by each running copy of the Worker, and then refused
like the others. Waiting takes no computing time. A key's refusals are its own; without a good key they
are counted by network. The list is in one running copy of the Worker alone and holds 1,000 callers: a
brake, not a wall.

**The waits do not hold the owner's key,** because its answers are good ones. At 600 a minute it uses up
the 100,000 in 167 minutes, in about 83 if each question counts twice, and sooner on two copies at once.
Even one question a second is 86,400 a day. So a program of the owner's asks at `next_due` or once a
minute, which is 1,440 a day, and not in a loop without a pause.

If one program does harm, stop its key. If many do, switch the API off.

## Where the answers come from

Only from our own two hosts. No question ever makes us visit a list.

- `live/closings.json` on the live host, kept for 60 seconds, then asked for with its `ETag`.
- `data/files.json` on the site, kept for 5 minutes: it names the directory of the site as it is now.
- The names: `data/schools/open/...` for one school or district (the site has these already) and
  `data/schools/states/1/<version>/<state>.json` for a whole state. The build of the page for
  developers writes those (`web/tools/state-files.ts`), once the API is on. Without them a question
  about a state answers `try_again`; schools and districts work.
- For `find`, `data/schools/find/<version>/...`, which the site's own build writes
  (`web/tools/find-files.ts`, docs/ask.md). Without them it answers `try_again`.

A row of `closings.json` is a place in the directory and nothing else. So the names and the closings
must be of one directory, or a closing would get another school's name. If they differ, both are read
once more, and if they still differ the answer is `updating`.

Each file has 4 seconds and a whole answer 8. A file that does not come or does not read is
`try_again`, never an old copy told as new. The log then says which file it was, and never what was
asked or by whom.

## How big a storm can be

The free plan gives a request 10 ms of computing. Measured on Dec 28, 2026 in the Workers' own
runtime (workerd), on one of our machines: the first call of a fresh copy, which is the slowest, and
the next call. Middle of nine runs, without the runtime's own millisecond.

| `closings.json` | Question | First | Next |
|---|---|---|---|
| 26,860 bytes, the peak of Dec 15, 2026 | Michigan, 47 KB of answer | 6.4 ms | 2.4 ms |
| | one school or district | 5.0 to 5.4 ms | 1.2 to 1.4 ms |
| 80,843 bytes, made up | Michigan, Texas, California | 6.9, 8.1, 10.2 ms | 2.4 to 4.2 ms |
| 97,851 bytes, made up | Michigan, Texas, California | 7.6, 9.9, 12.7 ms | 2.6 to 4.2 ms |
| 194,431 bytes, made up | one school, the largest district | 7.0, 8.3 ms | 1.5, 2.4 ms |
| 26,860 bytes | the chance of a district with 90 schools, with 783 | 6.2, 6.5 ms | 0.8, 0.9 ms |
| 194,431 bytes, made up | the same two chances | 7.1, 7.6 ms | 0.6, 1.0 ms |

The chance was measured with a storm day's forecast, whose largest part is 92,353 bytes. What a `find`
takes is in docs/ask.md: it is the search's own work, less the closings and the chance.

So a whole state is answered up to 81,920 bytes (`STATE_BYTES`), three times the biggest day so far,
and one school or district up to 196,608 (`ONE_BYTES`). Above that the answer is `too_many_today`,
not counted. California passes 10 ms just below the limit, but no winter storm closes schools all over
it. Cloudflare's machines are not ours: look at its own CPU numbers after the first storm.

## The admin

`GET /open/v1/admin/use` (the admin's session): today's sums against the limits, 31 days of them, and
the accounts with keys, the most calls first, with each key's name and last four characters. Never
what was asked. `POST /open/v1/admin/keys/<user id>/<1 or 2>/stop` and `/start` work from the key's
next call, and are in the admin log.

## Switching it on

Decided by the project owner on 2026-12-28 for the free plan: 100 calls a month for each account,
closings only, on the free server plan.

1. **The address first.** `api.snowlightmap.com` is a small door in front of the Worker, with its own
   workflow and one DNS record (docs/open-door.md). <https://api.snowlightmap.com> must answer before the
   page prints it.
2. `OPEN_API = "on"`, push to the live branch. The Worker and the site deploy apart, so a whole state
   and `find` can answer `try_again` for some minutes, not counted. The database's tables come with the
   Worker's deploy.
3. **Look at it,** once both deploys are through. Open `/developers/`: its step in the site's deploy
   (`preview.yml`) does not stop the site when it fails, it only leaves the page and the state files
   out. Make a key. Ask for one school, one district, one state and one name; the last two only work
   with the site's new files, so look at them after the site's deploy and not only after the Worker's.
   Then ask six times with a made-up key: from the fourth on, each answer comes later than the one
   before, while a phone on mobile data is still answered at once. If the phone has to wait too, the
   door does not pass on whose network asks (docs/open-door.md).
4. **In the first storm,** look at three things in Cloudflare's own pages: the Worker's CPU time (over
   10 ms means California is too big: lower `STATE_BYTES`), its requests of the day (100,000), and the
   database's written rows (100,000). And at the day's sums under "Everyone's use" on `/developers/`.

**To stop one program:** "Stop" beside its key under "Everyone's use". It works from the next call.

**To stop everything:** `OPEN_API = "off"`, push. The Worker stops answering a few minutes later, and
`/developers/`, its line on `/about/` and its place in the sitemap go with the site's next deploy, which
the same push starts. Keys and counts stay, and so do the lines about keys in the terms and the privacy
policy: they hold for what is still kept. If the API is off for good, take those out too.

**If a station, or a company behind lists, asks us not to hand its closings out,** do one of these two
the same day:

- Leave its lists out: `status: no_endpoint` for each of them in `pipeline/config/sources/`, with the
  reason in `evidence`. That takes them off the map too, until the published rows say which kind of
  list they came from (`ROWS_HAVE_KINDS`).
- Or switch the API off, and then talk.

## A paid plan, later

Nothing about one shows anywhere, and there is no code for payments. `plans.ts` has two more plans,
both off and without a price. A test keeps them from being switched on before the rows say their kind
of list. For a real one: a yes for each kind of list that may be sold, the bigger server plan and then
higher day limits, a way to pay with everything around it, and terms for buyers. The chance has a price
of 5 calls in `plans.ts` for such a plan.
