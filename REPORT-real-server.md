# Report: the server part for phones and friends (lane 1)

**State.** Done, both parts switched off. Branch `side/real-server`, commit `c6fff0786ee27c7ca315012ab90ec290635d77f7`, on b04e67a (the live branch had nothing newer when I looked).
**Checks run on that commit:** run 51971607424, first try, every job green (API, web, browser tests, pipeline, storm drill). The API and Preview workflows skipped themselves, as they should on a side branch. One of the three pushes with checks was used.

## Read this first

1. **Rows: neither part is twice your guess, but the day's writes are tight.** On a storm day with everything full: phones about 0.7 million read and 63,000 written (your guess 0.7 million and 52,000), friends about 0.5 million and 12,000 (your guess 0.3 million and 9,000). The 100,000 written a day are for the whole account, and docs/live.md lets the live loop use up to 30,000 of them. A storm on a day with 2,000 new phones comes to 90,000 to 100,000 without the live loop, so it does **not** fit. The cap of 10,000 phones is in your contract, so I left it. I suggest 5,000 (`MAX_PHONES` in api/src/phones.ts) until a real storm has been counted.
2. **Requests limit friends.** 3,000 people with the tab open for 33 minutes, one GET a minute, are all 100,000 requests of the day. The live files' second address shares that number. The server can't help, since a refused request counts too. I suggest the app asks each minute for 5 minutes, then every 5 minutes.
3. **Landing it:** the last commit of the push that lands this must not have `[skip ci]` in its message, or api.yml does not deploy it. The first commit of the branch has it, the last does not.
4. **Nobody has run this on the real D1 or measured CPU on Cloudflare.** All counts are D1's own `meta` in Miniflare.

## Where the contract was silent (other lanes: please check)

Every answer is in `api/test/friends-golden.json` and `api/test/phones-golden.json`.

- **New error words:** 401 `bad_key` (no key or a malformed one, friends), 404 `no_group` (this key is in no group: it left, was removed, or 60 days or June 30 passed), 409 `in_group` (making or joining while in another group), 403 `not_keeper`, 404 `no_member`, 400 `bad_group`, `bad_join`, `bad_pick`, `bad_day`. Also 413 `too_large` and 415 `json_only`, as everywhere in the API.
- **DELETE of something already gone** answers 404 `no_phone` or `no_group`. The app should take that as done.
- **Making a group again** while alone in one replaces it, so a lost answer is no trouble. Joining the same group again gives 200 and the seat already held.
- **The same pick again** gives 200 at any time, also after a look or 9 PM. A different one gives `looked` or `closed_now`.
- `picked` in G counts everyone, you too. "2 friends have picked" must be counted from `others`. `fresh` is the same as `picked` of that person.
- `streak`, `right`, `told` and `flakes` are null until that person's phone first sends them. Each may be left out of a PUT and then stays.
- `day` in GET may be left out: tomorrow from 3:30 PM, else today.
- **Zones** are the 36 names of US zones, exactly as written (`America/New_York`). Another zone is 400 `bad_group`.
- **Removing someone also ends the invite code**, or a new key with the old link would be a way back. The keeper's app should make a new code before inviting again.
- **Anyone in the group** can make a new code (20 a day each); it ends the one before.
- A code works until the end of `until`, 7 days after the day picks are about.
- **POST with a known token** keeps `sent` and `created_on`, so nobody is told a thing twice.
- **Limits I added,** all with the contract's own `slow_down`: 60 people joining an hour from one address; 300 changes of phones a UTC day from one address and 3,000 from everywhere. "2,000 a day" is per UTC day, as D1's limit is.
- `DELETE /v1/admin/friends/<ref>` without a body removes that one person. If two people in different groups have the same ref (very rare) it answers 409 `two_match` and removes nobody.
- The totals are rows `phones` and `friends` in the old table `counters`, written by the Worker, not by a migration.

## For the sender (lane 2)

