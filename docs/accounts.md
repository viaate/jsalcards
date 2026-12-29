# Accounts and the admin view

Snowlight has accounts: anyone 13 or older can sign up with a username, log in
with that username or their email, see their name at the top right, keep up to
5 saved schools, and change or delete their account in Settings. Each account
gets a join number in sign-up order, #0001 to #9999, shown in a small box after
its username. You (the owner) log in as the admin, **Olivia**, and get
an admin view with everything about the site in one place, including a way to
set a school's or a district's status by hand.

It costs nothing. It runs on Cloudflare's free Workers plan and the free D1
database on your existing Cloudflare account, and on GitHub Actions in this
public repository. No card, no paid feature, no domain or DNS change. If a free
daily limit were ever reached (100,000 requests a day for the Worker; 5 million
rows read and 100,000 rows written a day, and 5 GB stored, for the database),
the accounts would stop answering until the next day. Nothing is ever charged.

Until you add the three secrets below, nothing about accounts shows on the
site, and the deploy workflow prints one notice and stops without an error.

## What you do once: three secrets

All three go in the same place on GitHub: open the repository, then
**Settings** (top bar) > **Secrets and variables** (left side) > **Actions** >
**New repository secret**. Type the name exactly as written, paste the value,
and press **Add secret**.

### 1. CLOUDFLARE_ACCOUNT_ID

What it is: which Cloudflare account the accounts live in. It is not a password.

1. Go to <https://dash.cloudflare.com> and log in.
2. In the left sidebar, open **Workers & Pages** (under Compute).
3. On the right side of that page, find **Account ID** and press its copy button.
4. On GitHub, add a secret named `CLOUDFLARE_ACCOUNT_ID` with that value.

The first time you open Workers & Pages, Cloudflare can ask you to pick a
**workers.dev subdomain** (a free name such as `olivia-snow`). Pick any name and
confirm. The accounts API will live at
`https://snowlight-api.<that name>.workers.dev`.

### 2. CLOUDFLARE_API_TOKEN

What it is: a key that lets the deploy workflow put the accounts Worker and its
database on your account, and nothing else.

1. At <https://dash.cloudflare.com>, press your profile icon (top right) >
   **My Profile** > **API Tokens** (left side) > **Create Token**.
2. Next to **Edit Cloudflare Workers**, press **Use template**.
3. Under **Permissions**, press **+ Add more** and set the new row to
   **Account** / **D1** / **Edit**.
4. Delete the rows that start with **Zone** (press the X at the end of each),
   so the token cannot touch any website.
5. Under **Account Resources**, choose **Include** and your account.
6. If a **Zone Resources** section is still shown, leave it with no zones.
7. Press **Continue to summary**, then **Create Token**, and copy the token.
   Cloudflare shows it only once.
8. On GitHub, add a secret named `CLOUDFLARE_API_TOKEN` with that value.

### 3. ADMIN_PASSWORD

What it is: the password you log in with as Olivia.

1. On GitHub, add a secret named `ADMIN_PASSWORD` with your admin password.

Nobody else ever sees it, and it never leaves GitHub's runner: the deploy
workflow turns it into a scrambled key (600,000 rounds of PBKDF2, the same way
your browser does when you log in) and gives Cloudflare only that key. If this
secret is missing, nobody can log in as the admin.

## Turning it on

After the three secrets are in:

1. On GitHub, open **Actions** > **API** (left side) > **Run workflow** >
   **Run workflow**. In about two minutes it makes the database, deploys the
   Worker and sets the admin key. Its last step checks that the API answers.
2. Then open **Actions** > **Preview** > **Run workflow** > **Run workflow**, so
   the site is rebuilt knowing where the API is. (Any later push does this too.)

When the Preview run finishes, the site shows **Sign up or log in** at the top
right. If the API is ever down, the site simply hides the account controls.

## Logging in as the admin

1. Press **Sign up or log in** at the top right.
2. In the **Username or email** box type `Olivia` (any capitals), and your admin password.
3. Press **Log in**. Your name shows at the top right.
4. Press your name > **Admin**. Or open the site with `?admin` at the end of
   the address, for example `https://snowlightmap.com/?admin`.

