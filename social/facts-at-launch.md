# Snowlight facts for posts on @SnowlightMap, once the site is open

AT_LAUNCH: the unlock commit (the one that takes the lock out of web/index.html) puts this
file in place of social/facts.md, word for word (docs/social.md, "At the unlock"). Until
then the queued posts marked `"when": "live"` are checked against it
(pipeline/tests/social/test_rules_real.py), and it keeps every other fact of facts.md as
it is (a test checks that too).

QUEUE_POSTS = off

The line above switches the queued posts (`social/queue/`: dev logs, polls and the other posts
written ahead). While it says `off`, none of them goes out and only the storm reports and the
chance posts do (docs/social.md, "Closings and chances only").

HAIKU_POSTS = off

The line above switches the posts Claude Haiku writes, up to three a day (docs/social.md,
"The Haiku writer's switch"). While it says `off`, only the queued posts the lead wrote and checked go
out, and no run calls Anthropic, even with ANTHROPIC_API_KEY set. The lead sets it to `on`
once the checks on Haiku's drafts have passed one more review round.

STORM_POSTS = on

The line above switches the storm reports (docs/social.md, "Storm reports (after the unlock)"):
while the site is open, a run the closings reader starts posts one of the day's biggest closings
stories, its numbers from the live files. They stay dormant while the site is locked, whatever
this line says. Set it to `off` to stop them alone.

CHANCE_POSTS = on

The line above switches the chance posts (docs/social.md, "Chance posts"): on the afternoon
before a school day, the areas whose schools stand at a 50% chance or more of a snow day, every
number from the live files. While it says `off`, no run is started for them and none posts.

The only things a queued or Haiku post may state (docs/social.md). Public facts only:
nothing private, no names of people, schools, districts or stations. Storm reports and chance
posts are not written from this list: their fixed templates name public school districts, and
never a school or a person. Each line is one fact:
`- [STATUS] id: text | terms: words that name it in a post`, optionally
`| except: phrases`: phrases that hold a term but name another fact.

- LIVE: true and running now.
- TESTING: built, but behind the lock or switched off; a post must say so.
- COMING: not built or not on yet; a post must say it is coming.
- `| private` after a LIVE fact: real and running, but shown only behind the lock (and on the
  cards posted here) until launch; a post never calls it live, public or there for everyone.

The lead keeps this file current: when something ships, move its fact to LIVE in the same
change that ships it.

