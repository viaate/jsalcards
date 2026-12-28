# Notifications

Signed-in people can get a notification on their phone or computer about the
schools they saved (up to 5): when a school closes, starts late, goes remote or
lets out early, when that changes or the school says it is open, when tomorrow's chance of no
school gets high, and, if they want it, an evening check. It is free: web push
through each browser's own push service, sent from GitHub Actions in this
public repository, with the accounts database on Cloudflare's free plan. There
is no email.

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
told, also once its row is off the map, until **Open today** lifts it. While
the closings file cannot say which schools have a status (it does not read, is
missing, is over 20 minutes old, is for another directory or was blanked), nobody
gets a chance or evening notification: any school may have closed. The next pass
asks again and sends what is still due then.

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
  accounts again before it sends, so a browser that logged out gets nothing. It reads the
  public `v1/live/closings.json` first, through GitHub's API in the commit the branch is at,
  and then, when no list has a school closed in it, `season.json` in that same commit, so an
  upload that lands between the two never pairs a file with the other publish's: a blank
  (`live blank`, or one after a deploy, docs/live.md), or a run whose state could not be
  pulled and that publishes the admin's statuses alone, leaves a closings file like a quiet
  day's, and a `content_sha256` of null in the season file tells the two apart, until the
  reader's next upload with the lists fills it again. A reader that lost all its state in that
  time fills it once a day is over everywhere (docs/live.md, "The file"), so while no school
  closes the chances can wait up to a day; the first school a list closes ends that. When they
  cannot say which schools have a status, the pass reads no account, sends nothing and logs
  nothing as sent; the log says why once
  (`::warning::notify chance: nothing is sent while the closings are not known: the closings
  file did not read (ReadTimeout)`, or `(HTTP 500, server)`, the status with GitHub's reason;
  with no list in them `the live files were blanked, or are from a run that reads no list`),
  again only when the cause changes, and
  `; the closings are known again` once they are. The reader writes the closings file every 5
  minutes: at none of the 1,397 times the chance file went up from Dec 6 to 27, 2026 was it
  over 20 minutes old, and at 2 of them the live files were blanked (18 blanks in those days,
  each filled again within 10 minutes). A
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
a million rows left for sign-ins and saved schools; past that, the sender needs a
table of who saved which school, so that it need not walk every account.