The admin view has six parts:

- **Overview**: how many accounts there are and how many are new, the latest
  chances file (when it was made, how old it is, how many districts are at 50%
  or more today and tomorrow, each day named by its date, and the 20 highest
  chances on the file's first day, each with its chance on the second beside it:
  from 3:30 PM on a school's own clock the map shows it the second day), how old
  the closings file is, how many manual statuses are on, the latest run of each
  workflow, and any open issues. Workflow runs and issues are read from GitHub's public API; if
  GitHub limits reads from your network, the page says so.
- **Statuses**: find a school or district (by name, or by typing its NCES id),
  see what the map shows for it now, and set **Closed**, **Delayed** (minutes),
  **Early dismissal** (time) or **Open**, for the whole district or that one
  school, and pick its days in that school's own time zone: **Today**,
  **Tomorrow** or **Today and tomorrow**, each with its dates (Today until 3 PM
  there, then Tomorrow). The dates you see are the dates saved: if the school's
  midnight passes while the form is open, the choices move on, and a day that
  is over asks you to pick again. If the school's time zone cannot be read (the
  chances file is missing or for another directory), the form says so and sets
  nothing. Saving again replaces the status, days and all, so a day you leave
  out comes off the map. Each status lists its days, each showing **Waiting to
  publish** until the closings file carries exactly that status at every school
  it covers, then **On the map**; a district status whose every school has a
  school status of its own that day shows **Each school has its own status**.
  **Clear** removes one. A note you add is seen only by admins. On the
  map, a status you set says "Checked by Snowlight" in the school's panel.
- **Lists**: where each lit closing came from, for each local day the live reader's
  last publish covers and the day before (today and yesterday): the school's or
  district's name from the public directory, with its state and district, its NCES id
  and whether the list named it or its district, the status and reason, the list
  that won (its id, its type and a link from the station registry: its page, else
  the list file the reader GETs; the admin's own statuses and a list with neither
  show the id and type alone), when the row was posted and when it
  was last read, whether the row is still on that list, the list whose time
  shows as "Posted", and every list that said the same. Each day shows the time
  of the publish it is from. A shadow publish (`LIVE_PUBLISH` shadow, the
  default) says so: those statuses are not on the public map. When the map was
  published again without these sources being rewritten (a blank publish after
  a hold, `live blank` or the breaker, an upload that failed partway, or a day
  too big to ship), the day says when, and that the list is from the earlier
  publish. A day the reader is writing as
  you look says so (its parts are checked against their sha256, so a
  half-written day never shows); a day that cannot be read at all says that. Ids, links and times only: never a list's words. Only the admin can
  read it (`GET /v1/admin/sources`: 401 without a sign-in, 403 for anyone
  else), and no public file carries it (docs/live.md, Admin sources).
- **Users**: find people by name, username or email; see their username and
  join number, when they joined and last logged in and how many schools they
  saved; rename them (see below); reset a password (the page makes a
  temporary password and shows it to you once, for you to pass on); disable,
  enable or delete an account.
- **Moderation**: the words no username may contain. Add your own (anywhere in
  a name, only as a whole word, or always allowed) and they apply at once.
  Adding a blocked word checks every existing username and lists each one it
  catches, with a button to rename it. **Check every username** does the same
  for all the lists together. Accounts you renamed are left out until they
  pick their new name.
- **Audit**: every admin action, newest first.

Not in the admin view, and with no log in: `https://snowlightmap.com/post` writes the words, the
picture and the link for a town, to send by hand (`web/src/post/`, built by
`web/vite.post.config.ts`). Nothing links to it and it is `noindex`; it shows only public numbers.
It calls towns what the automatic posts do (`docs/social.md`), New York City's numbered districts as
one and a district with only a number "Joliet District 86", as they do; other districts keep more of
their own name here ("Cleveland Municipal", there "Cleveland"). A closings post names a district
only when nearly every school of it has the status the post counts, and none has another. A town
whose name is also a country, a word or a better known place gets its state's letters in its
hashtag: every name on the automatic posts' list (`TWIN_CITIES` in `storm.py`) must be on the page's
too, which a test checks.

