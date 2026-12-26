# Report: real-words (the invite page and the words about the iPhone app)

**Commits** on `side/real-words`, on top of side/app-join 6ba8867 (looked at again just before the push: not moved):
- 83f2972 merges a714874 (one clash, in docs/live.md: both sides kept)
- 2a5cd73 the invite page, the words, the tests, the docs
- e82d43f two sentences set right after reading side/real-shared, and one line of style on the legal pages

**Runs** of e82d43f: CI https://github.com/viaate/jsalcards/actions/runs/51991198513 green, all jobs (web checks, web tests, perf, all e2e parts, api, pipeline, social, storm-drill). iOS words watch 51991198478 green. Preview 51991198499 skipped itself, as it should on a side branch. One push with checks used of three.

**Picture sheet** (changed parts only, phone width, light and dark): https://claude.ai/artifact/HE7Njcz89pSpguun757zcj . It is private to the account. It is not in the repo, because a file under `proof/` would start the Mac jobs once this is merged into side/app-join.

**All words here wait for the owner's yes.** Nothing is switched on.

## What there is now
- `/join/`: `web/join.html`, words in `web/src/copy-join.ts`, its own build (`npm run build:join`) and its own step in `preview.yml` after the site's build. It is live only once the lead merges. It reads only what stands after #, sends nothing, names no school, and its button opens `snowlight://join/CODE.SCHOOL` (C8). Without `VITE_APP_STORE_URL` it has no store link; with it, one shows by itself.
- `?app-privacy`, `?support`, `?privacy`, `?terms` say what alerts and friends keep, for how long, who carries it and how to end it.
- The admin log has words for `delete_friend` and `delete_friend_group`.
- `web/src/app/tests/support.test.ts` holds the numbers on the pages to `api/src`, `wrangler.toml` and the card's code, and turns red when a server table gains a column.
- docs/accounts.md, docs/notify.md and docs/getsnowlight.md say the same.

## Proven, and how
- Copy lint 342 of 342 on the final words. Its rules are untouched; it now also reads the new page and its words.
- Site tests: 247 files, 5,265 passed, 13 skipped (they skip themselves). That was before the last commit; after it I ran the 74 tests of these pages again, all passed, and CI ran the rest.
- Browser tests here: join, legal and get 74 passed; the size budgets 4 passed, 4 skipped by themselves. The /join/ tests cover a good link, a cut-off one, none, a wrong one, no JavaScript, iPhone, iPad, Android and computer, and watch every request for anything that stood after #.
- Type check 0 errors, ESLint and Prettier clean.
- The map page: index.html 50,520 bytes before and after, first script 74,654 before and after. In it only the hashed file names differ. Of the other files only LegalPage (js and css), the admin's UserTag.js (the two log words) and sw.js (same size, names) changed.
- I looked at all pages on phone and computer, light and dark. Repaired: "9 PM" and "June 30" broke over two lines.

## Not proven, not run
- /join/ on the real host, and the button on a real iPhone with the app. No build of the app takes the link yet.
- The app's own alerts, friends and picture picker are not on any pushed branch. Checked against code (side/real-shared 2d1f9da): the age question, own pictures, the two keys, the form of the invite link. Resting on the contract and the briefs only: "turn off alerts in Settings", "storm mornings" as a switch, leaving in Settings or in the game, touch and hold a row to report, alerts that come back when the app is opened after 90 days. **Read these again when those lanes are done.**
- Not run by me but green in CI: the other browser tests, speed, api, pipeline. Not run anywhere: the status page and iOS tests (nothing of theirs changed), and the /join/ step of the deploy, which only runs on the live branch.
- Whether App Store Connect gives 13+ for the age answers.

## Where code, docs and brief differ
1. The brief's "A friend wants you to play Call it on Snowlight." does not pass the copy lint ("Call" with a capital inside a sentence). The page says "A friend wants you to play." and explains Call it under it.
2. docs/notify.md said the alerts log is kept five days. The code drops older days only when the next alert is written. The page says "a short log of the newest alerts", and the docs line is fixed.
3. iOS keeps the two keys when the app is deleted, until a new install. The page now says so.
4. The admin's log line of a removed person or group is never deleted (a time and a short code, no name). The page says we note it.
5. The old terms spoke of resetting flakes. The solo game is only on the phone, so nobody can. The sentence now speaks of removing people or groups from the server.
6. A link cut to exactly 8 characters of the school id looks like a private school's id. The page can't tell and shows the button.