- `phones.card` has no index. Looking for `card = 1` on every pass of a morning reads about 660,000 rows; read them once per time zone.
- Test one write before the first push. If the day's writes are used up, `sent` is lost and alerts repeat.
- When you delete a row of `phones`, its `phone_schools` go by themselves. The daily run sets the total right.

## For the site's lane

`delete_friend` and `delete_friend_group` need their words in web/src/copy-account.ts before FRIENDS goes on. Until then the admin log says "Other change". Not mine to edit.

## What is proven, and how

`npm run check` and the whole API suite passed on my machine: 261 tests (194 before).

- **Phones:** every route and error; switch off is 404 and DELETE still works; wrong, old, malformed and someone else's key get one answer; a body over 4 KB; 70 phones at once behind one address give 60; the same token ten times at once gives one row; the last places of 10,000 asked for at once; a PUT never touches `sent`; "still here" writes one row a day at most.
- **Friends:** no other side in any answer before a look or 9 PM: four zones on a winter night, and four zones on both clock-change nights and the evenings after, up to one millisecond before 9 PM. Look then change is 409, also sent together. Fifteen at once fill ten seats. The keeper leaves; someone removed can't return with that key. After leaving, 60 days and June 30 no row is left. After a removal only the bar (a hash of the key) stays, until the group ends.
- **Migrations:** all old tables, each with a row in it, are equal after 0007 and 0008. Wrangler applied all eight to a local database.
- **Names:** all 1,600 pairs pass the word filter in both orders, joined and apart.
- **Golden files** are written by a test from the real routes, and the test fails when they are stale.

**Three fresh reviews.**
- *Privacy and abuse* found six real faults by experiment, all repaired, and the repairs have tests except where noted: one address could write 109,000 rows in an hour; a pick could be changed after 9 PM by a request begun before it; a slow request could undo a look; odd spellings of zones could fill the Worker's memory; joining again wrote rows without limit; a group made on the evening of June 29 outlived June 30. For the two about picks, and a third I found beside them, I put the fault back and saw the new test fail. The 109,000 row attack itself was not run again; the limits that stop it are tested.
- *Free plan:* the numbers here, and the UTC day.
- *Live site:* 726 equal requests to the old and the new Worker gave the same answers with both switches off, apart from the new DELETE routes. Sign-up, notifications and the daily run work, also with the old Worker on the new tables and with only one of the two migrations applied. Nothing on the site calls the new routes. The live files' second address is another Worker and is not touched. This review ran on the first commit, before the repairs, which touch only the two new parts.

**Not proven:** anything on the real Cloudflare account; the app against this server; the sender's costs, which are estimates; the web and pipeline suites on my machine (the checks run covers them).

## Rows of each route

10,000 phones with two schools each, 3,000 people in groups of ten. D1's own `meta`, held by `api/test/app-rows.test.ts`.

| Route | Read | Written |
|---|---|---|
| POST /v1/phones, new | 9 | 12 |
| POST /v1/phones, refused because full | 2 | 2 |
| POST /v1/phones, same token again | 15 | 14 |
| PUT /v1/phones/me, "still here", first that day | 2 | 1 |
| PUT /v1/phones/me, "still here" again | 1 | 0 |
| PUT /v1/phones/me, a choice | 5 | 4 |
| PUT /v1/phones/me, another school | 16 | 7 |
| PUT /v1/phones/me, a new token | 6 | 5 |
| PUT /v1/phones/me, wrong key | 1 | 0 |
| DELETE /v1/phones/me | 12 | 4 |
| GET /v1/friends, first that day | 14 | 1 |
| GET /v1/friends | 13 | 0 |
| PUT /v1/friends/me, a pick | 14 | 1 |
| PUT /v1/friends/me, nothing new | 13 | 0 |
| POST /v1/friends/look | 14 | 1 |
| POST /v1/friends/code | 16 | 4 |
| POST /v1/friends | 8 | 10 |
| POST /v1/friends/join | 56 | 7 |
| POST /v1/friends/join, wrong code | 1 | 2 |
| POST /v1/friends/join, full | 13 | 0 |
| DELETE /v1/friends/me | 20 | 2 |
| DELETE /v1/friends/members/ref | 22 | 6 |
| The daily run | 27,498 | 15 |