Its search knows more than the map's, which stays as it is. These come above the map's own results,
since Enter takes the first row (`web/src/post/meant.ts`, lists in `short-names.ts`):

- **A district's letters** ("CPS", "JCPS"), about 65 of them, each checked in the directory's source
  or on the district's own site. Where several big districts share them, all are shown with their
  towns, the biggest first; a town or state typed after them ("fcps va") picks. To add one, add a
  line with its NCES ids.
- **A district by the name people use**, where the directory writes another ("Denver Public Schools",
  "West Ada School District", "D.C. schools"): the five the automatic posts name that way
  (`DISTRICT_NAMES` in `web/src/copy-post.ts`). With any word for schools it comes first; "Denver"
  alone is the town. Its row says the name in use, never "Joint School District No. 2".
- **A district's number**: "District 211", "D211", Kansas's "USD 259", Minnesota's "ISD 196". The
  biggest five of that number, or none where more than 20 districts have it. Kansas, Minnesota and
  Idaho do not write the number in the name, so `district-numbers.json` has theirs, from the state
  ids in the NCES district file the directory is built from. Kansas's part must equal the closing
  lists' own table (`pipeline/snowlight/match/numbers.py`), which a test checks.
- **A town's short name** ("nyc", "dc", "philly", "slc", "okc", "kc", "indy"), and New York City's
  five boroughs. "Brooklyn oh" and "Manhattan ks" are still the towns in those states.
- **A ZIP code**, shown as its town: the town in the address of a school with that code, or of the
  nearest school where none has it.

What you change in the words is kept for each choice (closings or chance, reply or post) until you
pick another place. Pick the same place again and it is still there, unless the numbers have changed
since. Where fewer than three schools around a town are closed, delayed or remote, one line on the
page says so, and why there is no closings post. When you pick a school, it says that school's own
status too. That line is never in the words.

Under the words it shows the X account of each district they name (at most four) and of the one you
picked, where we are sure of it: one tap copies `@name`, and **See the account** opens it, so you
can see it is still in use. Nothing is added to the words by itself, and most districts have none to
show. Where the accounts come from, and why the automatic posts never name one: `docs/social.md`,
"Accounts of districts".

## Usernames and join numbers

- A username is 3 to 20 letters, numbers or underscores, not all numbers, with
  no underscore at either end or two in a row. Capitals do not count: `Snow_Fox`
  and `snow_fox` are the same name, and it is stored in small letters.
- Names that look like staff are reserved in any spelling: admin,
  administrator, mod, moderator, staff, support, help, official, team,
  snowlight, snowlightmap, system, root, null, undefined, everyone, here, your
  own name (Olivia), and `player_` followed by a number. The staff words are
  also refused with a common word typed on to them (`themod`, `modteam`,
  `staffbot`).
- The blocklist is built in (`api/src/usernames/blocklist.ts`) and checked by
  the accounts service on every sign up and rename; the sign up form checks it
  as you type too. It sees through numbers for letters (`5h1t`), repeated
  letters, underscores between letters, words spelled backwards and a word
  typed on to a common one (my, the, big, lord, boy, gang and about 70 more),
  and leaves innocent words alone (Scunthorpe, cocktail, grape, class, Sussex).
- **Renaming someone**: in **Users** or **Moderation**, press **Rename**. Type a
  new name, or leave it empty to give them `player_` and their join number (for
  example `player_0042`). The next time they open the site they must pick a new
  username before anything else, and the blocklist applies. The name you took
  away is held for good: nobody, them included, can pick the same letters
  again in any case, with underscores or digits added, dropped or moved, or
  with digits for letters (`Mean_Name`, `meanname7`, `7_mean_name_2010`,
  `m3anname`); the hold keeps only a scrambled form of those letters, not the
  name. **Also block this word for everyone** (on unless you turn it off) goes
  further: it adds the old name's letters to your blocked words (anywhere in
  a name when they are 4 letters or more, as a whole word when 3, not at all
  when fewer), so the name with any other word, letters or spelling trick
  around it (`the_meanname`, `meannamelord`) is refused too, and you can
  remove it in **Moderation**. The page says when it could not add the word
  (too short, or 50 words of that kind already). **Rename** in **Moderation**
  does not add a word, since a blocked word already caught that name. The
  admin log keeps the old and new names.