## For others to fix (not mine)
- `web/src/copy-get.ts:71` promises "An alert with your school's own logo". That goes against the decision of no badge or logo.
- `ios/App/PrivacyInfo.xcprivacy` says nothing is collected; the build with alerts or friends must list the four types below.
- `ios/README.md` ("What the App Store looks at") says the app has no alerts.
- `?privacy` says nothing of Flights' saved trips, although `FLIGHTS_SWITCH` is on. I did not look further into it.

## Questions for the owner
1. Yes to the words on the sheet?
2. Yes to the store texts below?

## How to take it back
Revert e82d43f and 2a5cd73. To take away only the page: remove the "invite page" step from `preview.yml`; /join/ is then gone with the next deploy. No data, setting or secret was changed.

## Every sentence, old beside new
### /join/ (all new)
| Where | New |
|---|---|
| tab title | Play with a friend |
| heading | A friend wants you to play. |
| what it is | Call it is the snow day game in the Snowlight app. The evening before a school day, you pick closed or open. |
| button | Open in Snowlight |
| under the button | No app yet? Get it, then tap the link again. |
| store link, only with an address | Get the app |
| not an iPhone | The app is for iPhone. Open this link there. |
| cut-off or no link | This link is missing a part. Ask your friend to send it again. |
| no JavaScript | Your browser has scripts turned off. Turn them on, then tap the link again. |
| foot | Playing with friends is for people 13 and older. |
| foot, link to ?app-privacy | What the app keeps |

### Admin log (all new)
| Action | New |
|---|---|
| delete_friend | Removed a person from a friends group |
| delete_friend_group | Deleted a friends group |

### ?app-privacy

| Part | Old | New |
|---|---|---|
| (top) | This page is about the Snowlight iPhone app. The app has no accounts, no ads and no tracking, and we collect nothing about you through it. | This page is about the Snowlight iPhone app. The app has no accounts, no ads and no tracking. We keep nothing about you unless you turn on alerts, play with friends or write to us. |
| What stays on your iPhone | Your schools, your recent searches, your picks and your settings are kept on your iPhone. The app never sends them to us.<br>To remove them, delete the app. A backup of your iPhone can still hold them. | Your schools, your recent searches, your picks and your settings are kept on your iPhone. Some of them go to our server too, but only if you turn on alerts or play with friends. The next two parts say which.<br>If you add a picture of your own to a saved school, it stays on your iPhone. The app never sends it, and we never see it.<br>To remove what is on your iPhone, delete the app. A backup of your iPhone can still hold it.<br>If you used alerts or friends, your iPhone can still hold a key for each after that. If you install the app again, it deletes them first. |
| Who sees what the app asks for | (nothing) | If the app shows the weather at your school, it takes that from a public file too. The file is the same for everyone, so it does not show which school is yours.<br>Alerts and friends use our own server. It sees your internet address too. We use it only to stop anyone from asking too often, and keep a scrambled form of it for up to 2 days. |
| If you write to us | (nothing) | If you report somebody in a group, the email has a short code that tells us who it is. It has no name. |
| If you turn on alerts | (nothing) | You need no name and no account. Our server keeps these for your iPhone:<br>The address your iPhone gets for alerts, and one more for the storm card on the Lock Screen if you want it<br>Up to 5 saved schools<br>Which alerts you want, and your quiet hours<br>The day alerts were turned on, and the last day the app checked in<br>A short log of the newest alerts, so we do not send one twice, and of tries that failed<br>A scrambled key, so only your iPhone can change all this<br>Cloudflare runs our server. GitHub runs the job that sends the alerts. Apple brings them to your iPhone, so it sees the words of each alert and the name of the school.<br>Turn alerts off in the app, and we delete all of this at once. If you just delete the app, we delete it when we learn that the app is gone, or 90 days after the app last checked in. |
| If you play with friends | (nothing) | Call it is the game in the app. If you play it alone, nothing about it is sent to us. If you make a group or join one, our server keeps these for you:<br>A made-up name of two words, and a color<br>Your newest pick, and if you have looked at the others’ picks<br>Your streak, your flakes, and how many of your picks were right<br>The day you joined, and the last day the app checked in<br>A scrambled key, so only your iPhone can change your part<br>The others in your group, 9 at most, see your name, your color, your streak, your flakes and how many picks were right. They can see your pick once they have made their own, or from 9 PM.<br>Of the group we keep its time zone, the day it was made and, for about a week, a scrambled form of its invite code.<br>We never get your school from this game. But the link you send to a friend says which school it is, so send it only to people you know. Our invite page reads that link on your friend’s device and does not send it to us.<br>Leave the group in the app, and we delete your part at once. If you do not, we delete it 60 days after the app last checked in, and every group ends on June 30.<br>Deleting the app does not take you out of a group at once. Leave the group first. If the app is already gone, ask the friend who made the group to remove you.<br>If somebody is removed, we keep a scrambled code until the group ends, so that person cannot come back in. If we are the ones who remove somebody, we also note when, with a short code and no name. |
| Your age | (nothing) | Alerts and playing with friends are for people 13 and older. The app asks your iPhone first, and then you if your iPhone does not say. It keeps only a yes or a no, on your iPhone, and never sends it to us. |
| How long copies last | (nothing) | Our database can be set back by up to 7 days. So a copy of what we delete can last 7 days more. |

