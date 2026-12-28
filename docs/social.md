# Posts on X (@SnowlightMap): runbook

`.github/workflows/social-post.yml` posts on the X account @SnowlightMap by itself. Right now
it posts **closings** (the storm reports) and, on the afternoon before a likely snow day, the
**chance** of one: see "Closings and chances only" below. Two other kinds are built and
switched off: queued posts written ahead, and short posts Claude Haiku writes from the facts
file. Every post carries a branded card made fresh from the real map at post time and passes
the same checks first.
Code: `pipeline/snowlight/social/`.

**To stop it:** Actions > **social-post** > **...** > **Disable workflow** (it works from
GitHub mobile). Deleting the workflow file or removing the X secrets from the `x-posting`
environment stops it too. Each of these, and any switch in `social/facts.md`, stops the runs
started after it. A run already going can still post: open it in Actions and press **Cancel
workflow** too. Nothing else posts on the account.

X asks that an account posting by itself carries its **Automated** label: on X, the
account's Settings > Your account > Account information > Automation, with the owner's
own account as the managing one.

## Closings and chances only

Since Dec 23, 2026 nothing written ahead goes out. The dev logs, polls and other such posts got
almost no views and the closings did, so the account now says two things: where schools are
closed, and where they likely will be tomorrow. Four switches in `social/facts.md` (and the same
lines of `social/facts-at-launch.md`) decide it:

- `STORM_POSTS = on`: the closings posts ("Storm reports" below).
- `QUEUE_POSTS = off`: nothing in `social/queue/` goes out, whatever starts the run. Only one
  line saying `on` switches it on.
- `HAIKU_POSTS = off`: Haiku writes nothing.
- `CHANCE_POSTS = on`: the chance of a snow day tomorrow ("Chance posts" below), switched on
  Dec 24, 2026. Its days off hold it back until the evening of Jan 5, 2027.

With the queue off, `social-post.yml` keeps one scheduled run a day (17:37 UTC, outside every
storm window), which posts nothing and only keeps the X token's chain alive, and the storm
watch (`.github/scripts/storm-start.sh`) starts storm runs, chance runs while `CHANCE_POSTS` says
on, and no queue runs. To bring the
queue back, set `QUEUE_POSTS = on` in both files, put the three crons back and give the watch
its slots (`STORM_START_SLOTS: "787 1057 41"` on its step in live-read.yml). What the next
sections say about queued and Haiku posts is how they work once switched on.

## What posts, and when

- **Queued posts** (`social/queue/<NNNN>.json`): a push to the default branch
  that changes `social/queue/` posts the oldest one not posted yet. The daily run posts one
  too if one is waiting. A queued post is posted at most once, ever. A queued post marked
  `"fresh_only": true` (the first post, `0001`, posted Oct 27 and removed) goes only with a fresh card taken by the run
  that posts it, of a kind its `pictures` list allows; while no fresh card fits, it waits
  (the run ends red and says so) and holds the queue, and Haiku does not write in its place.
- **Locked or open** (`"when"` in a queued post): `"locked"` for a post that is true only
  while the site is locked (it asks to join the waitlist, or says the launch is coming),
  `"live"` for one that is true only once it is open (it says Snowlight is live, or sends
  people to snowlightmap.com), `"any"` (the default) for one true either way. Each run
  reads which from the checked-out repository the way the unlock changes it: the count of
  `lock-form` in `web/index.html` (3 while locked, 0 after the unlock commit;
  `content.site_of`). It only counts: nothing of the page is printed, logged or kept, and
  the log says only "the site is locked" or "the site is open". The run posts the oldest
  post whose `when` fits; one that does not fit waits (it is never skipped or recorded), so
  a launch that slips only delays the live posts, and the locked posts left over after the
  unlock simply never go. With no `web/index.html`, only `"any"` posts go. A `fresh_only`
  post whose `when` does not fit holds nothing. `0002` to `0031` are all `"locked"`.
- **The scheduled posts**: three runs a day, at good times for US parents and students:
  13:07, 17:37 and 00:41 UTC (about 8 AM, 12:30 PM and 7:40 PM Central in daylight time, an
  hour earlier after Nov 1). Each posts the next queued post if one is waiting; the owner
  asked for at least one post a day and 2 to 3 is best, so the lead keeps the queue filled
  until the Haiku writer is switched on (the first nine, `0002` to `0010`, ran out on Oct 30;
  `0011` to `0031`, queued Nov 14, are seven days at three a day, and ran out on Nov 20;
  `0032` to `0041` are 10 locked posts to the launch and `0042` to `0083` are 42 live posts
  from launch day on, queued Nov 29, fourteen days at three a day; `0084` to `0095`
  are 12 `"any"` posts true either way, after both, which fill a launch that slips past the
  locked posts and the days after the live ones run out, about Dec 15 to 18: the lead
  plans the next refill before Dec 12). Posted files stay in the
  queue as the voice reference: D1 records each as posted, so none goes twice, and one whose
  words a later change of the facts file no longer holds is listed in
  `POSTED_BEFORE_A_FACT_CHANGED` (`pipeline/tests/social/test_rules_real.py`) instead of being
  checked against today's facts. With the Haiku writer switched
  on (below; it is **off** now), nothing queued, `ANTHROPIC_API_KEY` set and nothing posted
  in the last 3 hours, Haiku
  (`claude-haiku-5-5`) writes one post, in turn a dev log and a "join the waitlist" post,
  from `social/facts.md`, the subjects of the commits since the last post, and the run's
  fresh card with its description (the only facts about the picture it may use). Without
  the key the run says "no Anthropic key" and posts only queued posts. Haiku gets at most
  three tries a UTC day, one a run: the run records the try in D1 (`social_haiku_days`,
  named `<day>#<n>`) before its first call, so a try that fails (both drafts refused, X
  refuses the post, the run stops) still counts, and a fourth run that day asks Haiku
  nothing. The commit subjects Haiku sees leave out any with a digit, station
  call letters, a link or (while chances are TESTING) a word of a chance.
- **Storm reports** (after the unlock, below): when schools close for weather, a run the
  closings reader starts posts one of the day's biggest closings stories with its real share and
  its public districts named, up to 4 a UTC day on top of the queue's 3. The same watch starts a
  queue run at each of the three schedule times when no run started in the hour before, so
  the queue posts on time while the schedule's own runs come hours late.

## The hook style (queued posts only)

