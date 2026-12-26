# Notifications

Signed-in people can get a notification on their phone or computer about the
schools they saved (up to 5): when a school closes, starts late, goes remote or
lets out early, when that changes or the school says it is open, when tomorrow's chance of no
school gets high, and, if they want it, an evening check. It is free: web push
through each browser's own push service, sent from GitHub Actions in this
public repository, with the accounts database on Cloudflare's free plan. There
is no email. The iPhone app's own alerts and its storm card need no account and
go another way: [iPhones](#iphones), below, off until it is switched on.

## What a person gets

For each saved school, in Settings > Notifications:

| Kind | When | Default |
|---|---|---|
| **Closings, delays and early dismissals** | As soon as the map shows the school closed, delayed (with its time), remote or dismissing early on its today or tomorrow; again when that changes; and when the school says it is open after all. At most 4 a school-day. Sent at any hour. | On |
| **High chance of no school tomorrow** | When tomorrow's chance first reaches the person's threshold (30, 50 or 70%). At most once per school and day, plus once more only if it then rises 20 points or more. | On, at 50% |
| **Evening check** | At the person's chosen time (5 PM to 9:30 PM), tomorrow's chance for each saved school when it is 10% or more. | Off, 8 PM |
| **Quiet hours** | Hold chance and evening notifications (from and to, on the hour). Closings still come through. | 10 PM to 5 AM |

Every time is the school's own local time: its today and tomorrow, its evening,
its quiet hours. A held chance notification is sent after quiet hours if the
chance is still that high and it is still about tomorrow. (Tomorrow's chance, its
forecast in it, first comes in at midnight Los Angeles time, 3 AM Eastern: inside
the default quiet hours, so a phone that keeps them hears of it no sooner than 5
AM. One that turned them off can be told at any hour.) An evening check is sent
only in the three hours after its time. A school-day that already shows a
status gets no chance notification, nor does one whose status the account was
told, also once its row is off the map, until **Open today** lifts it.

A status is lifted only where the school has said it is open that day (an open
statement in `opens.json`, or the admin's **Open**): the person hears "Open
today". A status that only leaves the map is never said to be lifted, because
a school with no row has no status on file, which is not the same as open: a
source whose read failed is held off the map until it reads again
(docs/live.md), a blanked file shows no status at all, and a list can drop a
row. Nothing is sent then, and nothing again if the same status comes back.
A school-day gets at most 4 status notifications, so a status that flips
between passes cannot keep sending.

A status that changes, an "Open today" and a chance that rose take the place of
the earlier notification on the phone and ring again. (The sender sends each only
when it says something new; the first chance and the evening check come once.)

A chance or evening notification is kept by the push service for 45 minutes
only (a closing until the end of its day), so a phone that comes online later
never shows a chance that later passes may have moved.

The words are the site's (src/copy-notify.ts), written by the service worker
when the notification shows: the title is the school's name, the text is
"Closed today (Tue, Jan 12)", "Delayed start tomorrow (Wed, Jan 13). 2-hour
delay. Starts at 10:00 AM", "Open today (Tue, Jan 12)", "Tomorrow (Wed, Jan
13): 62% chance of no school", and after a rise of 20 points or more "Tomorrow
(Wed, Jan 13): 82% chance of no school. It went up." (the number first, as a
closed notification can cut its line short). A notification delivered late
names the date instead of "today". A tap opens the map on the school
(`?school=ID`).

A status's text is in sentences: its status line and day as the panel says
them, then each of its times. Its plain details (docs/live.md, plain details)
follow in the same run of sentences, in the site's words (src/copy-details.ts,
written by the worker after the status): "Delayed start today (Tue, Jan 12).
2-hour delay. Starts at 10:00 AM. For students and staff. Buses run snow routes.
No breakfast." The push carries them as codes (`details`, only when there are
some). The text holds at most 160 characters, about what a lock screen shows:
the status, its day and its times always show, and the details fill what is
left, whole sentences in their order (who, buses, meals, pre-K, after school,
offices), the last ones left out first. Details go with the status's push: a
change of the details alone sends nothing (the log's value is the status and
its times, as before), and a payload whose details do not read says the status
alone.

