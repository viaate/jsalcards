# Words new in the app

Only what the app did not say before, as it is shown. `N` is a number, `{school}`, `{district}` and `{state}` a name. All are the site's own (`web/src/copy-habit.ts`, `web/src/copy-chance.ts`, `web/src/copy-app-privacy.ts`).

## My School and a school's page: the block

The phrase (one of 25, by the school's place on the scale and its file):

| Place | | | | | |
|---|---|---|---|---|---|
| 1 | Actually cooked | Final boss of snow days | Super strict about snow days | Allergic to snow days | Would have school in an igloo |
| 2 | Lowkey cooked | Snow days on hard mode | Kinda strict about snow days | Hard to impress with snow | The snow better lock in |
| 3 | Not cooked, not cooking | Snow days on normal mode | Literally mid on snow days | Painfully normal about snow | The plain bagel of snow days |
| 4 | Lowkey goated | Snow days on easy mode | Kinda generous with snow days | Doesn’t need much convincing | The pajama trick works here |
| 5 | Actually goated | Found the snow day glitch | Super generous with snow days | Closes if you ask nicely | Would close for a snow globe |

On a closed day, places 1 and 2: "It actually closed", "Look who closed".

The counts, the first line:

- Its district had no school on N of N storm days.
- Its district had no school in the building on N of N storm days.
- Its district had school on all N storm days.
- On all N storm days, its district had no school.
- On all N storm days, its district had no school in the building.

The second line:

- Districts nearby: about N of the same N.
- Districts nearby: about the same.
- Districts nearby: almost none.
- Districts nearby: nearly all N.

Under the hill: "Closes less", "Closes more". The button: "Show a friend". After a tap: "Story", "Group chat".

VoiceOver only, after the phrase and the counts: "Closes clearly less than districts nearby.", "Closes a bit less than districts nearby.", "Closes about as much as districts nearby.", "Closes a bit more than districts nearby.", "Closes clearly more than districts nearby."

## The picture

The school's name, the phrase, then:

- Storm days with no school, from N winters (or "from 1 winter")
- Storm days with no school in the building, from N winters
- "N of N" over "Its district"
- "about N", "almost none" or "nearly all" over "Districts nearby"
- Closes less, Closes more
- How cooked are you?
- the site's name

## The message beside the picture

- Look how cooked I am at {school}. My school is super strict about snow days. How cooked are you? {link}
- Lowkey cooked at {school}. My school is kinda strict about snow days. How cooked are you? {link}
- Zero drama at {school}. My school is right in the middle on snow days. How cooked are you? {link}
- Lowkey winning at {school}. My school is kinda generous with snow days. How cooked are you? {link}
- Look how not cooked I am at {school}. My school is super generous with snow days. How cooked are you? {link}

## Why

The new row: "What {district} did before", with its points. Behind the tap:

- Next to districts nearby, storm by storm, that raises this chance. (or "lowers")
- Storm by storm, that still raises this chance a bit. (or "lowers"; where the block's place says the other way or the middle)
- No school on N of N storm days. Nearby: about N of the same N. (left out where the block on the same page has said it; also "No school in the building on ...", "School was on for all N storm days.", "almost none of them", "nearly all of them")
- The more storms we know, the more it counts.

The headline, from 3 points on:

- {district} had no school more often than districts near it. So the chance goes up.
- {district} had no school less often than districts near it. So the chance goes down.
- That keeps the chance up. / That keeps the chance down.

Where a district's own past moved the chance, the rows beside it are the site's, too. New in the app:

- The chance starts at N% on a storm warning day. (or "winter advisory day", "cold warning day")
- This winter’s storms changed it from N%.
- Winter advisories are common here / come more often here / come less often here / are rare here (the same for storm warnings and cold warnings), or "How often storm warnings come here"
- About N school days a winter. (or "in 10 winters", "Almost none a winter.") That is twice / N times / half / less than half as many as / more than / less than / a bit more than / a bit less than / about the same as (the N) a typical district gets.
- Districts that get more of these alerts close less often when one comes.
- Districts that get fewer of these alerts close more often when one comes.
- {district} has only charter or online schools. So we use the districts in its county.
- A typical district in this county gets lots of storm warnings. Places like that close less often when one comes. (or "gets few ... close more")
- We leave out its charter and online schools.
- This part of the country: Districts here close less on days like this. (or "more")
- Districts in this part of the country close less on storm warning days. So the chance goes down. (or "more ... up"; a headline)
- Nearer to a typical district: We raise this chance to bring it nearer to a typical district’s.
- A limit on days off: Chances this high all winter would mean too many days off. So we lower this one.
- How often storm warnings come here does not change the chance.
- About N inches is usual here on days like this.
- About N inches more than usual here. (or "less", "A bit more than", "Almost twice", "Twice", "More than twice", "About", "Half", "Less than half" the N inches usual here)
- Half of {district}’s schools get at least this much. / At least half of {district}’s schools get this cold.
- This snow raises the chance. (or "lowers") / This forecast has about that much, so its snow does not change it. / The snow changes it by less than 1%.

An alert day outside Missouri that starts from the state's own schools:

- In {state}, days like this close more schools than in most states. So the chance starts at N%. (or "fewer schools than", "about as many schools as")
- In {state}, winter advisory days close more schools than in most states. They start at N%, so this day does too.
- This alert is over now, but the chance still starts at N%. (before the same sentence)

Gone from the app, as it is gone from the site: "That number counts how often these alerts come here, too."

## The app's privacy page (?app-privacy)

- New: "How easily a school closes comes in a file for a small group of districts."
- Was "If you share a school, the text goes only where you send it." Now: "If you share a school, the text and the picture go only where you send them."