### ?support

| Part | Old | New |
|---|---|---|
| What the iPhone app keeps | The app has no accounts, no ads and no tracking. Your schools, your recent searches, your picks and your settings stay on your iPhone.<br>To remove what the app keeps, delete the app. A backup of your iPhone can still hold it. | The app has no accounts, no ads and no tracking. Your schools, your recent searches, your picks and your settings stay on your iPhone, unless you turn on alerts or play with friends.<br>If you add a picture of your own to a school, it never leaves your iPhone.<br>To remove what the app keeps on your iPhone, turn off alerts, leave your group, then delete the app. A backup of your iPhone can still hold it.<br>The app’s privacy policy has the rest: snowlightmap.com/?app-privacy. |
| Help with the iPhone app | (nothing) | The next five answers are about the iPhone app. Some parts of it come later. If you do not see one in your app, it is not on yet. |
| An alert did not come | (nothing) | Look in the app’s settings first: are alerts on, and is your school saved? Then look in your iPhone’s own settings: is Snowlight allowed to send notifications?<br>Chance alerts wait until your quiet hours are over. Closings do not wait.<br>An alert can also be late or missed. The list can be late, or your iPhone can be offline.<br>Open the app now and then. If you have not opened it for 90 days, alerts stop until you do. |
| Turn alerts off | (nothing) | Turn them off in the app’s settings. We then delete what our server kept for them.<br>If you delete the app, no more alerts come. What our server kept is gone after about 90 days. |
| The storm card is still on the Lock Screen | (nothing) | The card goes away by itself, about half an hour after your school says it is closed. If it says there is a delay, the card stays until the new start time. It is always over by noon.<br>If your iPhone was offline, the card can stay longer. Swipe it away.<br>If you do not want the card at all, turn off storm mornings in the app’s settings. |
| Leave a group of friends | (nothing) | Leave the group in the app’s settings or in the game. Your name, your pick, your streak and your flakes are deleted from our server at once. Your own game stays on your iPhone.<br>Leave before you delete the app. If the app is already gone, ask the friend who made the group to remove you. If nobody does, your place is deleted after 60 days. |
| A name in your group is not all right | (nothing) | Nobody can type a name for the group to see. Each one is two words from our own list.<br>If a name or a person bothers you, touch and hold that row in the app and report it. That makes an email to us, and we can remove the person. The friend who made the group can do that too. |

### ?privacy