**Asking**: the browser's permission question only ever follows a press of
**Turn on notifications**, in Settings or in the small offer that shows once
after saving a school (**Not now** hides that offer on this device). Nothing
asks on page load.

**iPhone and iPad**: Safari shows web notifications only for a site added to
the home screen (iOS 16.4 or later). In Safari itself, Settings shows how to
add it instead of the switch (one row, its steps behind **How**); opened from
the home screen, the switch works.

**Private schools**: their own chances (docs/predict.md, private schools) are
used, so a saved private school gets chance and evening notifications like a
public one.

**Each browser's notifications last as long as the sign-in they were turned
on in.** Logging out on a device stops that device's. A password change stops
every other device's (this one carries over to the new sign-in); an admin
password reset or disable stops all of them; a sign-in that expires (30 days
without a visit) stops its device's until the same account signs in there
again. **Turn off everywhere** in Settings stops every device at once.
Deleting an account removes all of its subscriptions, settings and its sent log
at once. A disabled account gets nothing.

A browser remembers which account turned its notifications on. Signing in
there again as that account brings them back; signing in as another account
turns them off on that browser, and that account gets its own only by turning
on the **Notifications** switch in Settings. Nobody starts getting another person's
notifications, or moves them, without asking.

## How it works

- **The API** (`api/src/notify.ts`, migration `0004_notify.sql`, additive):
  `GET /v1/push/key` (the VAPID public key; 404 until there is one),
  `PUT /v1/me/push` and `DELETE /v1/me/push` (this browser's subscription,
  kept with the session it was turned on in; `{"all": true}` deletes every
  browser of the account; an account keeps its newest 5; only Chrome's, Edge's,
  Firefox's and Safari's push services are accepted), `GET` and
  `PATCH /v1/me/notify` (the settings, and how many browsers whose sign-in
  lasts get notifications). Tables: `push_subscriptions` (with the session's
  `token_hash` as `session_hash`, and the push service's refusals in a row),
  `notify_settings` (no row: the defaults) and `notify_sent` (what each account
  was sent for a school, kind and day). Ending sessions (`auth.ts`
  `endSession`, `revokeSessions`, the sweep) deletes their browsers' rows. The
  Worker only stores: nothing is sent from it, so every request stays far
  inside the free plan's 10 ms of CPU.
- **The key pair**: `api.yml` runs `api/scripts/vapid.mjs` after each deploy.
  The first time, it makes a P-256 key pair and stores both halves in the
  database's `settings` table (`vapid_public`, `vapid_private`) in one INSERT
  with the keys as bound parameters; after that it keeps them ("kept"). The
  private key is never printed, and never served: only the sender reads it.
- **Status notifications**: `live-ingest.yml`'s `notify` job, after the publish
  job, on every run whose check finished, also one that could not read the
  admin's statuses. Its first step asks whether any
  browser gets notifications over the Cloudflare API; with none, no Cloudflare
  secrets, or the tables not there yet, it says one line and stops before any
  setup (a database that refuses to answer is a `::warning::`). Otherwise
  `snowlight notify status` reads the public
  `v1/live/closings.json` and `opens.json` through GitHub's API, refuses a file
  older than 20 minutes or for another directory (nothing is sent), maps each
  row to its school with the deployed directory, and sends what is new or
  changed, and what an open statement lifted. A pass keeps what it saw on the map
  (school, day and status: nothing about an account), and the schools with a
  push left over, in one row of the database's `settings` table
  (`notify_status_pass`), last of all: the next pass reads only the accounts that
  saved a school with something new or left over, none when there is nothing. Before
  its first push a pass adds the schools it will send for to that row, so when it stops
  halfway the next one looks at them again, even if the map is back to what it
  showed before. Every account is checked again within the
  hour (at every pass while there are few, see Free plan use), which finds
  whoever saved a school that already shows a status, turned notifications on or
  changed a setting since. The job is `continue-on-error`
  and the command always exits 0 (a problem is one `::warning::` line with an
  error type or HTTP status), so a notification problem never turns the
  closings run red.
- **Chance and evening notifications**: `predict.yml`'s loop
  (`snowlight predict run`), after every pass whose file is the one the site
  shows (published, or unchanged from it), on the live root only. Passes run at
  :07 and :37 at least, so an 8 PM evening check goes out at 8:07 PM. The
  loop keeps the accounts in its memory (never in a file or a cache: they hold
  push keys) for up to 25 minutes, less than the time between two passes, works out who is due from them, and reads those
  accounts again before it sends, so a browser that logged out gets nothing. A
  notification problem only warns; it never darkens a pass. Only the step that
  runs the loop gets the Cloudflare secrets, not the job's other steps.
- **Sending** (`pipeline/snowlight/notify/`): reads the accounts with a
  browser whose sign-in lasts (not disabled), their saved schools and
  settings, and the log, over
  the Cloudflare API with the existing `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` secrets (no new secret); encrypts each message for
  each browser (RFC 8291, with `http_ece`), signs it with VAPID (RFC 8292), and
  posts it to the browser's push service, up to 16 at once. News about today goes
  before tomorrow's, and the accounts are in another order at each run, so nobody
  is always last. A push is logged once a browser took
  it, so one that failed everywhere is sent again next time; the log is written
  as the run goes (every 16 rows), only for accounts that still exist, so an
  account deleted mid-run never fails the others' rows, and a database error
  stops the run having lost at most 16 rows. One row is written before the first
  push: a database that takes no writes sends nothing, so nobody gets the same
  push at every run. Nothing in one account's saved names or addresses stops the
  others' pushes: a push that breaks counts as failed, the line names the error's
  type, and the run goes on. A push service has 5 seconds to take the connection and
  15 to answer; one that lets 3
  browsers in a row wait for nothing is closed, so it holds back only its own
  browsers. What they missed, and what a browser that failed missed, is tried again
  in the same run: at the end, and every 30 seconds while a service is closed. One
  browser asks a closed service first, up to 3 times at the end, and the rest follow
  once it answers. If a service stays down past that, or the run's time is up, an
  account whose only browsers are there is due again at the next run, but one that
  another browser already told is not: its phone misses that notification and gets
  the next new one. (A push that got no answer may still have been taken; the next
  try then rings a second time.) A browser whose push service answers 404 or 410,
  or whose address no request can be made for, is deleted; one that refuses
  (another 4xx, as after a VAPID key that no longer matches) 10 times in a row over
  more than a day is deleted too. A run stops sending after 4 minutes and leaves
  the rest for the next one. Errors name an HTTP status or an error's type at most,
  never a key, an address or a name.
- **The page** (`web/src/account/notify.ts`, `web/src/ui/account/NotifySettings.svelte`,
  `NotifyOffer.svelte`): loads with the account controls, never in the first
  script. **The worker** (`web/src/pwa/push.ts`): bundled by
  `web/tools/push-worker.ts` into `sw-push.js`, which the generated service
  worker imports and precaches (so a new version updates the worker).

## What the owner does

Nothing new: the two Cloudflare secrets the accounts already use are all it
needs. After this lands, `api.yml` applies `0004_notify.sql` and makes the key
pair; from then on the **Notifications** section shows in Settings. To check:

1. **Actions** > **API**: the run's last step says `made` the first time
   (`kept` after).
2. `https://snowlight-api.<subdomain>.workers.dev/v1/push/key` answers with a key.
3. **Actions** > **live-ingest**: each run's `notify` job says
   `notify: no browser gets notifications: nothing to send` until someone turns
   them on, then `notify status: ... sent ...` lines with counts only.

To stop all notifications at once, remove the `vapid_private` row (Cloudflare
dashboard > D1 > snowlight-accounts > Console:
`DELETE FROM settings WHERE name = 'vapid_private'`): the sender then says
`no VAPID key pair yet` and sends nothing, and the next `api.yml` run makes no
new pair while `vapid_public` is there. Put the row back, or delete both and
run **API** again (every browser then has to turn notifications on again).

## Free plan use

Each live-ingest run with no browser costs two Cloudflare API calls (find the
database, ask for one browser). Each predictions pass costs the same, plus a few reads when
someone gets notifications. Sent pushes cost the push services nothing. The
D1 free plan allows 5 million rows read and 100,000 written a day, for the sender
and the accounts together (docs/accounts.md). A log row, one for each notification
sent, counts as 3 rows written.

What the sender read on one UTC day of a made-up national storm (Jan 5, 2027, a
status run every 5 minutes, chances every half hour), counted by a local D1:

| Accounts | Browsers | Rows read | Rows written |
|---|---|---|---|
| 1,000 | 1,391 | 1.2 million | 11,000 |
| 5,000 | 7,162 | 3.9 million | 49,000 |

A status run with something new reads one row for each account (its saved
schools), the log of the schools with something new, and the rows of the accounts
that hear of it; one with nothing new reads about 10 rows. The checks of every
account come round as often as `FULL_ROWS_A_DAY` (`notify/cli.py`) allows, and at
least once an hour (the chance loop: every pass, which adds the 0.6 million by
our own sums to the 3.3 million counted at 5,000 accounts). Each line in the Actions log ends with the rows its
run read.
So the free plan holds about 5,000 accounts with notifications on such a day, with
a million rows left for sign-ins and saved schools (and fewer with [iPhones](#iphones) on); past that, the sender needs a
table of who saved which school, so that it need not walk every account.

## iPhones

The app gets the same news as **alerts**, without an account, and a **storm
card** on the Lock Screen on a snowy morning (a Live Activity). Both go through
Apple's push service (APNs), from `live-ingest.yml`'s `phones` job. Both are off
until the owner switches them on.

### What a phone gets

- **Alerts**: the same kinds by the same rules as above (`rules.py`, each phone
  an account named `phone:<id>`): closings, tomorrow's chance, the evening check,
  at most 4 statuses a school and day, quiet hours for chances. The words are
  short (`words.py`): "2-hour delay today. Buses run snow routes. No breakfast.",
  "Closed tomorrow, Wednesday.", "65% chance of no school tomorrow, Wednesday. It
  went up.", with at most three plain details in the site's own sentences. A
  status about today, or "Open today", is time-sensitive from 5 AM school time;
  everything else is a usual alert. There is no number on the app's icon.
- **The storm card** (`card.py`), for the home school only (the first one),
  every time in the school's own clock:

| When | What |
|---|---|
| First pass after 9 PM | keeps tomorrow's chance (the card's `evening`) |
| First pass after midnight | keeps it again (`midnight`) |
| From 4:30 AM | makes a channel for each district with a phone that wants the card, where the chance is 30% or more |
| 5:00 to 7:00 AM | starts a card, once a day, never for a school that has made its call |
| While it runs | an update when the chance, the number of districts next door that posted, or a call changes, and at least every 30 minutes |
| A call | closed, remote, open or early dismissal: off 30 minutes later. A delay: off at the new start, at most 4 hours later |
| 7:30 AM | nothing posted: the card says so, and goes at 7:45 |
| 11:45 AM | whatever still runs ends |
| Noon | the channels are deleted |

A district's cards share one channel, so they end together, when the last of the
schools with a card is done. A school with no district has a channel of its
own. A call that only leaves the map stays on the card, as with notifications:
only "open" takes it back. A delay that names no start is counted from 8 AM, one
that names no length as two hours. The end of a card never rings.
A card names up to 12 schools that say something else than most of their district; with
more, those past the twelfth show the district's word, and the log counts them (`NotShown`).
A phone that is off gets its card only if it comes back within half an hour.

### The job

`phones` runs after `publish` in a live-ingest run, beside `notify`; no job
waits for it. The `watch` job, which runs in every run anyway and which nothing
else waits for, reads `pipeline/config/phones.yaml` at its end and says `phones=on`
or `phones=off`. While both switches are off, or the file can't be read, `phones` is
skipped and GitHub is asked for no machine; a skipped job leaves the run green.
It has 4 minutes and is `continue-on-error`. Its first step stops
with one line, before any setup, when a secret of Apple's or Cloudflare's is
missing, the tables are not there, or there is no phone and no channel left to
delete. Then `python -m snowlight.notify.phones` makes one
pass and always exits 0. It is not one of the `snowlight` commands, so nothing in
it can stop the site's own notifications.

1. It takes the turn: an end time in the `seen` row, 220 seconds ahead. A second
   run that finds it does nothing. A run that died is waited for no longer than
   that. A database that takes no writes stops the pass here, so nobody gets the
   same alert at every run.
2. It reads `live/closings.json`, `live/opens.json` and `predictions/latest.json`
   through GitHub's API. An old file, or one for another directory, is not used
   (live files: 20 minutes; the forecast: 90).
3. It reads only the phones that saved a school with something new. It reads
   every phone once for each new forecast file, at 9 PM, midnight, 4:30 and 5 AM
   of a time zone while the card is on, and at least once an hour.
4. It sends statuses, then cards, then chances, 200 at a time, and starts no batch
   after 110, 130 and 145 seconds. What is left goes out at the next pass, in
   another order.
5. After each batch it writes what Apple took (`phones.sent`). A run that dies
   sends at most one batch a second time. The same alert then takes the place of the
   first one, but it may ring twice, and a phone may show two cards.

The job talks to Apple over one connection of its own (`wire.py`). When Apple closes
it, Apple names the last push it still answers: those answers are waited for, and
only the rest goes out again. When a connection breaks with no word, its alerts go out
once more (they may ring twice), and its card starts do not: no card is better than two.

**What Apple answers** (`apns.py`):

| Answer | What we do |
|---|---|
| 200 | sent, and written down |
| 410, `BadDeviceToken`, `DeviceTokenNotForTopic` | the phone is gone: its row is deleted (a dead card token is only set to nothing). Not if the app was there on a later day than the one Apple names |
| more than half of 20 or more phones gone | maybe our mistake: nobody is deleted, one warning, the others still get theirs |
| 19 of 20 or more of 200 phones gone | surely our mistake: nothing more is sent in this pass |
| 429, 5xx, no answer, or an answer Apple's pages do not name | at the next pass; after 40 in a row, or 3 dead connections, that host gets nothing more in this pass |
| 403 | our key is wrong: that host gets nothing more in this pass, one warning, nobody is deleted |
| another 4xx | counted (`failures`), the phone stays. The same one 20 times in a row: that kind of push stops for this pass, one warning |

After a wrong key, or 19 of 20 phones gone, no phone is read for half an hour, and after
a second pass in a row with Apple down, for a quarter of an hour: each try reads the
phones that wait again. Cards that are up are still tried, and the first push Apple
takes ends the wait. (To try at once with a new key, delete the `seen` row.)

A line in the Actions log holds counts and Apple's own words for a problem, never
a phone's token, a name or a key.

**The card's channels**: Apple gives each app 10,000; we make at most 5,000. They
are in the `card` row before a card starts, so a run that dies leaves none
running. Once a day, from 20:00 UTC, the job compares Apple's own list with that
row and deletes the rest. So nothing else may make channels for this app.

### What the app can count on

- **`started` is written after Apple took the start**, in `phones.sent`
  (`"<school>|card|<day>": "started"`), and never before. A run that dies in between
  can start up to 200 cards a second time at the next pass. So the app must look for
  two cards of one school and day and end the older one itself. Written first, the same
  fault would leave those phones with no card at all.
- A start that got no answer counts as started and is never sent again.
- A morning is a storm morning from a 30% chance on (`STORM` in `card.py`), in the
  first pass from 5 AM school time that sees it.
- The Worker never touches `sent`, so a phone that signs up again with the same
  token is not told a thing twice.

### Tables

`phones`, `phone_schools` and `phone_state` (migration `0007_phones.sql`). The
Worker writes a phone's row; the sender deletes gone ones and writes `sent`,
`failures`, `failing_since` and `start_token` (to nothing). `sent` holds
`"<school>|<kind>|<day>": "<value>"` for five days. `phone_state` is the sender's
memory: `card` (each unit's channel, what it last showed, the evening's and the
midnight's chance) and `seen` (what the last pass saw on the map, the turn, and
each card's calls). Neither names a phone. Either can be deleted at any time: the
next pass reads every phone and starts it anew.

### What the owner does

0. Before anything: the privacy page (`web/src/copy-legal.ts`) must say what a phone's
   row holds: Apple's address for the phone, its 1 to 5 schools, its choices, the log of
   what it was told, and that it goes when alerts are turned off or after 90 days unseen.
   It speaks of browsers and accounts today. Then `PHONES = "on"` in `api/wrangler.toml`
   (docs/accounts.md, Phones and friends).
1. In the Apple developer account: tick **Push Notifications** and, for the card,
   **Broadcast** for the app's id, and make a key for Apple Push Notifications
   service that works in production.
2. In the repository's Actions secrets: `APNS_KEY_ID` (the key's id), `APNS_TEAM_ID`
   and `APNS_KEY_P8` (the whole text of the `.p8` file).
3. In `pipeline/config/phones.yaml`: `alerts: "on"`, later `card: "on"`. Anything
   but `"on"` is off.
4. **Actions** > **live-ingest** > `phones`: the last line says how many alerts were
   due and sent.

**To stop it**: set a switch back to `"off"`. With only the card off, the next pass
ends every card and the one after deletes the channels. With both off nothing runs
at all: cards that are up go stale after 90 minutes and Apple takes them down after
8 hours, so in the middle of a morning switch the card off first. Deleting the
`APNS_KEY_P8` secret stops everything too.

### Free plan use

Apple's service costs nothing. While both switches are off, or a key is missing, a
run makes one call to GitHub's API. A pass with nothing new reads two rows and
writes two. The free plan's 100,000 rows written and 5 million read a day are for the
whole site, and when they are used up nobody gets anything until midnight UTC, on the
site or on a phone. So the API takes **5,000 phones** at first (`MAX_PHONES` in
`api/src/phones.ts`); one more is told "full".

A big storm day with 5,000 phones and 3,000 friends, everything on:

| Part | Rows written | Rows read | From |
|---|---|---|---|
| This sender: a first chance, a rise, the evening check, a delay, a closing and the card for everyone | 28,000 | 330,000 | counted (`tests/notify/test_phones_storm.py`), and 300 passes of the sender's own memory |
| Phones that sign up or change | 10,000 | 40,000 | our sum: 500 new ones and 500 changes, at `api/test/app-rows.test.ts`'s rows |
| Friends in Call it | 14,000 | 500,000 | our sum: 9 of 10 play, 11 looks at the group and 3 changes each |
| The live reader | up to 30,000 | few | its own limit (docs/live.md) |
| The site's own notifications, 1,000 accounts | 11,000 | 1.2 million | counted, above |
| **Together** | **93,000** | **2.1 million** | |

So it fits with about 1,500 accounts that get notifications, not with the 5,000 (49,000
written) that would fit alone. With Call it's friends off there is room for about 3,000.
A day on which 2,000 new phones sign up (12 rows each) writes 18,000 more, and does not fit
beside such a storm.

**To raise it**: look at the database's own page at Cloudflare for the rows written on a
real storm day. Each 1,000 phones more cost about 5,500 rows written and 65,000 read on such a
day, whether or not they are on the same schools. If that fits, change `MAX_PHONES` and the
numbers in `api/test/phones.test.ts`, `api/test/golden.test.ts`, here and in
docs/accounts.md, and push. The sender itself is tested with 10,000.

### Apple's own pages

- Sending: [requests to APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns),
  [the body](https://developer.apple.com/documentation/usernotifications/generating-a-remote-notification),
  [the answers](https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns).
- Signing in: [with a key](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns).
- The card: [starting and updating it by push](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications),
  [setting up broadcasts](https://developer.apple.com/documentation/usernotifications/setting-up-broadcast-push-notifications),
  [sending them](https://developer.apple.com/documentation/usernotifications/sending-broadcast-push-notification-requests-to-apns),
  [channels](https://developer.apple.com/documentation/usernotifications/sending-channel-management-requests-to-apns).

Two things there matter to the app: a card started with a channel needs iOS 18 or
later, and Apple's pages name no sure way to start a card without a sound, only that
the start must have an alert. It has to be heard on a real phone.