- **Join numbers**: you are always #0001. Accounts that existed before
  usernames got numbers in the order they signed up. Each new account gets the
  next one, up to #9999; accounts after that get no number and no box, and
  never get one later. The service keeps one counter that only goes up, taken
  in one step with the new account, so a number is never given out twice,
  even after its account is deleted, and never changes. You can see them but
  not edit them.
- **Sign-up limits**: 5 sign-ups an hour from one address, and 20 a day from
  one network (all the addresses that share the first three parts of an IPv4
  address, or the first four groups of an IPv6 one), so one person cannot use
  up the join numbers. The **Overview** lists any network with 5 or more
  sign-ups in a day this week. The service keeps those per-network counts (the
  network, never a full address) for 14 days.
- Accounts made before usernames are asked to pick one the next time they log
  in (by email), before anything else.

## Changing the admin password

1. On GitHub: **Settings** > **Secrets and variables** > **Actions** >
   **ADMIN_PASSWORD** > **Update secret**, and save the new password.
2. **Actions** > **API** > **Run workflow** > **Run workflow**.

When that run finishes, the new password works, the old one does not, and any
admin session made with the old one ends at once.

## What an account keeps

For each person: their name, email, username, join number, saved schools,
when they signed up and last logged in, and salted hashes of the two keys their
browser derived from their password (one for logging in by email, one by
username, each with its own salt; never the password). Sessions are
random tokens of which only a hash is kept; they last 30 days from the last
visit and end at log out, a password change, or when the account is disabled or
deleted.

Deleting an account (in Settings, or by the admin) removes its name, email,
username, saved schools, keys, sessions, login and email change counts, push
subscriptions, notification settings and sent log at once. The admin log
names accounts only by their id, with the username and join number they had
when you acted on them; it never holds their email or name, and entries made
before usernames that named an email now name the account's id, or "deleted
user". The deleted account's join number stays retired, and for 30 days nobody
can take its username or a look-alike of it, so nobody can pass for that person
at once; for that the service keeps only a scrambled form of the name, linked to
nothing, and drops it after the 30 days. Cloudflare's own
restore points of the database (Time Travel) hold earlier states for 7 days on
the free plan, then those are gone too.

Once a day, at 08:23 UTC, the API runs a clean-up on Cloudflare's schedule
(`[triggers]` in api/wrangler.toml, the `scheduled` handler in api/src/index.ts,
which runs `sweep()` in api/src/auth.ts). It deletes every session past its 30
days, the push subscriptions of the browsers those sessions signed in, and every
held username past its 30 days; names held for good and holds still running
stay. So a login or a held name is gone within about a day after its 30 days,
as the privacy page says. The same daily run deletes what is old of phones and
friends (Phones and friends, below). A login runs the first part of the clean-up now and then too. A
run that fails logs one line without any data, and the next day's run catches
up. Scheduled runs are part of Cloudflare's free Workers plan (5 per account;
the status prober uses one, this is the second).