| Part | Old | New |
|---|---|---|
| (top) | You can use Snowlight’s map and snow-day chances without an account, and we collect nothing about you to do that. We collect personal information only when you make an account or turn on alerts, and only what each of those needs. | You can use Snowlight’s map and snow-day chances without an account, and we collect nothing about you to do that. We collect personal information only when you make an account, turn on alerts, join the waitlist or play with friends in the iPhone app, and only what each of those needs. The iPhone app also has a privacy policy of its own, at snowlightmap.com/?app-privacy. |
| What we collect, and why | You turn on alerts / Your browser’s push address, your alert settings (which kinds, your chance threshold, your evening check time, quiet hours) and a log of alerts sent / To send the alerts you chose, and never the same one twice<br>You play Call it / Your calls, your flakes and your streak, shown with your username / To run the game and its leaderboards<br>Your username and join number are public. Your name and email are not. | You turn on alerts on this website / Your browser’s push address, your alert settings (which kinds, your chance threshold, your evening check time, quiet hours) and a log of alerts sent / To send the alerts you chose, and never the same one twice<br>You turn on alerts in the iPhone app / Your iPhone’s address for alerts, up to 5 saved schools, your alert settings, the last day the app checked in and a log of the newest alerts. No name and no account / To send the alerts you chose, and not the same one twice<br>You play Call it with friends in the iPhone app / A made-up name and a color, your newest pick, your streak, your flakes, how many picks were right and the last day the app checked in. Not your school, and no account / To show your group how everyone is doing<br>Your username and join number are public. Your name and email are not. The game in the app never shows your username. |
| Who handles your information | Like any website, each of them sees the internet address your device connects from. We use that address only briefly, to stop repeated sign-in or sign-up attempts. We never sell your information or share it for anyone else’s advertising. | The iPhone app’s alerts go the same way, and its groups of friends are in the same database.<br>Like any website, each of them sees the internet address your device connects from. We use that address only to stop anyone from asking too often, such as with many sign-ins, and keep a scrambled form of it for up to 2 days. We never sell your information or share it for anyone else’s advertising. |
| How long we keep it | (nothing) | What the iPhone app’s alerts need goes at once when you turn them off in the app, or else 90 days after the app last checked in. Your place in a group of friends goes at once when you leave, or else 60 days after the app last checked in, and every group ends on June 30. Deleting the app does not do this at once. |
| Children | Accounts, alerts and the waitlist are for people 13 or older, and the sign-up form asks. If we learn that someone under 13 has given us personal information, we delete it. | Accounts, alerts, the waitlist and playing with friends are for people 13 or older. The sign-up form asks, and so does the app. If we learn that someone under 13 has given us personal information, we delete it. |
| Your choices | (nothing) | In the iPhone app, turn alerts off or leave your group of friends at any time. Do it before you delete the app. |

### ?terms

| Part | Old | New |
|---|---|---|
| Your account | You must be 13 or older to make an account. | You must be 13 or older to make an account, to turn on alerts or to play with friends in the iPhone app. |
| Call it and flakes | The odds in Call it come from the forecast, not from other players. Calls never change a school’s chance or status.<br>We may reset, adjust or remove flakes, calls or streaks to fix mistakes or stop cheating. | What a pick in Call it can win comes from the forecast, not from other players. Picks never change a school’s chance or status.<br>We may remove a person or a group from our server, with their picks, flakes and streaks, to fix mistakes, to stop cheating or to keep people safe. |

## Store texts (not in the repo; for the owner's yes)

Two sets, because a store page may only promise what the build in it does. **A** fits a build without alerts and friends. **B** is for the build that has both, once both switches are on.

**Name** (A and B)
> Snowlight: Snow Days

**Subtitle** (A and B)
> School closings, live map

**Promotional text A**
> Is school closed? See it on a live map, and see tomorrow's chance of no school the evening before.

**Promotional text B**
> Is school closed? Get an alert when your school's closing is posted, and see tomorrow's chance of no school the evening before.

**Keywords** (A and B)
> closing,closed,delay,cancel,winter,storm,forecast,weather,district,student,teacher,parent,chance