**The sum of a day (estimates):**

| Day | Part | Read | Written | Requests |
|---|---|---|---|---|
| Normal | Phones, Worker and daily run | 26,000 | 4,000 | 1,800 |
| Normal | Phones, sender | 520,000 | 3,000 | 0 |
| Normal | Friends | 130,000 | 5,000 | 9,000 |
| Storm | Phones, Worker and daily run | 40,000 | 12,000 | 2,800 |
| Storm | Phones, sender | 650,000 | 51,000 | 0 |
| Storm | Friends | 480,000 | 12,000 | 35,000 |

Assumed: two schools a phone; 48 forecast files a day, each reading every phone once; 5 writes of `sent` a phone on a storm day; a seventh of the phones say "still here" each day; on a storm day 9 of 10 friends play, with 10 GETs and 3 changes each. If the sender looks for cards on every pass, add 0.6 million read.

## What the contract itself leaves open

- **Look, leave, join again, change the pick** works with a live code, since nothing may be kept after leaving. So does a second key in the group. A rule could be: who joined after 3:30 PM can't look before 9 PM.
- **Someone removed can come back** with a new key if a person still inside gives them a new code.
- **Whoever knows a phone's Apple token** can take its row over. They read nothing; the real phone gets `no_phone` and makes a new row.
- **The caps are cheap to fill.** Two addresses can use up the 2,000 new phones of a day, about seven can fill all 10,000 places within days, and one can fill the 3,000 friend places in about two days. It would show as "can't be turned on right now".
- Changing one's own counts has no limit; each request writes one row.

## The made-up names

First: Frosty, Snowy, Wintry, Icy, Chilly, Sparkly, Shiny, Starry, Sunny, Breezy, Cozy, Jolly, Merry, Happy, Cheery, Festive, Lucky, Plucky, Peppy, Zippy, Speedy, Swift, Nimble, Brave, Bold, Mighty, Noble, Gentle, Kind, Clever, Wise, Witty, Helpful, Daring, Friendly, Loyal, Trusty, Nifty, Dapper, Steady

Second: Penguin, Puffin, Owl, Robin, Cardinal, Sparrow, Falcon, Eagle, Bluebird, Finch, Kestrel, Moose, Elk, Reindeer, Caribou, Lynx, Marmot, Badger, Hedgehog, Chipmunk, Squirrel, Narwhal, Orca, Dolphin, Turtle, Panda, Koala, Alpaca, Llama, Yeti, Seahorse, Mitten, Snowshoe, Lantern, Comet, Toboggan, Blizzard, Snowdrift, Glacier, Pinecone

Twenty, picked at random: Snowy Blizzard, Wintry Hedgehog, Wintry Glacier, Icy Dolphin, Icy Llama, Chilly Marmot, Chilly Panda, Chilly Snowshoe, Starry Llama, Cozy Pinecone, Merry Elk, Lucky Dolphin, Peppy Llama, Speedy Bluebird, Swift Marmot, Nimble Bluebird, Mighty Pinecone, Gentle Badger, Clever Lantern, Daring Reindeer.

I chose the words one by one against double meanings and left out common winter words that have one (bunny, snowball, snowflake, beaver, husky, fox). I did not read all 1,600 pairs aloud; the filter read them all. Please read the lists yourself. A name is stored as its number, so the order must not change once people have names.

## Questions

1. 5,000 phones instead of 10,000 to start with?
2. Should the app ask less often for friends (point 2 at the top)?
3. Is the rule for people who join after 3:30 PM wanted?

## How to take it back

Turn a part off: set `PHONES` or `FRIENDS` to `"off"` in api/wrangler.toml and push; a switch set in Cloudflare's dashboard is undone by the next deploy. Take the code back: revert both commits; the old Worker runs on the new tables. Leave the two migration files in place once they are applied; the empty tables cost nothing.