Sign up and log in are rate limited: 10 logins per 15 minutes per address, 10
per account by email and another 10 by username (a right one is not counted),
and 5 sign ups per hour per address. A username is public, so anyone can use
up its 10 tries; logging in by email still works then. Each try is counted
before the password is checked, so tries sent all at once cannot get past the
limit. The live username check and the login salt lookup are limited per
address too (120 of each per 15 minutes, so a school behind one address can log
in together). For logins and these two lookups, all the IPv6 addresses that share
their first four groups count as one address.
Changing the password or email and deleting the account ask for the current
password, with 10 wrong tries per 15 minutes in one sign-in (each has its own
count, so someone else's sign-in cannot lock you out of changing it).
An account can try to change its email 5 times a day, since the answer says
whether the new email already has an account. Accounts are for people 13 and
older; the sign up form asks.

The admin name is public, so anyone can use up its 10 tries. When that happens:

- A network you logged in to the admin from in the last 30 days (your home
  wifi, your phone's connection) still gets in with the right password,
  unless that network has itself used up 10 tries in the same 15 minutes.
- A new network is turned away until 15 minutes after the tries began.
- An admin session that is already open stays open.

## Phones and friends (the iPhone app, no account)

Two parts of the API are for the iPhone app and need no account. Both are built and **switched
off**: `PHONES` and `FRIENDS` in `api/wrangler.toml` say `"off"`, and only `"on"` turns one on (a
push of that file deploys it). While one is off, its routes answer 404 as if they were not there.
Its DELETE routes work all the same, so people can always take their data back.

**Phones** (`api/src/phones.ts`, `0007_phones.sql`): an iPhone that wants alerts sends the address
Apple gave it, its 1 to 5 schools and its choices, the same ones as the site's notifications. It
gets an id and a secret back; the server keeps only the secret's SHA-256. The Worker only stores:
GitHub Actions sends.

- `POST /v1/phones` adds a phone, `PUT /v1/phones/me` changes it (and says "still here" once in 7
  days), `DELETE /v1/phones/me` takes it all away. The last two carry
  `Authorization: Bearer <id>.<secret>`; a key that is wrong in any way gets the one answer
  `no_phone`.
- The same iPhone again takes its old row's place, and keeps what it was already told (`sent`,
  which only the sender writes), so nobody is told a thing twice.
- Limits: 60 new phones an hour from one address, 2,000 a UTC day, 5,000 in all (docs/notify.md,
  Free plan use, says why and how to raise it), and 300 changes a UTC day from one address, 3,000
  in all (a change can write 20 rows, and the whole site has 100,000 a day). A phone not seen for
  90 days is deleted.

**Friends** (`api/src/friends.ts`, `0008_friends.sql`): groups of up to 10 people for the game Call
it, joined with a 12-letter code. A person is a name (A name in a group, below), a color, their
newest pick and four counts. The phone makes its own key and the server keeps only its SHA-256. A
school is never sent.

- A pick is for tomorrow and is taken from 3:30 PM to 9 PM in the group's time zone, by the
  server's clock. Another person's pick leaves the server only after you looked (which holds you to
  your own pick), or from 9 PM. One function has that rule (`groupFor`), and no other answer
  carries a pick.
- The one who made the group is its keeper and can remove people. Someone removed cannot come back
  with the same key (its SHA-256 stays until the group ends), and the invite code ends with the
  removal, so that a new key cannot use it either. The keeper's app then makes a new code with one
  call, `POST /v1/friends/code`; until it does, nobody can join. When the keeper leaves, whoever joined first
  takes over.
- An invite code works for about a week, and a new one ends the one before it.
- The app asks for the group (`GET /v1/friends`) every minute for the first 5 minutes the screen is
  open, then every 5 minutes. No limit of ours stops it, but the free plan's 100,000 requests a day
  are for the whole API: 3,000 people with the screen open for half an hour make 30,000 (asking
  every minute all the time, 90,000).
- Limits for one address: 20 new groups an hour, 60 people joining an hour, 20 wrong codes in 15
  minutes, and about 2,400 changes of picks and counts a UTC day (one in eight is counted, so that
  counting costs little). 20 new codes and 10 changes of their name a day for one person. 3,000
  people in all.
- Someone who leaves is deleted at once, a group with its last person. A person not seen for 60
  days is deleted, and every group on June 30 (a run missed that day is made up on the next).
- **A report** names someone by their ref, six letters and numbers. The admin page has no part for
  this; with the admin's token:
  - `GET /v1/admin/friends/<ref>` gives that person's name and the names of the others in the group,
    each with its ref (no picks);
  - `PUT /v1/admin/friends/<ref>/name`, with no body, puts a free made-up name in place of a bad one.
    The person stays, sees it the next time the app asks, and can't change it again for 24 hours;
  - `DELETE /v1/admin/friends/<ref>` removes that person, and with the body `{"group":true}` their
    whole group.

  The admin log keeps the ref and how many people the group had, never a name.

**What people are told**: the app's privacy policy (`?app-privacy`, `web/src/copy-app-privacy.ts`) says
what both parts keep, for how long and who carries it; the site's (`?privacy`, `web/src/copy-legal.ts`)
says it in short, and Support (`?support`, `web/src/copy-support.ts`) says how to end each. They are
written to be true before a switch goes on and after. `web/src/app/tests/support.test.ts` holds their
numbers to this code and fails when a table gets a new column: say it there first. No switch goes on
before these pages are live.

### A name in a group

People type the name the others see. The app starts the field with a made-up one (two words from
`api/src/friend-names.json`, which it has a copy of), so nobody has to type. The server decides what
may stand there: `shownName` and `shownNameBlocked` in `api/src/usernames/check.ts`, called by
`api/src/friends.ts` when a group is made (`POST /v1/friends`), joined (`POST /v1/friends/join`) and
when a name is changed (`PUT /v1/friends/name` with `{"name":"..."}`, which answers with the group).

The name is made tidy first, and only that form is kept and sent back: accents joined to their
letters, the curly apostrophe of a phone's keyboard made straight, each run of spaces one space, and
no space or mark at the ends. Then it is judged, in this order:

| Answer | When |
|---|---|
| 400 `name_length` | nothing is left, or it is not 2 to 20 characters |
| 400 `name_chars` | anything but letters a to z (with or without an accent), digits, and between them a space or one of `- ' . _`; fewer than 2 letters; more than 4 digits, so that no phone number fits. No emoji and no other alphabet: the word list can't read them. No ß, æ, œ or þ either, which stand for two letters |
| 400 `name_blocked` | a word of the blocklist, a word of the admin's (Moderation) or a reserved one, in any spelling a username is searched for and also split over the parts of the name, and in the ones only a shown name has: a capital I for an l; z for s, v for u, vv for w, qq for gg, 6 for b, cc for ck; a word with its vowel left out or with a mark, a space, an x or a 2 in its place, and an s or z after a whole word (these two for the blocklist's own words only). A word of the list only these names are held to (below). A web or email address (a dot and a common ending, "dot" said for it, `www`, `http`, `com` or a mail service); a way to be written to ("add me", "text me" and their kin, also in one word, "on snap", "snap" with one more word after it, or the name of a chat app) |
| 409 `name_taken` | somebody in the group has it, compared without case, accents, spaces, marks and doubled letters, with digits read as the letters they look like, and i, l and 1 as one letter: Will and WiIl are one name, Mia and Mila two, and of the few that differ in nothing else (Kari, Karl) a group can have one. With `free`: up to 3 made-up names nobody there has |