**Description A**
> Is there school tomorrow? Snowlight shows school closings, delays and early dismissals in the US on one live map.
>
> YOUR SCHOOL
> Pick your school once. The app opens to it: open, closed, late or remote, and what was posted.
>
> TOMORROW'S CHANCE
> The evening before a school day, see the chance of no school, and why. It is an estimate from the forecast and from how your district has decided before. Your school always has the last word.
>
> THE LIVE MAP
> See which schools are closed near you and across the country.
>
> CALL IT
> A small game. Pick closed or open the evening before and keep your streak. You can put flakes on a pick. Flakes are points for fun: they are free, you can't buy them, and they are worth no money.
>
> WIDGETS
> See your school on your Home Screen and your Lock Screen.
>
> PRIVATE
> No account, no ads, no tracking. Your location is used on your iPhone only, and only if you allow it.
>
> Closings come from public lists. A list can be late, wrong or incomplete, so check with your school before you act. Snowlight does not belong to a school or a government. Do not use it in an emergency.

**Description B**: A, with these two parts after THE LIVE MAP and CALL IT, and the last line of PRIVATE changed.
> ALERTS
> Save up to 5 schools. Get an alert when one closes, starts late or goes remote, and when tomorrow's chance gets high. An alert can be late or missed. For people 13 and older.

> WITH FRIENDS
> Make a group of up to 10 and see who gets it right. Everyone gets a made-up name, and nobody can write messages. For people 13 and older.

> PRIVATE
> No account, no ads, no tracking. Your location is used on your iPhone only, and only if you allow it. Alerts and friends need our server. The privacy policy says what it keeps and when it is deleted.

**What's new, B**
> Alerts for your saved schools. Play Call it with friends. Add your own picture to a saved school; it stays on your iPhone.

**Addresses**: privacy policy `https://snowlightmap.com/?app-privacy`, support `https://snowlightmap.com/?support`.

### Note for the reviewer
> Snowlight shows public school closings on a map. There is no sign-in, so there is no test account. To begin, tap Pick your school and type any school or a ZIP code.
>
> Call it is a free game. A person picks if a school will be closed or open the next school day. Picks open at about 3:30 PM and close at 9 PM on the school's clock, only on evenings before a school day, so on a Friday, a Saturday or in a break the tab says when the next pick shows. Flakes are points. They are free, cannot be bought, sold, traded or cashed out, and win nothing. The app has no in-app purchases.
>
> Closings are read from public lists. In summer or on a day without snow the map can be almost empty.

For B, add:
> Alerts are off until a person turns them on in Settings. The app first asks if the person is 13 or older, and then iOS asks for permission.
>
> Friends: a person makes a group and sends an invite link. The app first asks if the person is 13 or older. A group has at most 10 people. Names are two words from our own list, nobody can type text or send a picture, and people do not see each other's schools in the group. To report somebody, touch and hold the row; it makes an email to us. The person who made the group can remove somebody, and so can we. Settings has a way to leave, which deletes that person's part at once.
>
> A picture a person adds to a saved school stays on that iPhone and is never sent.

### Privacy answers
For a build with alerts or friends in it, also while the switches are off. Every row: used for App Functionality only, linked to the person: yes, used for tracking: no.

| Apple's type | What it is here |
|---|---|
| Device ID | the address Apple gives the iPhone for alerts, and the one for the storm card |
| User ID | the random id of an iPhone's alerts, and the scrambled key of a place in a group |
| Gameplay Content | made-up name and color, newest pick, streak, flakes, how many picks were right |
| Other Data | saved schools for alerts, alert choices and quiet hours, the last day the app checked in, a log of the newest alerts |

Not ticked: location (used on the phone, not sent), contacts, name, email, photos (the own picture stays on the phone), purchases, usage data, diagnostics. For a build with neither part the answer stays "Data Not Collected".
`ios/App/PrivacyInfo.xcprivacy` says today that nothing is collected. The build with alerts or friends needs the same four types there. I did not touch it (ios/ is not mine).

### Age answers
Contests: Frequent. Simulated Gambling: Infrequent. Age Assurance: Yes. User-Generated Content, messages and chat, ads, unrestricted web access, and the rest of the list: No or None. Wanted result: 13+. App Store Connect works the age out itself; I could not see its answer, so read it before saving. In the build without alerts and friends the app asks no age, so Age Assurance is No there.