A queued post may have `"style": "hook"`: the louder voice the owner asked for on Nov 29
("way too boring and bland"), with hooks, questions, jokes, urgency and a picture every time.
The lead writes and reviews each one; Haiku never writes it (its answer schema and styles
hold only `dev_log` and `waitlist`, and `rules.check` refuses a hook draft given a model fact
or commit subjects, which only Haiku's drafts carry). For a hook post only:

- no fine print (the owner's ruling LR-X5, Nov 29: "100% accuracy is not what you need to
  strive for and it hurts the product"): any words, short, with no closed vocabulary and no
  model fact needed (both stay for Haiku's posts). A claim true for nearly everyone is said
  plainly ("Every district gets its own snow day chance"), with no clause for an edge case
  (Alaska and Hawaii, weekends, the winter break, decided days, outages). Of the hype words
  only "huge", "massive" and "insane" are allowed (`rules.HOOK_HYPE`): every comparison,
  other product or person, "AI", "the only", "unique", "instead" or "vibes" is still
  refused, since "No one else" holds every post;
- up to **2 emoji**, **1 hashtag** from `rules.HASHTAGS` only, and **one `!`** (never `!!`);
- the site's own domain, bare, may be written (`snowlightmap.com`, never a scheme, `www.`,
  a path or any other domain); X counts it as a 23-character link
  (`rules.LINK_WEIGHT`), and every other rule reads it as "the site", so while the site is
  locked a post that sends people there must say it is in testing;
- it goes out with the dev log's card (`post.card_style`), never the waitlist's.

The hard noes still hold a hook post: numbers only as the facts use them, no chance while
chances are TESTING, no closings offered while they are private, nothing called live that is
not, no launch date, no accuracy claim, no other product or company (`rules.BRANDS`: "Netflix
and snow day"), no made-up crowd or review (`rules.CROWD`: "Teachers swear by it"), no school
by name (`rules.SCHOOL_NAME_LOWER` too), no @mention, no em dash and the 270 cap. With no
closed vocabulary for a hook post, `rules._state_claims`
(every post) and `rules._names_in` (a hook post) refuse what only a run's own card or the
facts could back:

- a closing now ("Closings are pouring in", "schools are closed", "shut down", "no school
  tomorrow", "It's a snow day across ...") unless the run's fresh card shows closings, and
  never in a clause that only says what happens when a school closes ("when a school is
  closed, it glows" is fine);
- a reader's own school's state or chance ("your school is closed tomorrow", "your school's
  chance is up"): no card shows it; and a chance's level ("chances are high", "odds jumped")
  unless the fresh card gives one;
- a forecast in any words ("snowstorm hitting ... tonight", "snow on the way tomorrow"), the
  weather service's alert names and the facts' own storm words aside;
- the site called open while the facts' launch is COMING ("It's live", "Out now", "Doors are
  open"), and a waitlist, a lock or a countdown once it is LIVE ("Coming soon", "Almost
  time", "Get on the list");
- more than the US ("in the world"), and "the chance beside each" closing (a school whose
  day is decided shows that instead of a chance); a chance for every school or district is
  fine said plainly (LR-X5);
- a snow day said for no named school, so for the reader's ("Tomorrow is a snow day",
  "School's canceled", "It's official", "the district down the road already closed";
  `rules.SNOW_DAY_SAID`), with every card;
- the map said to be lit now ("the map is glowing", "map lights up"; `rules.GLOW_NOW`)
  unless the run's fresh card shows lit schools: a glow post says what happens when a school
  closes ("Closed? It glows.");
- the district model's numbers (2,388 days, 11 past winters) in a sentence that does not say
  "district": the private school model is trained on 661 other days;
- a region or city (`rules.PLACES`) the picture's description or the facts do not name, a
  title and a name ("Mr. Smith"), and in a hook post any capitalized name the facts and the
  picture's description do not hold ("Buffalo schools", "Jefferson County");
- a feature no fact gives (iPhone, Android, Flights, an app store), and more than the facts
  give in other words (`rules.OVERCLAIM`: a closing foretold, "knows before", an email
  whenever a school closes, "no ads", "real-time", "instant", "every minute", "the model
  knows", "we know");
- a state said as the predicate of a day, a place or a count, with the subject before the state in
  the same clause (`rules._said_states`, LR-X3 T1; a state put first, or split from its subject by a
  colon or question mark, is not caught yet, and review catches it): "Tomorrow: no school",
  "Decided: no school", "Your county closed", "The whole country closes", "Every 30 minutes a school
  closes", "118,211 schools closed" (a count beside a closing only as the run's fresh card gives
  it), "Me: is there school tomorrow? Model: no."; "no school" only as a chance or a count of it ("a
  chance of no school", "1,547 with no school"), a closing or a delayed start never with "tonight"
  or "tomorrow", and never in a clause that asks, says "could", or only says what happens when;
- an alert said as up now, as coming, or as a closing (`rules.ALERT_SAID`): "Blizzard warning
  tonight", "A winter storm warning is up over ...", "Winter storm warning = no school",
  "Blizzard warning means no school", "A blizzard warning day is a snow day"; the map lit
  for a day to come ("The map lights up tomorrow"), and a chance's level without a verb
  ("High chance tomorrow", "Chance of no school: huge");
- while the aim is COMING, every closing (`rules.EVERY_CLOSING`, LR-X3 T2): "every
  closing", "every school's closing", "closings from every school", and "Your district
  posts a closing. Snowlight finds it.", since the facts give the closings on the reader's
  closing lists ("A closing hits the lists. Snowlight's reader finds it, and within minutes
  it's on the map.").

These guards are patterns, not a parser: they catch the shapes listed above, and a
determined rewording can get past them. They are a second layer. The first is review: every
hook post is a queued file a reviewer reads against the facts before it lands, and the Haiku
writer can never use the hook style.

A hook post may say "we" (Snowlight) and "tomorrow" in a general sense (`rules.HOOK_WE`,
`rules.HOOK_DATES`), and an allowed hashtag next to the link. The lead's ruling: loud, yes;
false facts, no. "Tomorrow could be a snow day. Find your school." is fine; "your school is
closed tomorrow" is not, and "We already know which schools" is refused (`rules.OVERCLAIM`).
No post promises
a person's reply ("I'll answer", "I'll look it up"): a plain ask ("Drop it below") stays. A locked post never counts down ("almost time",
"final checks", "last call"): a launch can slip, and every locked post must stay true however
long the lock stays on, so they say "something's coming", "coming this winter" or "when it
opens". A forecast only moves the chance on alert days, so a post that says the forecast
moves it says "on alert days".

The queue is checked for sameness too (`test_rules_real.py`), along every order the same
followers see it: locked then filler (a slipped launch), locked then live (the launch on
time) and live then filler. In each: the "real model / real closing records / not a guess"
line in at most 2 of any 6 hook posts and never twice in a row; no opening shape (a
question, a POV, "Hot take", one first word) twice in a row; no ending (the link, a
question, a reply prompt, the bio link, a statement) three times in a row; a model sentence
never closing two posts in a row; and no claim twice within 15 posts. No six-word phrase is
in two hook posts at all. Of each site's own posts: a '!' or a hashtag in at least a
quarter, at least a sixth ending on a question or a reply prompt ("Drop it below"), at most
a third with the emoji right after the first sentence, at most a quarter ending on a model
sentence, and the model named outright in at most two thirds: the rest state a model fact
in other words (the winter alerts, the forecast on alert days, the past winters) or not at
all (LR-X5). Live posts include a few with no emoji and a few one line long. The
locked posts say the bio link a different way each time, and end on it at most half the
time. The link is in about half of the live posts, first only once, in the launch post
(`0042`), and launch day opens three different ways. LR-X3 adds: in every order the picker can post
them (each point a launch can slip to among the filler, and a launch before the locked posts
run out), no two posts in a row both carry a "My model" aside or both a sentence on how the
model works; at most one post on the forecast's role (the forecast beside an alert day or a
blizzard warning, "gets a vote", "sits this one out"); the "what kind is your district"
question at most three times; an explicit reply ask ("below", the pointing-down emoji,
"your turn", "add yours", "drop it", "tell me") in at most one post in four of each site's
own; the backtest in one locked post and one later post at most, and one superstition
post; launch day opens on the reader's stake ("Is there school tomorrow? Find your
school.") with "118,211 schools. One map." among its first posts. A filler post can carry
no link (the locked site has nothing to send people to), so the posts with the link are
live ones.

## At the unlock: the facts at launch

`social/facts-at-launch.md` is the facts file for the open site: `facts.md` word for word,
except that the waitlist fact is gone (the waitlist goes off at launch), `map`, `search`,
`chances`, `closings` and `launch` are LIVE and open to everyone, the aim no longer owns the
words "one map", the notifications stay TESTING, and `| private` is dropped from every fact.
**The unlock commit copies it over `social/facts.md`** (`cp social/facts-at-launch.md
social/facts.md`; the notifications stay TESTING until they ship), so the facts are the open
site's at the same moment the posts' `when` switches. Until then, `test_rules_real.py` checks
every `"live"` post against it (and every `"any"` post against both files) and checks that it
changes nothing else of `facts.md` (a change to any other fact must be made in both).

- **The facts commit** (held with the unlock, pushed with it): the copy above. From then the
  rule tests keep the locked site's facts word for word as
  `pipeline/tests/social/fixtures/facts-before-go-live.md`, so the drafts and the locked posts
  are still judged by the facts of their time, and the waitlist's headlines only by them; a
  re-lock reverts the facts commit with the go-live commit.
- **A missed copy.** If `web/index.html` holds no lock but `facts.md`'s launch is not LIVE,
  `content.load` reads `facts-at-launch.md` in its place and the run says so as a warning
  ("copy it over social/facts.md"): the live posts still go on launch day.
- **The waitlist card.** Once the facts have no waitlist fact, `content.load` leaves the
  library's waitlist card (`social/images/2026-10-27-northeast-corridor-waitlist.json`) out
  (`Content.retired`) and the run says so as a warning, so the open site still loads and
  posts; the unlock may delete the card and its JSON in the same commit.
  `test_post.py` loads a copy of the real `social/` folder on an open page, with the facts
  copied and without, and checks that it loads and picks `0042`.
- **When to push.** The run reads the checked-out commit, not the deployed site: push the
  unlock at least 30 minutes before the next scheduled run (13:07, 17:37 or 00:41 UTC), so the
  page that says "Snowlight is live" is the page people get.
- **A re-lock** reverts the unlock and the facts copy in the same commit, and the lead reads
  the locked posts left in the queue first (none counts down, so each stays true through a
  re-lock). A run on a locked site whose facts say Snowlight is live posts nothing and ends
  red until they agree.
- **Haiku**, if it is ever switched on, writes no waitlist post once the facts have no
  waitlist fact (`post.Run.haiku`).

## The Haiku writer's switch

The first line under the title of `social/facts.md` switches the daily Haiku post:

```text
HAIKU_POSTS = off
```

It is **off** now. While it is off, only the queued posts in `social/queue/` go out, each
written and checked by the lead (starting with `0001`), and no run calls Anthropic at all,
even with `ANTHROPIC_API_KEY` set: a scheduled run posts the next queued post if one is due,
else nothing, and every run says "the Haiku writer is off" in its log. It is off because the
deterministic checks on Haiku's drafts get one more review round first: the last round found
drafts that still pass them while comparing Snowlight with other products in allowed words,
calling a not-live feature live, or claiming accuracy with "right". Queued posts are not
affected: the lead writes and reviews each one.

The run reads the line once, when it starts. Only one line `HAIKU_POSTS = on` switches the
writer on; no line, any other value, or two such lines leave it off. **To turn it on** (the
lead, once that round passes): change the line to `HAIKU_POSTS = on` in a commit on the
default branch, with `ANTHROPIC_API_KEY` in the `x-posting` environment (a dedicated key with
a monthly spend limit). The next scheduled run with nothing queued then has Haiku write, with
every cap below. Changing it back to `off` stops it the same way.

## Model first, and no one else

Two rules hold for every post, Haiku's and the queued ones alike, and for every card (model
first for every post but a hook post, LR-X5):

- **Model first.** Each post states one plain fact about the prediction model behind the
  chances, from the facts file's model section (the LIVE facts whose ids are `model` and
  `model-*`), in plain words a parent would use ("a real prediction model, not a guess",
  "built on real closing records"; no "statistical model", "known outcomes" or
  "walk-forward" in a post): that Snowlight's chances come from a real prediction model
  trained on real closing records, not a guess, and something concrete about it (the 2,388 real past school
  days it is trained on, how it leans on a district's own records and its county's, state's
  and region's, the weather service's winter alerts it sorts days by, how the forecast for
  the school morning moves the chance on most winter advisory and warning days, the
  walk-forward test on past winters it never saw, a new set about every 30 minutes, the
  learning step that labels finished school days several times a day so the model can learn
  from them, the storm drill that every change pushed to the model runs). The model is
  unchanged by what it labels so far: a refit taking over is the COMING fact `model-refit`, so
  a draft that says the model learns, retrains or refits is refused unless it says that is
  still to come ("so it can learn from them" is the LIVE learning step). Haiku is given one of them a day, in turn
  (`rules.model_fact_for`: eleven LIVE model facts, an odd count, so with the styles
  alternating each fact pairs with both), and the deterministic check refuses a draft that
  does not name it, or a post that names no model fact at all. A model fact that is TESTING
  (the reasons beyond the forecast, such as the districts next door, the night-before
  outlook, the watch raise) is said as testing, like any other. A not-live word inside a
  term never excuses it ("next" in "districts next door"). No accuracy number
  or score is ever posted: the past records lean toward big storm days.
- **No one else.** A post says what Snowlight does and never describes, names or compares
  other products, sites or people. Refused: any competitor's name, also run together or
  spaced out ("Snowday Predictor", "Snow-Day Calculator": names are matched on the text with
  spaces, hyphens and dots taken out), "snow day" or "snowday" followed by a product word
  ("snow day sites", "snow day trackers", "snow day apps", "snow day predictions"),
  "calculator(s)", "competitor(s)", "unlike", "other apps", "other sites", "other
  predictors", "other people", "most people", "folks", "the usual", "famous", "popular",
  "elsewhere", "out there", "the internet", "everyone else", "better than", "outperform",
  "outdoes", "superior", "more accurate", "most accurate", "AI" (also "A I"), "ML",
  "neural", "ChatGPT", "AI-powered", "machine learning", "formula", any "-er than" or "more
  ... than", "they guess", and "guess" in any form except "not a guess" (about Snowlight's
  own chances). Refused too: what others do or use ("instead of", "rivals",
  "alternatives", "the radar", "rumors", "vibes", "tricks", "weatherman", "the news", "TV"),
  any plural of a product word ("news sites", "TV stations", "weather apps"), uniqueness
  ("the first", "the biggest", "the largest", "unique", "unmatched", "one of a kind"), "SDC"
  however it is spaced or dotted ("S.D.C.", "S D C"), and any letter outside the Latin
  script or invisible character, so a name cannot hide behind a Cyrillic letter or a
  zero-width space. Haiku's second check is a second net, never the only one.

The C card (the first style tried on every picture) leads with one short headline from the
card library (`cards.HEADLINES`, 2 to 6 plain words: "Snow day model, not a guess", "A
real snow day model", "The Snowlight waitlist is open", and over lit schools "Real school
closings and delays" or "Like city lights seen from space"), each words of a LIVE fact, with
no insider name a parent would not know ("reader", "records", "24/7": `cards.INSIDER`),
checked against the run's facts file and rotated by the run's slot of the day
(`picture.slot_of`: morning, noon and evening), so a day's three cards differ;
the place, time and badge sit small under it and the map fills the rest. The A card's line
is the short model line, "A real model, not a guess", words of the LIVE fact `model`. Neither
names a chance, so they stay while chances are TESTING (below).

## Chances while the site is locked

The site stays locked until the owner says its chances are ready, so a post never shows what
the site still hides. One switch decides it: the status of the `chances` fact in
`social/facts.md` (`rules.chances_shown`). While it is **TESTING** (now):

- the render job reads `predictions/latest.json` only for each district's time zone (a
  private school's own), which decides the day the map lights each school on (below,
  "The picture"), and never for a chance: the picture is never a district's chance view,
  and its description, card and alt text hold no chance at all (no number, percent,
  "chance" or "odds"); the A card's chance line is gone and its model line stays;
- `cards.py` refuses a card or alt text that holds any word of a chance, and the post job
  drops a fresh card whose picture, description or alt text gives one (the post then goes
  with the library card); the library refuses a card whose description or alt text gives one;
- the checks refuse any post that gives a chance: a percent sign, "percent", odds, "3 in 4",
  or a level next to "chance" ("a high chance", "chances are low", "near nothing"); a
  sentence may still say where the chances come from when it names a LIVE model fact ("each
  district's chance comes from a statistical model trained on 2,388 real past school days"),
  but only with no word that offers the chances to anyone ("see your district's chance",
  "the chances are up", "posted for every district", "already checking", "now", "you"), and
  Haiku is told the same;
- the facts file itself may hold no chance number (parsing it fails otherwise).

When the owner unlocks the site, the lead marks `chances` LIVE (with any numbers it should
give) and chance cards and posts come back with no code change.

## Closings: the switch

The same kind of switch holds closings back: the status of the `closings` fact
(`rules.closings_shown`). It is **LIVE** since the owner switched the closings reader on
(`LIVE_PUBLISH=on`, Oct 27, 2026): the render job reads `live/closings.json`, the picture is
the closings view when schools are lit, and the card counts them. The `glow` fact is LIVE with
it, and the reader's practice mode is gone from the facts, so a post that says "practice" is
refused. Both carry `| private`: they are real and running but shown only behind the lock (and
on the cards posted here) until launch, so a post never calls them live, public or there for
everyone ("Closed schools glow for everyone", "Closings are live now" and "Every school glows
like city lights on Snowlight now" are refused), nor offers them to anyone: a clause that
names them may hold no word of who sees them or what to do with them ("you", "your school",
"parents", "see", "check", "look for", "find out", "get", "join the waitlist to see", "is up",
"I post them here", "now": `rules.PUBLIC`) unless it says they are private or in testing (the
waitlist is one email at launch, so it opens nothing either), and no word that they cover
the country ("for every state", "every closed school in the US", "nationwide":
`rules.COVERAGE`) but the COMING aim's. They are not coming either ("Closings and phone
alerts are coming" is refused: they are here). A sentence of closings names a state only
where the picture's description puts its lit schools ("in New Mexico", "mostly in Nevada"),
never a view's own place ("in a view over Ohio and Kentucky", which a lit school across the
line may be in) or a calm region's state. No post forecasts snow or snow days ("Snow days in
Colorado are coming") or says Snowlight knows what a school will do ("knows when your school
will close"). The map itself stays **TESTING** (locked): no LIVE fact's
text speaks of the map, so a post that puts closings "on the map" still says the map is in
private testing. Were the
lead ever to mark `closings` not LIVE again:

- the render job drops the closings file it read: the picture is never the closings view,
  the page is served a 404 for the file (so no school glows), and the
  description says nothing of closings (not even "no school is lit up");
- `cards.py` refuses a closings picture and any card or alt text with a word of closings on
  the map ("closed", "closings", "delayed", "lit up", "glow"; the model's "closing records"
  and the reader's "closing lists" are not closings on the map); the post job drops a fresh
  picture or card that shows them, and the library refuses a card that does.

Marking `closings` LIVE brings the closings view and its counts back with no code change.

## Storm reports (after the unlock)

What: a short report on one of the day's biggest closings stories, readable at a glance and the
same shape every time, as weather accounts do it: the place, then the number, one fact a line.

    Fort Wayne area, Indiana: school closings today

    • 127 schools closed (62% of area schools)
    • 31 delayed
    • Closed include Fort Wayne and East Allen County

    Updated 6:40 AM ET, Wed, Dec 23
    Map: snowlightmap.com
    #INwx #FortWayne #SchoolClosings #SnowDay

There is one wording for each kind of story, filled by code from fixed templates
(`pipeline/snowlight/social/report.py`), never by a model. On a quiet day nothing posts.

- **First line**: the place, then "school closings", "school delays" or "remote learning" (the
  status most of the counted schools have), then "today" or "tomorrow". An evening report adds
  the school day's date ("tomorrow (Thu, Dec 24)"), so nobody who reads it the next morning
  takes the wrong day. A metro is "<City> area, <State>" ("New York City area", "Washington,
  D.C. area"), a state its name, on the card and in the alt text too: "New York State" and
  "Washington State", since the bare name reads as the city (`storm.STATES_SHOWN`). A
  district's report leads with the nearest city of its own state, when it is within 40 miles and
  no bigger city of another state is nearer: a county beside Washington, D.C. is not in the
  Baltimore area. With none, it leads with its own short name and state ("Minot, North Dakota").
  A district whose whole name another one of its state has too (New Jersey has three called
  "Washington Township School District") leads with that city even when a bigger one of another
  state is nearer, so the others' families don't take the post for theirs. The chance posts below
  follow the same rule (`storm.near_city`).
- **Facts**: the count and its share, always the ones that met the story's floor. A metro's
  share is "of area schools" (private ones counted), a state's "of the state's" public schools.
  Then the other statuses, then the public school districts that have the first status, the
  biggest first, at most 4: "Includes ...", or, under another status's count, "Closed
  include ...", so nobody reads them as the delayed ones. A district is named when 90% or more of
  its schools are in the area (`storm.NAMED_SHARE`: one school past a metro's 25 miles hides no
  big district) and every school of it, in the area or not, has that one status. The count stays
  the area's own, and no post says "all" of a district that is only partly in it. A district's
  report has one fact: "Southeast Polk: all 11 schools closed", or "Kern High schools: all 25
  closed" ("All 21 schools in the district closed" when the first line is the district). A
  follow-up (below) says "212 schools closed, up from 150 last night" and gives the share on its
  own line.
- **District names** are short (`storm.short_name`): the words that only say it is a district
  go ("Southeast Polk Community School District" is "Southeast Polk"), a number with its letters
  too ("Limon School District No. Re 4J" is "Limon"), and "Area" where the rest is clear
  ("Appleton Area" is "Appleton"). The whole name stays when the short one would
  be empty, a number, a direction, a state, a plain word or a far away place ("Reading School
  District", "Northwest Local Schools"), or when another district of the state, or an
  elementary, high school or intermediate district of the same place, could be meant. A
  district with the name of the story's own city, but in the next state, says so: "Kansas City
  (Kansas)". The whole name is the directory's own, in normal letters (`storm.district_name`);
  a bare number is written as the district's ("Independence District 30", never "Independence
  30 schools", which reads as a count). No name may read as one school's (`storm.clear_name`): one
  that ends in a level or in a word like "Central", "Regional" or "K-12" takes "schools", the
  level spelled out ("Kern High schools", "Billings Elementary schools", "Greece Central
  schools"). Its tag stays short (`#KernHigh`). A district that has the name of one school or one
  institute ("School of the Osage") is never named, so a list takes the next biggest
  (`storm.ONE_SCHOOL`). A name that may be cut (58 characters or more), that
  lists places with a "/", or that is mostly abbreviations is never named, with one exception: a
  cut that falls in the legal tail loses no word, so what stands before it is the name ("Cherry
  Creek School District No. 5 in the county of Arapah" is "Cherry Creek"; `storm.LEGAL_TAIL`). Five
  districts whose directory name says no place, buries it in legal words or, cut short, reads as
  the whole city have the name everybody there calls them, by their id: Denver, Widefield, West
  Ada, Essex Westford and D.C. Public Schools (`storm.KNOWN_AS`; Washington has many public
  schools outside that district, so "District of Columbia: all 115 schools closed" would say too
  much). A number nobody says goes ("Sioux Falls School District 49-5" is "Sioux
  Falls"); one that tells two districts of a place apart stays, without the "#" that would make it
  a hashtag ("Laramie County School District 1").
  **New York City** is one name: its 32 numbered districts are never named, and the city is when
  every school of all 32 has the one status (`storm.new_york_city`).
  **Only a town's or a county's own district** is named or has a report (`storm.of_a_town`): never a
  state's prisons or its schools for the deaf, a career center, or an agency of many districts
  (`storm.NO_TOWN`; in Michigan, Oregon and Washington a name that ends in "ISD" or "ESD" too), nor
  the Bureau of Indian Education's schools. No private school and no single school is ever named.
- **When**: the time the closings were read, on the area's clock with its zone, and the date.
- **Tags**, 3 to 5 on the last line: the state's weather tag (`#INwx`; two when the area lies
  in two states), the city (`#FortWayne`; a state's report has `#Missouri`), in a report about
  one district the district's own (`#SoutheastPolk`, `#FoxC6`; `storm.district_tag`), then
  `#SchoolClosings`, `#SchoolDelays` or `#RemoteLearning`, and `#SnowDay` only when the story's
  own data puts the closings on snow. A city whose bare name is also a word, a name or a better
  known place carries its state's letters (`#MobileAL`, `#PortlandME`; `storm.TWIN_CITIES`), so
  does a district whose name another state also has (`#PerryCountyKY`) or is one word
  (`#MinotND`), and a few states are spelled so they read as one (`#WashingtonState`,
  `#NewYorkState`, `#GeorgiaUSA`).
- **Length**: at most 280 characters as X counts them. Over 260, districts go, down to one.
  Over 280, `#SnowDay` goes, then a district's own tag, the other statuses, the last district
  and the second state's tag. The place, the number, the date and time and the map line never
  go.

It never @-tags anyone (X's automation rules forbid automated mentions), never says a cause but
the `#SnowDay` tag, a forecast ("likely", amounts, roads, "more closings") or the weather
service's words ("NWS", an office id, warning wording, "BREAKING"), and has no emoji, no
exclamation mark and no all-caps word.

When and how it starts: the closings reader's job (live-read.yml) runs a storm watch,
`.github/scripts/storm-start.sh`, in the background beside the Flights watch (docs/live.md
"The reader"): its first check a minute in, then one every 10 minutes. While any US clock
(the five lower-48 zones, Anchorage and Honolulu) is in the morning window (05:30 up to
09:30) or the evening window (19:00 up to 21:30), it reads the lock count of
`web/index.html` on the default branch (never printing the page; any count, an error, an
empty page or an answer without the page's own marker, its theme list `id="sl-themes"`,
counts as locked) and the live closings
file, and with 10 rows or more closed, delayed or remote it dispatches social-post with
`kind=storm`, at most every 40 minutes, never while a social-post run is active and only
while the workflow reads as active. At 13:07, 17:37 and 00:41 UTC it also dispatches
`kind=queue` when no push or dispatched run that may post the queue was created in the hour
before (a storm or chance dispatch's run is named "social-post storm" or "social-post chance"
and does not count) and no
scheduled run since the slot itself (a scheduled run created before the slot is another
slot's late run and holds nothing). That queue run keeps its claim as the watch's for the
slot (`social_watch_slots`) only when its actor is `github-actions[bot]` (a person's
dispatch from the Actions tab, or a rerun, is never the watch's). A scheduled run of the
same slot that comes later posts nothing only while the site is open and only when the
watch's own queue run claimed a post for that same slot (its log: "the 17:37 UTC slot was
posted by the watch's run claimed at 17:39 UTC", or "was claimed by the watch's run at 17:39
UTC (that post may or may not be on X)" while that claim is not yet posted), so the late
schedule never takes the day's cap from the next slot; a push or scheduled run's claim,
another slot's, or a locked site changes nothing. While the
site is locked it starts nothing.

Up to three stories a run: a storm run's render (`social render --storm`) finds up to three
stories of different states (`pipeline/snowlight/social/storm.py`, `storm.STORIES`), the best
first, from the bytes the page read, and gives each its own picture and card (`story-1.json`,
`storm-1.png`, `storm-1.json` and so on: "The picture", below). A story whose picture or card fails
is left out and the next still gets its own. Once a card is made, no further story is started
later than 4 minutes after the stories were found (`render.MORE_FOR`), so a slow map never makes
the first card's closings too old to post. The render holds no secret and cannot see what was
posted, so the post job walks the stories, those of a state the part has not told first, then in
their order (a told place whose status got worse keeps its place in the run's order: "Parts and
caps"), and posts the first one that nothing holds back, at most one a run: when the best
story is already out, the next state's goes. With no
story the render exits 0; when every try failed it exits 1 with a warning, so a broken storm render
shows on the run.

What makes a story: the closings file the page read, current by the page's own rule (at most 20
minutes old), counted on each school's own map day by the predictions file's clocks (no
clocks, no story; a school the clocks leave out counts on the day the page lights it). A place
is measured by its lead status alone (closed, delayed or remote, whichever most of its counted
schools have), so the number and the share a report prints are the ones that met the floor.
Shares are floors:

- **A state**: 150 of its public schools or more and 5% of them, or, for a state of few schools
  (Vermont has 303), 50 or more and 15%. From 20% its slot says statewide (`w`), under it `s`.
- **A metro**: every school within 25 miles of a city point with no bigger city that close, at
  least 100 schools; 25 of them or more and 10%.
- **A district**: every school with one status, 10 or more all closed or 25 or more all delayed or
  all remote, and a name of 5 words or fewer.

Which of them is told (`storm._ranked`): the place that tells the most families something true.

1. **The state or its metro.** A metro gives way to its state when both make a story of the same
   status. So does a metro across the state's line when half or more of its closings are the
   state's: schools closed in New Jersey alone are "New Jersey", not "New York City area". But when
   one metro of the state's own holds 75% or more of the state's count, the metro is told and the
   state gives way: a day off in New York City alone is not "New York State". Not so when that metro
   holds 75% or more of the state's public schools too (`storm._covers`), since it then has most of any
   storm there: Rhode Island is "Rhode Island", never "Providence area". On the school directory of
   Dec 2026 it is the only one (Providence's 25 miles hold 92% of its schools; next come Las Vegas with
   58% of Nevada's and Wilmington with 54% of Delaware's). Washington is a city, not a state: the
   closings around it are the "Washington, D.C. area". When they are too few for that area and not
   the whole of its own district, they are "Washington, D.C.", with a share "of the city's".
2. **Two metros that overlap.** A metro that shares half or more of its counted schools with one
   that comes before it gives way (Aurora to Chicago, Lowell to Boston).
3. **One big district.** Where one whole district holds 90% or more of a metro's or a state's count,
   the district's own report is told, not one of the area around it, whose other schools are open.
   When 90% of the public schools counted are in the District of Columbia, the report is of "D.C.
   Public Schools", if every school of it has the status the area leads with: it has only about
   half of the city's public schools, so the others would hide it.
   A district that is never named ("District names", above) or has a longer name leaves the area
   its report.
4. **The order.** The most schools in the lead status first, a delayed or remote one counted as
   half, then the higher share; ties go to closed, then delayed, then remote, then the bigger city.
   A district told under 3 stands in this order by its own count. Every other single district
   comes after the areas, the biggest first.

A "today" story only from 05:30 to 09:30 on the area's clock, a "tomorrow" story (the closings
already in for tomorrow) from 19:00 to 21:30. A state gives one story a run, its best, and a place
with half or more of its closed schools counted in a story before it gives none (a district of
Indiana that the Chicago area's report counts). The tests in
`pipeline/tests/social/test_storm_place.py` hold each of these rules on made-up places.

The follow-up: a morning report of the place our report named the evening before, with the
same lead status, posts only when the count grew, and then says so ("212 schools closed, up
from 150 last night"). A state is the same place whether its slot said statewide or not (`w` and
`s` in the slot), and so are a metro and a district near its city (`post.same_news`), though not two
districts near one city: when the area was told at night and in the morning nearly all of it is one
district, that district's report posts only with a bigger count. "Up from" is only ever said of the
very same place. When the evening told the place twice, a report that a later one of a worse
status took back (delays, then closings) is out; of the others one with the same lead status
counts first, then the later (`post.evening_word`). With another status it is a plain first
report. When this morning's own report of the place said a milder status than now, the evening's
count holds nothing back ("Parts and caps"), and "up from" is said only when the count is over the
evening's. The store keeps each claimed report's lead status, count, total and closings time for
this (`social_storms`); a slot claimed again keeps the new claim's numbers, and a released claim
(nothing was sent) drops its numbers, so a follow-up only ever compares with a report the slot's
claim sent.

The checks (`report.check`, in the post job before the claim) build the report again from the
story and refuse any other text (a swapped number or name, an extra line, another hashtag,
another domain, an @). They also read it on its own: the first line, the bullets, the "Updated"
line, `Map: snowlightmap.com` and the story's tags in their places; every number one of the
story's and every % its share; status and day words, dates and "all" only where the story has
them; no emoji, no exclamation mark, no all-caps word (but the district kinds' letters, roman
numerals, state codes, AM, PM, a zone's mark and a short capital run of the story's own names);
no district whose name reads as one school's; no cause, forecast or weather-service word; at most
280 characters. The card's alt text must
name the same place, number and day (`report.check_alt`). A refused text is a bug: nothing is
sent, not even the run's next story, the run ends red and its slot is kept `skipped`. The post
job also checks the site is open, `STORM_POSTS` is on and closings are LIVE, and for each story
that the card's picture names the story's slot, the area's clock is still in its window and the
closings are still current.

Parts and caps: a story's slot is `storm-<day>-<part>-<kind><code>-<FIPS>`, posted once
ever. A metro's code is its city's rank (`m51`), and a district's ends in the rank of the city it is
near (`d6194.51`). A part (the evening before, `e`, or the morning, `m`) holds at most 2 reports,
and a morning one more about much bigger closings ("A third report", below). A state the part has not told goes first: a story that shares no state with the part's reports is tried before
one that does. One that does goes only when it is about a bigger place than every report it shares
a state with (district, metro, state, statewide) and gives at least twice that report's count
(`social_storms` keeps it; a count that was not kept holds the story back). So a metro can be
followed by its state when the closings spread, never by much the same closings under a bigger
name, and a state never by one of its metros. 30 minutes between two, 4 a UTC day.

A told place whose status got worse: delays often turn to closings within the hour, and the
account's last word on a place must not stay "school delays today". So a place the part told as
delayed is told once more when its lead status is now remote or closed, and so is one told as remote
that is now closed (`post.got_worse`). The words are the same report's, with the new status, count
and time ("Louisville area, Kentucky: school closings today"), never "now" or a correction, and the
first post stays up as it is. Never the other way (a place told as closed is not told as delayed or
remote in the same part), never for a count that only grew, and only when the new status has at least
half as many schools as the report gave, so a few changed schools make no post. A count that was not
kept makes none either. This second report has its own place's slot with the new status at the end
(`storm-2027-01-07-m-m51-18.21-closed`), at most one for a place and a part. It counts in the caps
above like any other: when the part's 2 are out, it goes only as the morning's third report.

A metro and a district near its city are one place here (`post._one_place`), since both reports lead
with it ("Louisville area, Kentucky"). As delays turn into closings a run often turns from one to
the other: the area is told as delayed and then its big district alone closes, or that district is
told and then the whole area closes. Either way the closings are told, and never the milder status
after the worse one. A state is not that place: when the closings spread so far that the run tells
the state around a told metro instead, the rule above holds, twice the metro's count. Washington is
one place in all its reports: its own district, its area, and the city.

A third report: the 2 of a part go to the first stories found, so two small early ones in the East
would hold back a much bigger closing later. In the morning, never in the evening, a third may go
(`post.outgrows`) when it is about closings and has at least 2 times the schools of a delay or remote
report already told that morning, or, when both were closings, at least 3 times those of the smaller
one. A count that was not kept makes no third. Every other rule holds for it too: a state's rank and
twice the count, 30 minutes, and 4 a UTC day. An evening's reports in the East are on the next
morning's UTC day (7 PM Eastern is midnight UTC), so after an evening with 2 reports the morning has 2,
not 3. A closing that is held is still on the map and the post page, and it can be posted by hand.

Duplicates: before the claim the report's mark is checked against every earlier post's
mark (queued, Haiku or storm, any age) and every queued post; on a match nothing posts and
the run is green. The time and the date are in every report, so two reports of one place never
match by chance, and a run X turned away (nothing was posted) leaves no mark, so the next run
of the part can send the story, from the same closings or newer ones. X answers a storm report it refuses with a 403: that
slot is skipped for good (when the store cannot mark it, its claim stays and is never
dropped, so no run sends it again) and the owner's issue says so once, and posting is not held (a 403 of
the token itself holds the queue at its own next post). After a storm report is skipped
(X refused it, or the check refused its text), no storm report is sent for the rest of that
UTC day.

The switch: `STORM_POSTS = on` in `social/facts.md` and `social/facts-at-launch.md`. To stop
the reports alone, set it to `off` (one commit); to stop all posting, disable social-post.
Each report is billed on the owner's prepaid X credits like every post: a storm day can add
up to 4.

## Chance posts

What: the chance of a snow day tomorrow for one area, sent between 4 and 7 PM on its own clock,
before the closings window opens. The same family as the closings posts, with its own words:

    Fort Wayne area, Indiana: 64% chance of a snow day tomorrow

    • Most schools: 55% to 72%
    • Fort Wayne 61%, East Allen County 70%, Northwest Allen County 68%

    For Thu, Jan 7. Each district decides.
    Our estimate at 5:10 PM ET
    Map: snowlightmap.com
    #INwx #FortWayne #SnowDay

**The switch** is `CHANCE_POSTS` in `social/facts.md` and `social/facts-at-launch.md`, **on** since
Dec 24, 2026. One line saying `on` in each keeps them on, and `off` stops them alone. The post job
reads the switch of the commit its run started on: `off` stops every run started after it, and one
already going must be cancelled ("To stop it", at the top). The watch reads it from its own
checkout, so it starts runs up to 5.5 hours after it is switched on. The watch does not know the
days off below: on one of them it may start a run that finds no story and posts nothing. A run
started by hand (Actions, social-post, kind `chance`) while the switch is off makes the cards and
posts nothing: use it as a dry run.

**Whose chance** (`pipeline/snowlight/social/chance.py`), all from the files the page read:

- A school's chance is its district's chance of no school tomorrow, as the page shows it. The
  area's number is the lower middle value over its public schools: always a number one of its
  districts shows, never an average, never rounded up. Private schools are not counted.
- The number must be **50% or more** (`MIN_CHANCE`). In a replay of past winters an area told at
  50% had no school in 7 to 8 of 10. So expect 2 or 3 of 10 to look wrong the next day. Look at
  the line again after 10 real posts.
- At least 80% of the schools stand at 30% or more (else the area is at the edge of the storm), 90%
  of them have a chance, and there are at least 50.
- No blip: a chance that changed in the last hour is not told while the number from before the
  change was under 40%. The file keeps what a chance was before its last change, however long ago
  (`chance.JUST_CHANGED`), so a chance that has stood since noon is told.
- The alert is not already over for a quarter of the schools.
- Only for winter weather: "a snow day" when most of the schools' own data says snow, "no school"
  for ice or a mix. Cold alone never makes a post.
- Schools that already announced a closing, a delay or remote learning are left out of the number
  and never named. At 10% of the area's schools, or 25 of them, there is no chance post: the
  closings post tells it in the evening, and no district inside that area is told either.
- Whole states come first, then metro areas. One big district (20 public schools or more) is told
  only when no area qualifies.
- The predictions file is at most 60 minutes old, the closings file at most 20.

**Days it never posts for** (`chance.school_day`). Our files know weekends and national holidays,
but no district's own calendar. So there is no post for the likely break days
(`predict/calendar.py`: Thanksgiving week, Dec 18 to Jan 3, the Monday holidays, Good Friday), nor
for the days next to them that many districts take off (`chance.chance_off`): the first two
school days after Jan 3 (three when Jan 4 is a Wednesday or Thursday), the Monday after
Thanksgiving, the Tuesday after MLK Day, the Friday before and the Tuesday after Presidents' Day,
Easter Monday, Presidents' week in the Northeast (in Maine, New Hampshire and Vermont the week
after too), and the first Monday in March in Illinois. **Spring break:** no area is told from
Mar 8 to Apr 30, and no single district from Mar 1. In nine years of Illinois' school calendars a
fifth to three in four of the districts were off on many days of late March and Holy Week; on the
days left, never a fifth. Other states' calendars were not read. One district's teacher day
inside an area stays unknown, which is why the post says "Each district decides."

**The words** (`outlook.py`) are one layout filled by code. The range holds at least 80% of the
schools; when they all stand at one number it says "Same chance for most schools". The names are up
to three of the biggest districts, each with its own chance, whatever it is, by the closings
reports' rules ("Facts" and "District names", above): 90% or more of the district's schools in the
area, none of them, in the area or not, with a closing, a delay or remote learning announced. New
York City's 32 districts are named as the one city, by the lower middle value of their schools. An
agency or a state's own schools (`storm.NO_TOWN`) are never named or told.
The post says **whose number it is**, "Our estimate at 5:10 PM ET", in the text, on the card and in
the alt text, so nobody takes it for the district's or the weather service's. A post about one
district says "Same chance for all 42 schools" and "The district decides.", and has its own tag
(`#SoutheastPolk`) and the city's. Its line "In the Des Moines area" follows the closings reports'
city rule (`storm.near_city`). Districts are written as in those reports too, so none reads as one
school's ("Kern High schools 61%"). Over 280 characters, names go one by one, then a second
state's tag, or the "In the Des Moines area" of one district and then its own tag. The number, the
range, the day, who decides, the time and the map line never go. `outlook.check` builds the post
again from its story, refuses any other text, and reads it on its own: no district whose name reads
as one school's, no word of the weather service, no
amount, road or cause, no "will", "likely", "closed" or "up to", no @, no ZIP code. Nobody is ever
@-tagged.

**How it starts.** While the switch is on and any lower-48 clock reads 4 to 6:30 PM, the storm watch
(`.github/scripts/storm-start.sh`) reads the predictions file every 10 minutes. With one district
at 50% or more for tomorrow it dispatches social-post with `kind=chance`: at most every 80 minutes,
never while a social-post run is active, and after a storm run when both are due. A chance run
(named "social-post chance") never holds a storm run. The render holds no secret and cannot see
what was posted, so `social render --chance` makes up to three stories of different states, each
with its card (`chance-1.json`, `snow-chance-1.png` and so on, the best first). The post job takes
the first one nothing holds back.

**What the post job checks again** before the claim: the site is open, the switch is on, chances and
closings are LIVE, the card is the story's with its own alt text, the area's clock is before 7 PM,
the day is no likely day off, and both files are still current. The clock, the day and the files are
checked once more right before the post goes to X, and a run that is late by then drops its claim.

**Once and only once.** A story's slot is `chance-<school day>-<s, m or d><code>-<FIPS>`, used once
ever, so a place never gets a second chance post for one day, whatever the number does later. At
most **2 for one school day** in the country (`store.MAX_CHANCE_PER_DAY`; the row's `day` is the
school day, since an evening in the West is already the next UTC day), never two for one state,
none for a state with an evening closings report for that day, and 30 minutes after any
storm report or chance post. A chance post never holds a storm report back. X answering 403, or
a text the check refuses, skips the slot, says so in the owner's issue (for a 403) and ends that
school day's chance posts; nothing else is held. A slot still `claimed`, whose run could not say
what became of its post, ends them too. One a state and the 30 minutes hold because the workflow
runs one post job at a time (its `social-post` concurrency group).

A post that turns out wrong is not deleted or corrected by the machine, and there is no "we were
right" post either.

## Caps (in code, tested)

- At most **1 post a run**, **3 queued or Haiku posts a UTC day** (the D1 claim that starts
  a post holds the cap, so two runs cannot both pass it; `store.MAX_POSTS_PER_DAY`), and
  apart from them **4 storm reports a UTC day**, **2 a part** (the evening before, or the
  morning; a morning's third only about much bigger closings, `post.outgrows`) and **30 minutes** between two (`store.MAX_STORM_PER_DAY`,
  `store.MAX_STORM_PER_PART`, `post.STORM_GAP`; the claim counts each family on its own),
  **2 chance posts for one school day** (`store.MAX_CHANCE_PER_DAY`, "Chance posts"), and
  **3 Haiku tries a UTC day**, at least **3 hours** after the last post
  (`post.MAX_HAIKU_PER_DAY`, `post.QUIET`; each try's record and its post's slot are named
  `<day>#<n>`, so a post goes at most once). The spacing is 3 hours, not the 4 the first
  plan named, by the lead's choice: the 13:07 and 17:37 runs are 4.5 hours apart, and with 4
  hours a morning run GitHub starts more than 30 minutes late would leave the noon run no
  Haiku post; with 3 hours it may start up to 90 minutes late. Each try of a day states a
  different model fact (`rules.model_fact_for`), and a draft that says the same as any post
  claimed in the last 14 days, queued or Haiku, or as a post still in the queue, is dropped
  as a failed try with no call to X: every post's mark (`post.draft_mark`, its words with case
  and punctuation aside) is kept in the `social_marks` table just before its claim, since a
  posted queue file may later be removed, and X refuses a duplicate with a 403 that would hold all
  posting.
- At most **4 Haiku calls a run** (write, check, and one more try of each), each capped at
  **1,024 output tokens**, effort `low`, and no SDK retries, and **3 Haiku tries a UTC day**
  (each try's D1 row is made before its first call), so at most 12 calls a day. Each whole answer
  is over in **60 seconds**, one that comes a byte at a time too (`writer.ANSWER_SECONDS`): past it
  the call failed, as when nobody answers, so the run's second attempt may still write the post, and
  if that fails too there is no post from this try. An answer that says
  the key, the model id or the request is wrong (HTTP 400, 401, 403, 404) stops at once and
  the run ends red. A day's Haiku cost is a fraction of a cent.
- While posting is stopped (the refused token, or a post X refused for good, below), a run
  stops before anything else: no Haiku call, no claim, no refresh, no change to the issue.
  The stop holds even when the database could not record it (the open token issue carries
  the chain's version, and the run that could not record it ends red), and a hold whose
  issue could not be opened stays until its issue is opened and closed.
- A post X refuses twice in a row with the same 4xx (not a 429, not one that holds posting)
  is skipped for good, with an issue, **X posting: a post was skipped**; the other posts go
  on, and a skipped post counts toward no cap. A 429 or a 5xx is never counted.
- Each run logs every Haiku call's output tokens. When both drafts of a try run out at the
  1,024-token cap (Haiku 5.5 thinks first, and its thinking counts), the run ends red with a
  warning: the cap, not the draft, cost that try's post (a later run that day may try again,
  up to 3 tries a day).
- X bills each post on the owner's prepaid credits. Keep the balance small and auto-recharge
  off: the most anything can ever spend is that balance.
- The spending limits are the owner's to set (nothing here can set them): in the X developer
  console, a spend cap (or a small prepaid balance with auto-recharge off) for the app; in
  the Anthropic console, a monthly spend limit on the dedicated key.

## Checks every post passes

`pipeline/snowlight/social/rules.py`, before anything is sent:

- in the owner's voice (Oct 27, 2026): first person, casual and warm, one hook (something I
  built, a question to the reader, what the map shows) and one ask toward the waitlist, about
  100 to 220 characters (Haiku is told so; the hard cap is below);
- at most 270 characters as X counts them; no URL, domain or @mention (the link is in the
  bio); at most one hashtag and one emoji; no `!!` and no em dash (a hook post: the site's
  own domain, two emoji, one hashtag of the list and one `!`; above);
- a closed vocabulary (not for a hook post): every word is a word of the facts file (a fact's text, terms or
  excepted phrases), of the picture's description, of the commit subjects Haiku was shown,
  a small word ("the", "and", "it") or one of the plain words of my voice in
  `rules.VOICE_WORDS` ("dev log", "built", "fixed", "spent", "night", "join", "link",
  "bio", "stayed up late", "wiring", "question", "usually call", "alone"), in any plural,
  past or -ing form; a hashtag only from `rules.HASHTAGS`. So no post
  can name or describe anything the facts do not ("SDCalc", "influencers", "online",
  "industry-leading", "gold standard"), claim accuracy in new words ("results",
  "confident"), invent a feature, a hire, a partner or a user ("iPhone", "hired",
  "partnered", "a bunch of you"), or give a level or a place ("could close", "the
  Rockies"). Haiku is told the same list. The other checks below still hold for the words
  the facts do give;
- it names a LIVE model fact, and a Haiku post the day's (above);
- no banned words: hype ("most accurate", "revolutionary", "AI-powered", "guaranteed",
  "never wrong", "better than"), other calculators or sites by name, "SDC", "formula",
  "reconstruction", station call letters;
- hype and comparisons as whole words: "best", "only", "unlike", "vs", "precise",
  "perfect", "spot on", "number one", "other apps", "others", "AI"; and every comparison
  with, or description of, anyone else (above);
- "you can now", "check your school", "see your district", "find it on", "available now"
  and the like only of the waitlist or worded as coming: nobody can open the map before
  launch;
- no accuracy claim, with or without a number ("always right", "called most snow days
  right", "hit rate", "reliable", "correct", "track record", "rarely wrong", "proven", "it
  works", "held up", "scored well", "precision", "count on", "science-backed"), nothing the
  facts do not say of the product or its maker ("download", "the Snowlight app", "free",
  "schools use", "trusted by", "love", "we", "our team", "investors", "backed by", "daily
  emails", "never shared", "growing"), no hype words ("huge", "massive"), no school, district
  or person by name ("... Public Schools", "Lincoln High's", "... ISD", "my friend Jake"), no
  state the picture's description does not name, and no run-together word of letters and
  digits the facts do not hold ("v3");
- every number, in digits or in words ("fifty", "twenty-four", "first"), is in
  `social/facts.md` in the same form and used as the facts use it: a word near it is near it
  in the facts too, the word right after it (its noun) is among the facts' first three after
  it, and a number in digits shares a word before it in its sentence with the facts' own
  sentence ("the reader runs 24/7" passes, "24 schools" does not, nor "11 states" from "11
  past winters", "661 snow days" from "661 real past private school days", or "the reader
  checks 118,211 schools" from "the directory holds 118,211 schools"). A number from the
  picture's description is never written in a post: the card carries every count, time and
  chance, labeled;
- "tomorrow", "next week", a weekday or a month only as the facts or the picture's
  description use them; never a launch date;
- each TESTING or COMING thing a post names (by its terms, such as "closings", "closed",
  "alerts", "text", "the map", "search") is said to be testing or coming by a word said of
  it, in its own clause only (commas, semicolons, colons, dashes, "but" and "and I" part
  clauses): next to it, or as near to it as to anything else not live in that clause, with
  any other thing between them only as an item of one list or a place phrase ("phone alerts
  and closings are coming", "closings on the map start this winter"), never across a verb
  ("closed schools glow and phone alerts are coming" is refused); or as a clause of its own
  holding nothing but the not-live words right after ("Every school closing on one map,
  coming this winter"); or, for a TESTING thing only, as "testing it" or "testing them"
  later in the sentence ("and I will keep polishing it" covers nothing). A word about one
  thing never covers another ("Phone alerts are coming; closed schools glow" is refused for
  the glow), "more coming" covers nothing, a COMING thing is only "coming" (never "in
  testing"), and "practice" covers only a fact whose text speaks of practice mode (none
  does now).
  "Already", "works", "is on", "turned on" or "ends" next to such a thing refuses it
  outright. A sentence that names one holds no live claim ("is live", "shows up", "ships",
  "works for everyone", "public now") and no end of testing ("no longer", "done testing",
  "practice is over", "left testing", "graduated from testing", "out of beta"); a live claim
  that names no LIVE fact ("Snowlight is live") is refused too. "You can ..." is said only
  of the waitlist or as what people will do ("at launch you can search"): a testing word
  never covers it ("you can search by ZIP code while I keep testing" is refused);
- while chances are TESTING, no chance in other words either: "a coin flip", "near
  certain", "probably", "likely", "could", "might", "looking", "expects", "watching", "per
  the model" near a closing word, or "up", "down" or "hot" near "chance"; and never a place's
  chance ("Denver's chance");
- no more email than the waitlist fact gives (one email at launch): never "emails" or "an
  email every morning";
- a picture that is not current (a library card, or a fresh one of a stale closings file) is
  never called current: no "now", "today", "tonight", "currently", "as of", "just",
  "fresh", "latest" or clock time;
- a waitlist post, and any post that names the waitlist, says "link in my bio".

A Haiku post also goes past a second Haiku call that checks it against the facts and
answers `{ok, problems}`. Either check failing gives one more try with the problems shown;
a second failure means no post from that try (the run log says why); the failed try counts
as one of the day's three, and a later run that day may try again. A queued post that fails the checks is never sent and
turns the run red.

## The facts file

`social/facts.md` is the only source of what a post may say. One fact a line, tagged
**LIVE** (true and running now; `| private` when it shows only behind the lock until
launch), **TESTING** (built, but behind the lock or switched off) or **COMING** (not on yet),
with the words that name it (`| terms: ...`) and the
phrases that hold one of those words but name another fact (`| except: ...`, such as
"closings reader", the LIVE reader, for the COMING closings on the map). Keep it current:
when something ships, move its fact to LIVE in the same change. Nothing private goes in
it. Every number in the model section comes from docs/predict.md and the committed model
file, and a test checks them against both. A term is a word or phrase, never a bare number
(a term "2,388" would split at its comma). A line printed on a card (the C card's headlines,
the A card's "A real model, not a guess", the B card's "Building Snowlight") must be words
of a LIVE fact; a test holds the templates and the headline library to it, and a library
card's line is kept in its JSON (`tagline`): when that line leaves the facts file (it must
stay words of a LIVE fact, or the whole text of a COMING one), the run stops red until the
library is made again with `snowlight social render --fallback`.

## The picture: a fresh card at post time

The workflow's **render** job makes every post's picture fresh (`snowlight social render`,
`render.py`). It runs on its own machine with no secret, no environment and read-only
repository access, and writes no cache, because its browser reads the live site and a third
party's map tiles; the secrets live only in the post job, which runs no browser. The browser
reaches only snowlightmap.com, viaate.github.io (the live files) and tiles.openfreemap.org:
every other request is aborted and its host said in the log, every WebSocket gets a
stand-in that reaches no server (the site opens none), and WebRTC is kept off direct UDP. It runs in Chromium's own
sandbox (the job first allows the unprivileged user namespaces that sandbox needs on Ubuntu
24.04); if the runner still cannot start it, the log says so in a warning and the browser
runs without it, still reaching only those hosts. The card pages it lays out next reach no
network at all:

1. Headless Chromium (installed in the job) reads the site's lock check from its own page, if
   it has one, and unlocks it in that browser only (never printed); since go-live the page has
   none and the map shows as it does for every visitor. Signed out, it opens the map at a view
   where the site reads the school directory and `live/closings.json`, and keeps their bytes.
   It keeps `predictions/latest.json` too, always: the page's own read of it when it made
   one, else read from the same live root. The site lights each school with its row on the
   school's MAP DAY (`web/src/data/map-day.ts`, docs/live.md "What the page lights"): its own
   today until 3:30 PM on its district's clock (a private school's own), its tomorrow from
   then until midnight there. The clocks are the file's time zones, so the render reads them
   from it, serves the page those same bytes, and counts what the page lights; a file the
   page's own check refuses (`parsePredictions`: its time, its days, a district's forecasts,
   the private schools' rows and outlooks) gives the count no zones either
   (`picture.school_zones`); without the
   file (a 404) the page, and the count, light a school in the contiguous US only while every
   contiguous clock is on the same day (about 08:00 to 20:30 UTC) and one elsewhere not at
   all. The file's chances go to the picture only while the facts file marks chances LIVE.
2. `picture.py` picks the view from those files: the busiest picture-sized area of lit
   schools when closings light any, each on its own map day (`picture.map_day`,
   `picture.lit_schools`), zoomed closer (up to zoom 9.5) while every lit
   school of it still fits the middle of the picture and the picture still holds at least 400
   of the directory's schools, so a few lit schools sit among the specks of the towns around
   them instead of a dot in a dark country; else, only while chances are LIVE, the district
   with the highest chance of no school (at least 10%), framed by its schools on the left;
   else a region's city lights: one of a short list of populous windows (the Northeast
   corridor, the Great Lakes, the Mid-Atlantic, the Texas triangle, the Front Range, the
   Pacific Northwest, Southern California: `picture.REGIONS`), at a zoom where the site draws
   every school as a faint speck, rotated by the run's slot so each of a day's posts opens on
   a different place; the render checks the page drew specks in view and tries the next
   region (two a try) when it drew none; any other failure (the map did not settle, the
   browser timed out) ends the attempt; only when every region tried drew no specks, the dark
   national map (the site draws no school specks at that zoom, so alone
   it reads as an empty black map; the words never say "night": the map is dark at any hour).
   It writes the description (time with its zone, place by state, counts, chance) and the
   same facts as fields. The count's day is the lit rows' own: "for November 13", or, in the
   hours some lit schools' clocks are past 3:30 PM and others not, "for November 12 or 13,
   each school's own day on its clock". A place is "mostly" its states only when they hold more than half of
   the schools counted (a second state only with at least 15%), and "in" them when they hold
   every lit school in view (one lit school is "1 school glows ... in Nevada", and the C stamp
   says "In Nevada"); lit private schools, whose ids
   name no state, are placed by the view ("in a view over New Mexico"). Nothing is
   said about closings when the closings file was a 404, and neither when it
   is older than 20 minutes: a stopped reader's empty file is no sign that nothing is
   closed, so that picture is not current and the post may not call it so. A chance is shown
   only from a predictions file at most 90 minutes old, and only for the next school day not
   yet under way anywhere: the first of the file's days not under way in any of its
   districts, each on its own clock (7:30 AM there, or its buses where they run before that).
   So no district is left out of the day by its clock: at the 7:07 AM Central morning run,
   with 7:30 AM past in the east, the card names tomorrow, as every Eastern panel does, and
   at 11:27 AM Central on a Monday it names Tuesday. Then each district counts by its own
   panel's rule: only where that day is not under way on its own clock and not decided by
   every one of its schools in the closings file read, so a spent chance is never named as
   current. A district left out (decided, or with no clock the page knows) is never compared
   over: while one holding a forecast for the day is left out, the description, the alt text
   and every card say the chance of the districts still giving one, by count ("the highest
   of the 2 districts that still give a chance for that day", "at most 1% in each of 10,812
   districts still giving one"), never of "any" or "every" district. A district is pictured
   only when none of its schools decided the day and no earlier day still gives it a chance,
   so its own panel headlines the day the card names; else the national line gives the number
   alone. With closings not LIVE the file is not read, and the page pictured is served none:
   a district that decided the day is then counted as its panel shows it, with its chance. The
   scheduled runs never meet this for today (7:07 AM Central names tomorrow); a run started by
   hand before 7:30 AM Eastern can. No district is named.
3. It opens that view served exactly those files, hides every piece of the site's interface
   with a style in that page only, waits until the map is at rest (twice), then up to 10
   seconds more until the map lights as many schools as the description counts (the page may
   relight by the file's zones once it reads them, after the map has settled:
   `render.RELIGHT_MS`), checks that the map lit that many at the zoom asked, and takes a
   1600 x 900 picture of the map alone.
   A storm report's picture is framed on the story's own schools instead
   (`picture.story_view`): they fill the part of the card its stamp leaves free, at zoom 5 to
   11.5, so a district fills it, a metro fits in it and a state's report shows the whole
   state, or the part most of its closings are in. In a story of 40 schools or more the
   farthest, at most a tenth, are left out of the framing when that brings the rest clearly
   closer. A smaller story shows every one of its schools, because a reader counts the lights
   against the number; a card whose picture misses one is refused. A place with fewer than 25
   schools in view steps back, to zoom 9.5 at most. The render checks the map opened at the
   center asked.
4. `cards.py` lays the Snowlight card over it for each kind of post (`dev-log`, `waitlist`)
   from three templates in `pipeline/snowlight/social/cards/` (the site's Geist fonts, OFL):
   **C stamp** first for every picture (the owner's pick: a short headline, the place, time
   and one badge small in a top corner, the map filling the card), **A broadcast** where C
   does not fit, **B framed** (the map whole in a frame, the words beside it) only where
   neither fits. A style fits
   when its words, stamp and logo darken no lit school's centre (every lit school in view is
   measured where the picture puts it, one by one) and at most 3% of the map's lit-school
   pixels (the halos' edges); the order is C, A, B for every picture. The A card's model
   line (and C's headline) is checked against the run's facts file when the
   card is laid: if the lead rewords or demotes the `model` fact, A no longer fits and the
   card takes another style. On a closings picture the A card's status counts say "in this
   view", like C's and B's. A closings map whose lit schools make fewer than 200 lit-school
   pixels (a few schools glow, each a dot) gets a light ring round each lit spot on the C card
   (`cards.RING_UNDER`; spots within 24 pixels share one ring), so a scroller finds them: the
   ring is light on the dark map, never over a lit school's centre, and darkens no lit pixel.
   A calm region card over a stale closings file (the reader stopped) gives its date only, no
   clock, so it never reads as "nothing closed at 7:07". When no style fits, no fresh card is made and the post goes with
   the library's dated card. The log says which style and why. Every word, number, place and time on
   the card comes from the picture's facts, never from Haiku: counts in the picture say "in
   this view", the country's total says "across the US", the chance is a number on the card
   (the map draws none). The alt text is built from the same facts and set on the image.

   A storm report's card (`storm-1.png` and so on) is the C stamp alone, with the report's own
   words and number: the place, the count and the status big, a district's name, the other statuses
   with their marks, then the day and the time ("Wed, Dec 23 · 6:40 AM ET"; an evening's
   "Tomorrow (Thu, Dec 24)" and "As of 8:05 PM ET, Wed, Dec 23"). The site draws a lit school
   a few pixels wide, too small on a phone's timeline, so the card draws a brighter light in
   the same color over each school the story counts (`picture.Seen.marks`); schools it does
   not count keep the map's own small glow. The alt text names only the statuses that glow
   in the picture (far schools may lie outside it). The stamp takes the corner that covers fewer of
   the story's schools, on a shade dark enough that no town's name shows through its words.
   At most a tenth of the schools (the far ones the picture was not framed on) may be under
   it; under 40 schools none may be, nor may the stamp's or the logo's shade dim one.

   A chance post's card (`snow-chance-1.png` to `-3.png`) is the same stamp over a picture framed
   the same way (`picture.chance_picture`): the place, the chance big, "chance of a snow day",
   "Tomorrow (Thu, Jan 7)" and "Our estimate at 5:10 PM ET". The map draws no chances, so the card
   draws every school of the story as a soft light, brighter where its chance is higher
   (`strength` in `cards/c/card.html`), with a row of two lights that says so; where all of them
   share one chance (one district's schools do) there is no such row. Where lights meet the
   brighter one shows, never their sum. A school that already announced is the closings card's own
   light with its white center, over the soft ones, but the glow of many together never gets
   stronger than a 60% chance's light: a city that has closed next to the story is blue with
   white centers, not one white spot. The town names a light would hide are written again last of
   all, in white, in the map's own letters. From zoom 9 in, where the site draws every school as a
   white mark, the marks are off and the schools outside the story are small gray dots; a name one
   of them stands on is written again too, in the map's own gray. There is no
   picture, so no post, while a school in view is still lit for another day
   (`picture.NoPictureError`: today's closings are never on tomorrow's card), nor for Alaska and
   Hawaii, which the site opens no such view of.

5. The last step prints the cards and `picture.json` (a storm or chance run's stories, each with
   its picture's note, instead) as base64 lines of the render job's own log (`relay.py`), with
   their SHA-256 as the job's output. The post job reads that log
   with its `GITHUB_TOKEN` (`actions: read`), checks the lines' order, size and digest, and
   writes only the known files (`relay.FILES`). `picture.json` lists no school's place, so it
   stays small however many schools a storm closes; a file over its size stays behind, and the
   log says which. Anything wrong: the post goes with the library card, and a storm report or a
   chance post does not go.

A try that fails gets one more. When the map fails twice, or a card fails twice, that post
goes with the library's newest card for its style: `social/images/<id>.png` and `.json`,
real cards made the same way with `snowlight social render --fallback` (now C cards over the
Northeast corridor's city lights from Oct 27, 2026, made with `--view` and a local live folder
holding no closings file, so neither card nor description says anything of closings; never
the bare national map), dated on their face
("From Oct 26, 2026", never a clock, "now" or "live"), each with what it shows, its day and
alt text. A post never calls an older card current.

## The X token

The app uses OAuth 2.0 user tokens: an access token lasts about 2 hours and the refresh
token changes every time it is used. Each run that posts:

1. takes a lease on the token row in the D1 database `snowlight-live-state` (one run at a
   time can spend the token; the job's concurrency group also keeps one run at a time);
2. refreshes with the stored refresh token, or starts the chain from its secret (below) when no
   token is stored yet or the secret is newer than the stored chain (the row keeps a keyed
   fingerprint of the secret the chain started from, so a newly pasted secret is noticed).
   The secret is the OAuth 1.0a pair `X_ACCESS_TOKEN` and `X_ACCESS_TOKEN_SECRET` when both
   are set: the run exchanges it once for an OAuth 2.0 token pair (`POST /2/oauth2/token`,
   grant `urn:ietf:params:oauth:grant-type:token-exchange`; for an app with Read and write
   permission X grants every write scope, `media.write` among them, and a refresh token),
   and never again for the same pair, since a new exchange ends the pair the one before
   gave. Otherwise it is `X_REFRESH_TOKEN` (X's console generator gives that token no
   `media.write`, so no image can go up with it). A refused exchange stops the chain like a
   refused refresh token; an exchange with no answer posts nothing and the next run
   exchanges again;
3. stores the new refresh token right away, sealed with AES-256-GCM under a key derived
   (HKDF-SHA256) from `X_CLIENT_SECRET` and bound to the row and its new version (an older
   sealed value written back does not open), with `UPDATE ... WHERE version = <read> AND
lease = <this run>`: the version goes up by one, and a run that lost the row stores nothing
   (the chain is then lost, and the run says so and opens the issue);
4. uploads the card (`POST /2/media/upload`, scope `media.write`), sets its alt text
   (`POST /2/media/metadata`; the post goes without it if X refuses) and posts
   (`POST /2/tweets`), recording the post id in D1.

The lease runs from when it is taken, and no refresh starts later than 6 minutes into the
Post step (whose timeout is 10), so a refresh and the store of its rotated token always
finish before the step can be killed.

If X refuses the refresh token, the stored token does not open, the rotated token cannot
be stored, or the token lacks a scope a post needs, the run opens one issue, **X posting
stopped: refresh token**, that says which, with the steps below, and records which secret
stopped. From then on every run stops before it picks anything while `X_REFRESH_TOKEN` is
still that secret: no Haiku call, no claim, no refresh, and the issue is left as it is. The
issue's body ends with a hidden line naming the stored chain's version when it stopped and
the first 12 hex characters of the keyed fingerprint of the refused secret (an HMAC under
`X_CLIENT_SECRET`: nothing that can be turned back into a token): if the database could not
record the stop, the run ends red, and every later run still stops while that issue is open,
the chain is at that version and `X_REFRESH_TOKEN` is still that secret, also when it was a
newly pasted secret that X refused too. When an earlier refresh got no answer (a timeout or
a 5xx), the row records it, and a later refusal of that token says in the issue that the
lost refresh most likely spent it; the owner's steps are the same. A 429 or another answer
that says X did not take the refresh records nothing: the next run simply tries again. A
GitHub answer that is not JSON (an error page) is one warning line, and the database
decides. Only an issue the workflow itself opened
(`github-actions[bot]`) is ever updated or closed: anyone can open an issue with that title
in a public repository, and the owner's steps never go into one a stranger wrote. When the
rotated token could not be stored, the run still posts the post it claimed with the fresh
access token, and ends red.

A run whose secret (`X_REFRESH_TOKEN`, or the `X_ACCESS_TOKEN` pair) is not the one that
stopped (the owner pasted a new one) starts from it: a run with a post sends it, and a scheduled run with nothing to post
refreshes once, so the new token is checked and the issue closes without waiting for a
post. The same refused secret is never tried again by itself.

### When X refuses a post (the owner)

When X refuses a post or its image upload for good (HTTP 401, 402 or 403: no credits, no
write permission, a duplicate), the run opens one issue, **X posting stopped: X refused the
post**, with X's status and what it means, and holds posting: every run stops before it
picks anything while that issue is open and the chain's secret (`X_REFRESH_TOKEN`, or the
`X_ACCESS_TOKEN` pair while both are set) is unchanged. Fix the cause (add credits; give
the app Read and write permission and set a new `X_ACCESS_TOKEN` pair; delete a duplicate's
queue file), then close the issue: the next run tries once more and opens it
again if X still refuses. A post that goes out closes it. The hold keeps the number of the
issue it opened: if GitHub would not open the issue, the hold stays (never lifted as if the
owner had closed it), every run tries to open it again and ends red, and nothing is sent
until it is opened and then closed.

Any other refusal of a post (a 400, a 413) drops the claim once, and a later run tries
again; a second refusal in a row with the same status skips that post for good (`skipped`
in `social_posts`, the count in `social_refusals`, where each run counts once even when its
answer was lost and the count was sent again) and opens **X posting: a post was
skipped**: fix the file and give it a new id, or delete it, then close the issue. A 429 or a
5xx is never counted.

### When the issue opens (the owner)

1. X developer console > the app of @SnowlightMap > **Keys and tokens** (permission **Read
   and write**) > OAuth 1.0 Keys > Access Token (for @SnowlightMap) > **Generate**.
2. GitHub > Settings > Environments > **x-posting**: set `X_ACCESS_TOKEN` to the Access Token
   and `X_ACCESS_TOKEN_SECRET` to the Access Token Secret, save. (Pasting a new
   `X_REFRESH_TOKEN` instead works only while the pair is not set, and X's console gives that
   token no `media.write`.)
3. Done: the next scheduled run (13:07, 17:37 or 00:41 UTC), or a push to `social/queue/`, starts
   from it and closes the issue once it works with every scope.

### A claim a stopped run left

A run claims a post's slot in D1 before it sends anything. If the run stops mid-send (a
timeout, a cancelled job), the slot stays `claimed`: it may or may not be on the account,
so it is never sent again by itself, and every run warns: "queue:NNNN was claimed by run
... and never finished". Check @SnowlightMap. If the post is not there and should go,
delete the row (Cloudflare dashboard > D1 > `snowlight-live-state` > Console:
`DELETE FROM social_posts WHERE slot = 'queue:NNNN' AND state = 'claimed'`); the next run
posts it. When a run posted but could not record it (it asks D1 three times), its log says
"queue:NNNN is posted as <post id>, but its record stays claimed": mark it posted
(`UPDATE social_posts SET state = 'posted', post_id = '<post id>' WHERE slot = 'queue:NNNN'`).

### When X's answer does not confirm a post (the owner)

Only an HTTP 201 whose answer holds the post's id records a post. When the post request went
to X and no such answer came (no answer at all, a 5xx, or any other 2xx: a 200, 202 or 204,
or a 201 without the id), X may have made the post, so it is never a refusal: the slot stays
`uncertain` in `social_posts` and no run sends it again by itself, the other posts go on, the
run ends red and it opens (or brings up to date) one issue, **X posting: check whether a
post went out**. Check @SnowlightMap. If the post is there, record it
(`UPDATE social_posts SET state = 'posted', post_id = '<its id>' WHERE slot = 'queue:NNNN'`);
if it is not and should go, delete its row
(`DELETE FROM social_posts WHERE slot = 'queue:NNNN' AND state = 'uncertain'`) and the next
run posts it. Then close the issue. Every such post:
`SELECT slot, claimed_at FROM social_posts WHERE state = 'uncertain'`.

### Never drop the posts table

`social_posts` in D1 is the only record of what was posted. If it is dropped or the database
is made again, every file still in `social/queue/` posts again. Never drop it, and remove a
queued file from `social/queue/` once it is posted.

## Accounts of districts (for posts sent by hand only)

`pipeline/config/x-accounts.json` says which X account belongs to which school district: the 1,500
biggest districts of 35 snow states, each by its NCES id with the page the account was read from
and the day. It is for posts the owner sends by hand: the post page (`snowlightmap.com/post`, docs/accounts.md)
shows the account of a district its words name, to copy. That page loads its own small file,
`web/src/post/x-accounts.json`, with only the sure accounts of districts that did not leave X.

**The automatic posts never use it.** X's developer guidelines
(docs.x.com/developer-guidelines) say "No unsolicited @mentions". The checks of every kind of post
refuse an `@`, and `tests/social/test_x_accounts_kept_out.py` fails if anything under
`pipeline/snowlight/social` or a workflow names the file or loads its reader.

In a row:

- `page` and `read`: the address the page came from, and the day it was asked.
- `found`: `one` account, `several`, `none`, `broken` (a link to X that opens no account),
  `refused` (the site or its robots.txt says no) or `unreached` (no page came back, or no address
  is known).
- `x`: the account as the page writes it. One that belongs to a person, one school or a team is
  left out.
- `sure`: the page shows it as the district's own. `checked` says how: by the `rule` (the page's
  only account, in its header, footer or social links, with the district's name, web address,
  initials or number in it and no word of a role or a person) or by `hand` (somebody looked at the
  page).
- `wikidata`: the account Wikidata has, for a person to look at. It alone never makes a row sure:
  many are old, and a few were a team's, one school's or the account of a district of the same name
  in another state (those seen so far are taken out, and nobody checked the rest).

`left_x` names the districts that said they stopped using X, with the day of the news and its
address. The account of one that left never goes to the post page, even if its site still links to
it. Add one there when you see it.

**To run it again** (once a year, in the fall; nothing schedules it), from `pipeline/`:

```sh
python -m snowlight.sources.xaccounts read --work /tmp/homepages   # asks each page, about 25 minutes
python -m snowlight.sources.xaccounts pick --work /tmp/homepages   # rewrites the list
python -m snowlight.sources.xaccounts page                         # writes the post page's file
```

`read` asks with the pipeline's own User-Agent, reads robots.txt first and obeys it, leaves 5
seconds between two requests to a host, asks 6 hosts at once at most and no address twice, and
leaves a refusal alone. It never asks a host of Finalsite, which refuses us nearly everywhere, and
never asks X. Stopped halfway, it goes on where it was.

`pick` prints every page the rule is not sure of, with where each link stands. Look at those, and
for one that is the district's own write `"x"` as the page has it, `"sure": true` and
`"checked": "hand"` in its row; for one that is not, take `x` out and write `"checked": "hand"`.
The next run keeps a verdict made by hand for as long as the page still has that account, and keeps
a sure account whose page did not answer this time, which `pick` says. Read the sure rows once
more: an address can pass to somebody else, so the page must be the district's. A wrong `page` is
corrected in its row, and `read` then asks the new one alone.

Then run `page`, and `pytest tests/stations/test_x_accounts_file.py`. Delete the folder of pages
after.

## Secrets (the owner adds them; never paste them anywhere else)

| Secret                                              | Where                      | What for                                                         |
| --------------------------------------------------- | -------------------------- | ---------------------------------------------------------------- |
| `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_REFRESH_TOKEN` | environment `x-posting`    | the X app and the first refresh token                            |
| `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`           | environment `x-posting`    | the account's OAuth 1.0a pair, exchanged once to start the chain |
| `ANTHROPIC_API_KEY`                                 | environment `x-posting`    | Haiku's posts (a dedicated key with a monthly spend limit)       |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`     | repository (already there) | the D1 store                                                     |

The `x-posting` environment must be limited to the default branch, and only the owner can
set that (it has not been checked from here): GitHub > Settings > Environments >
**x-posting** > Deployment branches and tags > **Selected branches and tags** > add
`claude/keen-faraday-oy7yqw` only. Without it, a workflow pushed on any other branch of this
repository could name the environment and read the X secrets.

The Cloudflare token is a repository secret, so any workflow on any branch could rewrite the
`social_*` rows (it cannot open the sealed token, whose key comes from `X_CLIENT_SECRET`,
and an older sealed value written back does not open, but it could break the chain: the
run then opens the issue). If the owner wants that closed too: make a Cloudflare token
with D1 edit rights only, add it as `CLOUDFLARE_API_TOKEN` (with `CLOUDFLARE_ACCOUNT_ID`) as
**environment** secrets of `x-posting`; the job then uses those over the repository ones.
The poster sends the Cloudflare token to `https://api.cloudflare.com` only: no setting, in
the environment or anywhere else, points it at another host.

Nothing a fork or a pull request can start runs the workflow: it has no `pull_request` or
`pull_request_target` trigger, and its `workflow_dispatch` (people with write access, and
the storm watch in live-read.yml) posts a storm report, a chance post or one queued post, never a
Haiku post. It checks the branch again in its first step, gives the secrets to the
post step alone, masks every token it derives, prints every line as one plain line that
no outside text (Haiku's answers, an error) can turn into a workflow command, writes nothing
to files, artifacts, caches or the step summary, pins its two actions by full commit SHA
and `uv` by version, and runs the browser in a job of its own. Its `log-check` job reads the
post job's own log, also of a post job that was cancelled or timed out after it started,
and fails on any secret-shaped value or a command that stops masking (a post job cancelled
before it started has no log, which it says). If a key ever leaks,
regenerate it in the X or Anthropic console and paste the new one.

## What the log shows

One line per step: what was picked and why, the token version stored, the post id and its
URL, the posted text. Never a token, a key, or an answer's body.