- A body whose `name` is no text is `bad_group`, `bad_join` or `bad_name`. When someone joins, the
  code and the group are looked at before the word list, so nobody is asked for another name for a
  link that is over.
- A refused name is not stored, logged or sent back, and the answer never says which word it was.
- 30 names blocked or taken in 15 minutes from one address, over all three calls, and it has to wait
  (`slow_down`), so nobody can feel out the list.
- Real names are refused when the list has a word in them (Dickerson, Yamashita, Montenegro), as for
  usernames, and so are a few initials and codes that read as a word without its vowel. A word added
  to the allowed words in Moderation lets one through from the next request on. `api/test/shown-names.json` has the common names that pass and the ones known not to.
- Two kinds of words are refused here and not in a username (`SHOWN_BLOCKLIST` in `blocklist.ts`), since
  people may have one as a username already. Titles of somebody in charge: teacher, coach, principal,
  superintendent, counselor, nurse, police, officer, sheriff, school board, district office and a few more,
  as a word of their own ("Coach Mike", "C0ach Mike", "CoachMike"; not "coachmike"). Dean alone is a first
  name and passes, "The Dean" and "Dean of Students" do not. And the slurs and strongest swear words with two
  neighboring letters swapped or one left out, where that is no name: Niger, Nigeria and the names of
  their people pass.
- The admin's login name and `player_<number>` are not kept free here: those two rules are about
  accounts.