The `chances` fact is the switch for chance numbers (docs/social.md, "Chances while the site is
locked"): while it is TESTING, no post, card, alt text or picture description gives any
chance, and the picture is never a district's chance. When the owner unlocks the site, mark it
LIVE (and give its numbers here, if any) and chance cards come back with no code change.

## The prediction model

Model first (docs/social.md): every post states one LIVE fact below whose id starts with
`model`, in plain words, so people know Snowlight's chances come from a real prediction model
trained on real closing records. Every number here is from docs/predict.md and the committed
model file (`pipeline/data/predict/model.json.gz`). No accuracy number is ever posted: the
past records lean toward big storm days, so a score on them would not be a fair one.

- [LIVE] model: Snowlight's chances come from a prediction model trained on real closing records, not a guess: a real model, not a guess, built on real past school days, where what happened that day is on record. It is a snow day model, not a guess: a real snow day model. | terms: prediction model, snow day model, real prediction model, statistical model, model, not a guess, aren't a guess, isn't a guess, built on real closing records, real closing records
- [LIVE] model-days: The district model is trained on 2,388 real past school days with a known outcome, each one district on one day, from the records of 11 past winters: 1,547 with no school, 109 with a delayed start and 732 open. | terms: trained on, known outcome, known outcomes, past school days
- [LIVE] model-private: Private schools get their own chance from the same kind of model, trained on 661 real past private school days with a known outcome; on an alert day they take the level for a district that gets their county's usual number of those alerts. | terms: private school days, their own chance
- [LIVE] model-places: On a day with no winter advisory and no winter, cold, hurricane or tropical storm warning, other than the school day after a winter closing, the model uses a district's own recorded days where it has enough of them, and leans on the records of its nearby districts, county, state, region and the whole country where it has fewer. On a day with one, the chance starts from one level for winter advisories, one for winter, hurricane and tropical storm warnings and one for cold warnings; Missouri, Ohio and North Dakota have some starts of their own. What the district itself did on past alert days, set beside the districts near it, moves the start. So does how often the district gets those alerts, except where the start is one of those three states' own: a district that gets many advisories closes on a smaller share of them. | terms: own record, own recorded days, recorded days, nearby districts, whole country
- [LIVE] model-alerts: The model sorts each school day by the National Weather Service winter alerts over the district, such as a winter weather advisory, a winter storm warning, an ice storm warning or a blizzard warning, or none, and the chance moves when those alerts change. | terms: weather service, winter alert, winter alerts, winter storm warning, advisory, blizzard warning, ice storm warning
- [LIVE] model-forecast: On a winter advisory day, or a winter storm, ice storm or lake effect snow warning day, the weather service's forecast for the school morning moves a district's chance up or down from its alert's level, within limits, from the first chance shown for the day: more snow than the district usually gets on such days raises it and less lowers it, the same inches count for more where snow is rare, and ice and bitter cold at the bus stop only ever raise it. A blizzard warning day keeps its alert's level. | terms: forecast, forecasts, forecasted, how much snow, inches, usual snow, snow is rare, bus stop
- [LIVE] model-forecast-history: The forecast part of the model is fitted to the weather service's past forecasts for the alert days of past winters, from a history of those forecasts I keep for the model. | terms: past forecasts, forecast history
- [LIVE] model-tested: I tested the model on past winters one winter at a time, each with a model built only from the winters before it, so it never got to peek at the answers for the days it was scored on. | terms: walk-forward, past winters, one winter at a time, never saw, peek at the answers
- [LIVE] model-refresh: The model works out a new set of chances about every 30 minutes, and sooner when the weather service changes its winter alerts. | terms: every 30 minutes, new set of chances
- [LIVE] model-learning: Several times a day, before it works out its chances, the model labels finished school days from what the reader found on the closing lists, so it can learn from them, and a refit takes over only when held-out days show it is no worse; it has not had enough storm days this winter to change anything yet, so by its refits the model is unchanged so far. Apart from that, once a storm from January 4, 2027 on is over, what a district did in it joins that district's own past days. | terms: learn from, labels finished school days, learning step, unchanged so far
- [LIVE] model-drill: A storm drill plays one made-up storm through the real prediction model hour by hour, and every change I push to the model runs it, so I can check what the model would show at each moment that matters. | terms: storm drill, drill, made-up storm
- [COMING] model-refit: A refit takes over the model only once it has had enough storm days and held-out days show it is no worse; that has not happened yet, so no refit has changed the model. | terms: learns, learning, relearn, relearns, retrain, retrains, retrained, retraining, refit, refits
- [TESTING] model-reasons: More reasons, like how many of the districts next door have canceled, are built into the model but switched off, as past winters did not show that they help. | terms: reasons, districts next door
- [TESTING] model-outlook: A night-before outlook, which would weigh the evening's alerts and forecasts for the next morning, is built and was tested on past winters; it did not make the chances better there, so it is switched off and no chance anyone sees uses it. | terms: night-before, night before, outlook, outlooks
- [LIVE] watches: When a winter storm watch or an extreme cold watch is out for a school day that has no winter alert yet, the school's panel says so; a watch does not change the chance, and a warning that follows can. | terms: watch, watches, winter storm watch, extreme cold watch, cold watch

## Facts

- [LIVE] founder: I am the founder building Snowlight, and I post what I build here.
- [LIVE] reader: The live closings reader runs 24/7, checking school closing lists every 5 minutes from 4 to 9 AM and 6 to 11 PM local time and during winter weather alerts, and every 30 minutes otherwise. | terms: closings reader, reader, closing lists
- [LIVE] directory: Snowlight's school directory holds 118,211 US K-12 schools in 18,227 districts, public and private. | terms: directory, school directory
- [LIVE] map: The map is open to everyone at snowlightmap.com, with no waitlist and no code: one near-black map of the US with every school on it, public and private. | terms: the map, map, the site, the app, website
- [LIVE] search: On the map you can search by school, city or ZIP code. | terms: search, zip code, zip codes
- [LIVE] chances: Every school day the model works out a chance of no school and a chance of a delayed start, today and tomorrow, for every public school district and every private school in the lower 48 states, and the map shows them to everyone. | terms: chance, chances, snow day chances, odds, prediction, predictions, delayed start
- [LIVE] closings: Real school closings and delays go into Snowlight within minutes of the reader finding them, and the map shows them to everyone. | terms: closings, closing, closed, closures, closure, closes, delays, delayed, school is closed, schools are closed, which schools | except: closings reader, closing lists, closing records, delayed start, delayed starts
- [LIVE] glow: Every school that is closed, delayed, remote or dismissing early for weather glows like city lights seen from space. | terms: glow, glows, glowing, lights up, light up, lit up, city lights
- [LIVE] evening: From 3:30 PM on each school's own clock, Snowlight shows that school's next day. | terms: own clock, next day
- [LIVE] later-days: Closings announced ahead for a later day show as quiet dashed rings up close, apart from the glow. | terms: later day, later days, dashed rings, announced ahead
- [LIVE] share-cards: A school's panel can make a Story or a Post picture of that school's day, ready to share, with the link. | terms: share card, share cards, post picture, story picture
- [LIVE] details: Beside a closing, a school's panel gives plain details in Snowlight's own words, like buses on snow routes or no breakfast. | terms: plain details, snow routes, no breakfast
- [LIVE] logo: Snowlight's logo is a snow crystal rising over a snowy hill the way the sun would. | terms: logo, snow crystal
- [COMING] aim: Every school closing in the US on the map, coming this winter. | terms: every school closing, every closing
- [TESTING] notifications: Notifications on your phone or computer when a saved school closes, starts late, goes remote or lets out early, or when its chance for tomorrow gets high; built, and I am still testing them, so no post here calls them on. | terms: notification, notifications, notify, notified, notifies, get notified, push alert, push alerts, phone alert, phone alerts, text alert, text alerts, alert you, alerts you, alerted, text, texts, phone
- [LIVE] launch: Snowlight is live: the map is open to everyone at snowlightmap.com. | terms: launch, launches, launched, is live, goes live, went live, live now