- A word added in Moderation later does not touch the names already in groups: each stands until its
  person changes it, the admin does, or it is deleted with the group.
- The check takes less than 0.2 ms, and 1 to 4 ms for the first one of a fresh Worker with all 200 of
  the admin's words (`usernames.test.ts` holds it under 5 ms of the free plan's 10). Every name that is
  judged reads the admin's words, 200 rows at most.

### The invite page

An invite is `https://snowlightmap.com/join/#<code>.<school id>`. On an iPhone with the app, its button
opens `snowlight://join/<code>.<school id>`. The page (`web/join.html`, words in `web/src/copy-join.ts`)
has a build of its own, `npm run build:join` (`web/vite.join.config.ts`), into the same `dist/` after the
map's, in a step of its own in `preview.yml`. It loads one font and one icon. What stands after `#` is
read in the browser, never shown and never sent: its own policy lets it ask no server, and
`web/e2e/join.spec.ts` watches every request. A link that is not whole asks for a new one, and any other
device than an iPhone or iPad is told to open it there. The way to the App Store shows once the
repository variable `APP_STORE_URL` is set (docs/getsnowlight.md).

The totals are one row each in `counters`, moved with every row added or taken away and counted
again by the daily run, so no request reads a whole table. What each route reads and writes is held
by `api/test/app-rows.test.ts` with both parts full. `api/test/friends-golden.json` and
`api/test/phones-golden.json` have one example of every answer, written from the real routes; the
app's tests read copies. After a change that is meant, write them again with
`GOLDEN=write node --test test/golden.test.ts`.

## How it fits together (for whoever works on it next)

- `api/` is the Worker (`snowlight-api`) and its D1 migrations (`0003_usernames.sql`
  adds usernames, join numbers and the admin's moderation words; every
  migration only adds, so it is safe on the live database). Its tests run it
  in Miniflare (`cd api && npm ci && npm test`). The free plan gives a Worker
  10 ms of CPU per request, so the Worker does no slow hashing: the browser
  derives the key (`web/src/account/key.ts`), and `api/scripts/derive-key.mjs`
  does the same for the admin in the deploy runner. Both are checked against
  one test vector. An email key is salted with SHA-256 of "snowlight-v1|" and
  the email, as in v1, so the browser makes it itself. A username key has its
  own random salt, which the browser asks the Worker for (`POST /v1/login/salt`);
  a username nobody has gets a made-up salt that never changes (from a random
  secret the migration keeps in D1), and every email gets its v1 salt whether
  it has an account or not. So nobody can tell from outside which email belongs
  to which username, or whether an email or a username has an account.
- `api/src/usernames/` holds the username rules and the blocklist, shared by
  the Worker and the sign up form. The list starts from the "List of Dirty,
  Naughty, Obscene, and Otherwise Bad Words" (English, CC BY 4.0, attributed in
  the file) with additions and an allowlist. The lists compile when the Worker
  starts, so a check takes tens of microseconds; the admin keeps at most 50
  words of each kind, and a scan reads 20 usernames per request, so every
  request stays well under the 10 ms limit.
- `.github/workflows/api.yml` deploys it. `preview.yml` finds the API root (the
  `SNOWLIGHT_API_ROOT` repository variable overrides it) and builds the site
  with it; without one the site has no account controls.
- `GET /v1/overrides` is the public list of active manual statuses (no notes,
  no names). `live-ingest.yml` reads it and publishes them into
  `live/closings.json`, so the map shows them within about 10 minutes.
- `0005_lit_sources.sql` adds the admin's Lists tab tables, which the live reader
  writes over the Cloudflare API and the Worker passes to the admin unparsed (the
  browser unzips them), so the request stays a couple of D1 reads.
- Notifications (docs/notify.md): `0004_notify.sql` adds push subscriptions,
  notification settings and the sent log, tied to `users.id`; deleting an
  account removes them. Each subscription keeps the session it was turned on
  in, so ending sessions (log out, a password change, an admin reset or
  disable, expiry) stops those browsers' notifications. The Worker only stores
  them; GitHub Actions sends.
