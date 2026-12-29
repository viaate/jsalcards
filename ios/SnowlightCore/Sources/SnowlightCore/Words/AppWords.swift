// The words only the app has: the site has no tab bar, no appearance setting and no Outside
// screen setting, and My School writes its day line, district line and season card as the
// approved draft 3 draws them.
//
// Each is also a line of ios/tools/app-words.txt, which says whether the owner has
// approved it and where that was said. A script (ios/tools/check-ios.mjs) fails the build
// when the two lists differ, and holds every word here to the site's own list of banned
// words. A word comes into this file only after the owner has seen it, or marked pending.
//
// Not public: no code outside SnowlightCore can name this table.

enum AppWords {
    // The three tabs, in the order the owner ruled; Search beside them is the system's.

    /// Approved: owner ruling, the tabs.
    static let mySchool = ShownText("My School")
    /// Approved: owner ruling, the tabs.
    static let map = ShownText("Map")
    /// Approved: owner ruling, the tabs.
    static let callIt = ShownText("Call it")
    /// Approved: owner ruling, the tabs.
    static let settings = ShownText("Settings")

    // The appearance setting.

    /// Approved: owner request of Nov 10, 2026, the look can be changed in Settings.
    static let appearance = ShownText("Appearance")
    /// Approved: owner request of Nov 10, 2026.
    static let system = ShownText("System")
    /// Approved: owner request of Nov 10, 2026.
    static let light = ShownText("Light")
    /// Approved: owner request of Nov 10, 2026.
    static let dark = ShownText("Dark")
    /// Approved: lead, Dec 26 2026: from the unfinished light and dark pictures.
    static let followsYourPhone = ShownText("Follows your device")

    // The Outside screen setting, shown only on an iPhone Duo.

    /// Approved: owner, Nov 12 2026, on the drawn Settings row: "I like the wording".
    static let outsideScreen = ShownText("Outside screen")
    /// Approved: owner, Nov 12 2026, on the drawn Settings row.
    static let whenYourIPhoneIsClosed = ShownText("When your iPhone is closed")
    /// Approved: owner, Nov 12 2026, on the drawn Settings row (layout A, the default).
    static let besideTheMap = ShownText("Beside the map")
    /// Approved: owner, Nov 12 2026, on the drawn Settings row (layout B, the owner's own phrase).
    static let underTheControls = ShownText("Under the controls")

    // Call it (R36, lane CALLIT), joined by Words/CallItLines.swift.

    /// Approved: the drawing (callit-light.html, "Closed or open Wednesday?"), before the weekday.
    static let callItQuestion = ShownText("Closed or open")
    /// Approved: the drawing, after the weekday.
    static let callItAsks = ShownText("?")
    /// Approved: the drawing ("64% chance of no school").
    static let callItChance = ShownText("chance of no school")
    /// Approved: the drawing, the second tile; the first is the site's "Closed".
    static let callItOpen = ShownText("Open")
    /// Approved: lead, Dec 27 2026: lane app-final, before all that a right pick brings, the flakes put on among them ("Get 156 flakes").
    static let callItGet = ShownText("Get")
    /// Approved: the drawing.
    static let callItFlakes = ShownText("flakes")
    /// Approved: lead, Dec 25 2026 (lane callit4), one of them, as after a sale once the chance is nearly gone ("Sold for 1 flake.").
    static let callItFlake = ShownText("flake")
    /// Approved: the drawing.
    static let callItNoCash = ShownText("Flakes have no cash value.")
    /// Approved: the owner's yes to those pictures, the button for the amount chosen ("Put 100 on Closed").
    static let callItPut = ShownText("Put")
    /// Approved: lead, Dec 27 2026: lane app-final, after that amount, before what a right pick brings with it ("Put 100, get 156").
    static let callItPutGet = ShownText(", get")
    /// Approved: lead, Dec 26 2026: lane app-callit, under that button, before the amount ("Lose 100 if you’re wrong").
    static let callItLose = ShownText("Lose")
    /// Approved: lead, Dec 26 2026: lane app-callit, after it.
    static let callItIfWrong = ShownText("if you’re wrong")
    /// Approved: the owner's yes to those pictures, after it, before the time picks close.
    static let callItSellUntil = ShownText("You can sell until")
    /// Approved: the owner's yes to those pictures, with flakes on ("The chance went from 64% to 79%.").
    static let callItWentFrom = ShownText("The chance went from")
    static let callItTo = ShownText("to")
    /// Approved: lead, Dec 26 2026: lane app-callit, between the two chances of the picked side ("64% → 79%"); VoiceOver says the sentence above.
    static let callItArrow = ShownText("→")
    /// Approved: the owner's yes to those pictures, the button that sells them, before the price.
    static let callItSellFor = ShownText("Sell for")
    /// Approved: the owner's yes to those pictures, with flakes on, under the side that is not picked.
    static let callItSellToSwitch = ShownText("Sell to switch")
    /// Approved: lead, Dec 25 2026 (lane callit4), after a sale, before the price; in the row of a sold pick too.
    static let callItSoldFor = ShownText("Sold for")
    /// Approved: lead, Dec 25 2026 (lane callit4), after it ("Sold for 123 flakes. Your pick still counts.").
    static let callItStillCounts = ShownText("Your pick still counts.")
    /// Approved: lead, Dec 26 2026: lane app-callit, while the closings file is not live, so nothing goes on and nothing is sold.
    static let callItPaused = ShownText("Flakes are paused until the next update")
    /// Approved: lead, Dec 26 2026: lane app-callit, in its place once a closing was seen for the day and is gone again: no update brings the flakes back then.
    static let callItFlakesLocked = ShownText("A closing was up, so flakes are locked")
    /// Approved: lead, Dec 26 2026: lane app-callit, at a second school on one evening.
    static let callItElsewhere = ShownText("Your flakes are on another school tonight")
    /// Approved: lead, Dec 26 2026: lane app-callit, from the thirteenth evening on (`CallIt.eveningsMost`).
    static let callItUsed = ShownText("You used all 12 flake nights this year")
    /// Approved: lead, Dec 26 2026: lane app-callit, at a school with nothing to ask, while a pick with flakes at another waits.
    static let callItAsksElsewhere = ShownText("Another school’s pick needs your answer")
    /// Approved: the drawing ("Picked Closed").
    static let callItPicked = ShownText("Picked")
    /// Approved: the drawing: read by VoiceOver before the flame's number.
    static let callItStreak = ShownText("Streak")
    /// Approved: lead R36, before the time picks close, "9:00 PM" on the reader's clock.
    static let callItCloses = ShownText("Picks close at")
    /// Pending: in that place, once the person has looked at their friends' picks.
    static let callItLooked = ShownText("Your pick is locked")
    /// Approved: the drawing's own full stop, after that time.
    static let callItStop = ShownText(".")
    /// Approved: lead, Dec 25 2026 (lane callit2), while a pick waits, before its day: when the answer is there at the latest.
    static let callItKnow = ShownText("You’ll know by")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that day ("You’ll know by Tuesday afternoon.").
    static let callItAfternoon = ShownText("afternoon")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that, for a reader whose own afternoon is over by then.
    static let callItAtSchool = ShownText("at the school")
    /// Approved: lead, Dec 25 2026 (lane callit2), once picks for a day have closed, before that day.
    static let callItPicksFor = ShownText("Picks for")
    /// Approved: lead, Dec 25 2026 (lane callit2), after it ("Picks for Tuesday are locked."). Not "closed", which on this page is a
    /// side: it would read as news of the school.
    static let callItAreLocked = ShownText("are locked.")
    /// Approved: lead, Dec 25 2026 (lane callit2), for a pick still untold at 3:30 PM of its day, before that day.
    static let callItStillWaiting = ShownText("Still waiting for")
    /// Approved: lead, Dec 25 2026 (lane callit2), right after it ("Still waiting for Tuesday’s closings.").
    static let callItClosings = ShownText("’s closings.")
    /// Approved: lead, Dec 26 2026: lane app-callit, over the day it is up again, where no pick can be made.
    static let callItNoPick = ShownText("No pick tonight")
    /// Approved: lead, Dec 26 2026: lane app-callit, the same where one may still come up today, or no day can be named.
    static let callItNoPickYet = ShownText("No pick yet")
    /// Approved: lead, Dec 26 2026: lane app-callit, the same once 9 PM has closed the evening’s picks.
    static let callItAllLocked = ShownText("Picks are locked")
    /// Approved: lead, Dec 26 2026: lane app-callit, before that day ("Come back Sunday").
    static let callItComeBack = ShownText("Come back")
    /// Approved: lead, Dec 26 2026: lane app-callit, in its place where no day can be named.
    static let callItNightBefore = ShownText("the night before school")
    /// Approved: lead, Dec 26 2026: lane app-callit, where no closings file was ever read.
    static let callItCantReach = ShownText("Can’t get the closings. Still trying.")
    /// Approved: lead, Dec 24 2026, before the weekday it shows on, as the site's wait line has it.
    static let callItOn = ShownText("on")
    /// Approved: lead, Dec 24 2026, on that day itself, as the site's wait line has it.
    static let callItLater = ShownText("later today")
    /// Approved: lead R36, over the last picks, where the drawing has "Friends".
    static let callItList = ShownText("Your picks")
    /// Approved: lead, Dec 26 2026: lane app-callit, on the same line, after how many of the school year’s picks ("14 of 17 right").
    static let callItOfRight = ShownText("right")
    /// Approved: lead, Dec 25 2026 (lane callit2), under it, before how many the person had right this school year ("Right this year:
    /// you 12 of 15, the forecast 13 of 15.").
    static let callItYear = ShownText("Right this year: you")
    /// Approved: lead, Dec 25 2026 (lane callit2), right after those, before how many the forecast had right.
    static let callItForecasts = ShownText(", the forecast")
    /// Approved: lead, Dec 25 2026 (lane callit2), under that line, before the most right picks in a row there have been, where that
    /// is more than the flame says.
    static let callItBest = ShownText("Best streak")
    /// Approved: lead R36, before the flakes a wrong pick cost.
    static let callItLost = ShownText("Lost")
    /// Approved: lead, Dec 26 2026: before the flakes given back for a day that could not be told ("Got back 100"), as "Lost" stands
    /// before its own. It was "100 back".
    static let callItBack = ShownText("Got back")
    /// Approved: the owner's yes to the pictures of putting flakes on a pick, Dec 25 2026: a right pick with none on it.
    static let callItRowRight = ShownText("Right")
    /// Approved: lead, Dec 25 2026 (lane callit4), a wrong pick with no flakes on it.
    static let callItRowWrong = ShownText("Wrong")
    /// Approved: lead, Dec 25 2026 (lane callit2), in the same place on the row of a pick that waits.
    static let callItWaiting = ShownText("Waiting")
    /// Approved: lead, Dec 26 2026: lane app-callit, over what a right pick brought.
    static let callItWereRight = ShownText("You were right")
    /// Approved: lead, Dec 26 2026: lane app-callit, over what a wrong one cost.
    static let callItNotThisTime = ShownText("Not this time")
    /// Approved: lead, Dec 26 2026: lane app-callit, over what is given back for a day that could not be told, and in its row.
    static let callItCalledOff = ShownText("Called off")
    /// Approved: lead, Dec 26 2026: lane app-callit, after those flakes ("100 back").
    static let callItGivenBack = ShownText("back")
    /// Approved: lead, Dec 26 2026: lane app-callit, before what a right pick brought ("+56"): how many more than were put on.
    static let callItPlus = ShownText("+")
    /// Approved: lead, Dec 26 2026: lane app-callit, before what a wrong one cost ("−100").
    static let callItMinus = ShownText("−")
    /// Approved: lead, Dec 25 2026 (lane callit2), the result of a right Closed, before its day ("You got Tuesday right."), and before
    /// what a right pick with flakes on it brought ("You got 156 back, 56 more than you put in.").
    static let callItYouGot = ShownText("You got")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that day.
    static let callItRight = ShownText("right.")
    /// Approved: lead, Dec 27 2026: lane app-final, after "You got" and all that a right pick brought, before how many of them are new
    /// ("You got 156 back, 56 more than you put in.").
    static let callItBackAnd = ShownText("back,")
    /// Approved: lead, Dec 27 2026: lane app-final, after those.
    static let callItMoreThanPut = ShownText("more than you put in.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the result of a wrong Open, after its day.
    static let callItClosedWins = ShownText("was posted closed or remote, so Closed wins.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the result of a wrong Closed, before its day ("No closing was up for Tuesday when we
    /// checked, so Open wins."): one can have been up and gone.
    static let callItNoClosing = ShownText("No closing was up for")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that day.
    static let callItOpenWins = ShownText("when we checked, so Open wins.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the result of a day that could not be told, after it.
    static let callItNoCount = ShownText("doesn’t count.")
    /// Approved: lead, Dec 25 2026 (lane callit4), after that, around the flakes that were on ("Your 250 flakes are back.").
    static let callItYour = ShownText("Your")
    static let callItAreBack = ShownText("are back.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the question where nothing was found and flakes are on: "No closing was up for Tuesday when we
    /// checked. Was your school closed or remote?"
    static let callItWhenChecked = ShownText("when we checked.")
    /// Approved: lead, Dec 26 2026: lane app-callit, the question to the person, before its day ("Was your school closed Monday?"); VoiceOver says the longer one.
    static let callItWasClosedOn = ShownText("Was your school closed")
    static let callItWasIt = ShownText("Was your school closed or remote?")
    static let callItYes = ShownText("Yes")
    static let callItNo = ShownText("No")
    /// Approved: lead, Dec 25 2026 (lane callit4), the result of an Open that the person's own word made wrong, around its day ("You said Tuesday was
    /// closed or remote, so Closed wins.").
    static let callItYouSaid = ShownText("You said")
    static let callItSaidClosed = ShownText("was closed or remote, so Closed wins.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the button under a wrong Closed: the last word on their own school is the person's.
    static let callItWasClosed = ShownText("My school was closed")
    /// The button that hands a pick, or how one went, to the phone's own share sheet (`PickShare`).
    static let callItSend = ShownText("Send to a friend")
    /// Before the side and its day, in what that button hands over: "I called Closed for Tuesday."
    static let callItICalled = ShownText("I called")
    static let callItFor = ShownText("for")
    /// After it: "Snowlight says 64% chance of no school. What do you call?"
    static let callItSays = ShownText("Snowlight says")
    static let callItAsksFriend = ShownText("What do you call?")
    /// How one went: "I called Closed for Tuesday at 64% and got it right."
    static let callItAt = ShownText("at")
    static let callItGotIt = ShownText("and got it right.")
    /// After a wrong Closed, and after a wrong Open: closed or remote, as in the chance of no school. Approved: lead,
    /// Dec 25 2026.
    static let callItWasOpen = ShownText("It was open.")
    static let callItWasNoSchool = ShownText("There was no school.")
    /// Approved: lead, Dec 25 2026 (lane callit2), over the four lines behind the "?", and what VoiceOver reads for that button.
    static let callItWorks = ShownText("How it works")
    /// Approved: lead, Dec 26 2026: lane app-callit, its first line, after a side’s dot.
    static let callItStepPick = ShownText("Pick the night before. It’s free.")
    /// Approved: lead, Dec 26 2026: lane app-callit, the second, after the coin.
    static let callItStepFlakes = ShownText("Add flakes to win more.")
    /// Approved: lead, Dec 26 2026: lane app-callit, the third, after two arrows.
    static let callItStepSell = ShownText("Change your mind? Sell them.")
    /// Approved: lead, Dec 26 2026: lane app-callit, the last, after the flame.
    static let callItStepStreak = ShownText("Right picks grow your streak.")
    /// Approved: lead, Dec 26 2026: lane app-callit, the button under them, and the title of what it opens.
    static let callItAllRules = ShownText("All rules")
    /// Approved: lead, Dec 25 2026 (lane callit4), the first of them: when a pick is made, of what, and that it costs nothing.
    static let callItWorksPick = ShownText("The evening before a school day, call Closed or Open. It’s free.")
    /// Approved: lead, Dec 26 2026: lane app-callit, all rules: when picks open and close (`CallIt.opensAtMinute`, `closesAtMinute`).
    static let callItWorksHours = ShownText("Picks open at 3:30 PM and close at 9 PM, on your school’s clock.")
    /// Approved: lead, Dec 26 2026: lane app-callit, all rules: when a pick is told.
    static let callItWorksKnow = ShownText("You’ll know by the afternoon of that day.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the second: when flakes can go on, and how many (`CallIt.chances`, `amounts`, `quarter`, `eveningsMost`).
    static let callItWorksPut = ShownText("When the chance of no school is 20% to 80%, you can put flakes on your pick: 50 to 500, up to a quarter of what you have. That’s once an evening, on up to 12 evenings a school year.")
    /// Approved: lead, Dec 26 2026: the third, whose end was "at a price that follows the chance.": what they bring, and what they are sold for.
    static let callItWorksWin = ShownText("A right pick wins them back and more. A wrong one loses them. Until picks close you can sell them. When your side’s chance goes up, so does the price. When it goes down, the price drops too.")
    /// Approved: lead, Dec 26 2026: lane app-callit, all rules: what a sale leaves.
    static let callItWorksSold = ShownText("After you sell, your pick still counts.")
    /// Approved: lead, Dec 26 2026: lane app-callit, all rules: when nothing goes on and nothing is sold.
    static let callItWorksLocked = ShownText("If a closing was up for that day, flakes are locked. If our updates stop, flakes are paused.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the fourth: which side a posting is, that it has to be found, and who is asked where none is.
    static let callItWorksSides = ShownText("The closings we find decide it. Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal. But if we find nothing and there are flakes on your pick, we ask you.")
    /// Approved: lead, Dec 26 2026: lane app-callit, all rules: where a wrong Closed is set aside (`CallItBook.sayingClosed`).
    static let callItWorksMissed = ShownText("Did we miss that your school was closed? Tap the result to tell us.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the fifth: what flakes are, and are not (`CallIt.least`).
    static let callItWorksPoints = ShownText("Flakes are points for this game only. You can’t buy them, and they have no cash value. If you run low, you’re back at 200.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the sixth: the flame's number, "Streak 4" to VoiceOver.
    static let callItWorksStreak = ShownText("The flame is your streak of right picks in a row. Skip a day and it stays.")
    /// Approved: the owner, Dec 28 2026: the last of all rules.
    static let callItWorksApple = ShownText("Apple has no part in this game.")

    // My School: the pieces of its day line, district line and season card (M1 4.2a). Each
    // is in the owner-approved draft-3 picture, or is the punctuation between its words, and
    // is joined to the site's own words only by Words/AppFormat.swift.

    /// Approved: lead rulings of Nov 14 on SPEC r3 and r4, RD-7 (a): the 12 English month names, through the
    /// owner-approved draft-3 picture. One name a line, in calendar order: check-ios lets "May" pass only as the
    /// fifth line of this table.
    static let months: [ShownText] = [
        ShownText("January"),
        ShownText("February"),
        ShownText("March"),
        ShownText("April"),
        ShownText("May"),
        ShownText("June"),
        ShownText("July"),
        ShownText("August"),
        ShownText("September"),
        ShownText("October"),
        ShownText("November"),
        ShownText("December"),
    ]
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-7 (a), as drawn (H:85): after the weekday.
    static let dayComma = ShownText(", ")
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-6 (a), RD-7 (a) and RD-10, as drawn.
    static let space = ShownText(" ")
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-6 (a) and RD-10: the site's dot (`DOT`),
    /// typed as its raw characters.
    static let dot = ShownText(" · ")
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-6 (a): "Grades" is approved.
    static let grades = ShownText("Grades")
    // The season card's words. RD-10 had them for closed and delayed days alone; since December 2026 every
    // count is said this way, remote and early dismissal days in the season line's own words (SeasonWords).
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-10, as drawn (H:100).
    static let closed = ShownText("closed")
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-10, as drawn (H:100).
    static let delayed = ShownText("delayed")
    /// Approved: lead ruling of Nov 14 on SPEC r3, RD-10, as drawn (H:100).
    static let since = ShownText("since")
    // My School's chance (route step 6, sheet D's D1 and D1b).
    /// Approved: the route's LR-10 (accepted, LEAD-RULINGS R26), through the drawing: the sign
    /// after the big number, drawn as markup with no space, as the site draws it
    /// (myschool-chance-light.html:54 `64<small>%</small>`; ui/ChanceSection.svelte:130); the
    /// owner approved D1 (R28).
    static let percent = ShownText("%")
    // My School's posted status: the weather beside its word, the card of the chance beside it, and the
    // schools around (the Closed screen as the renders draw it).
    /// PENDING OWNER: under the closed day's own snow, "5 to 8 in". The renders draw a temperature
    /// there; the day's snow is said first where one is forecast.
    static let snowForecast = ShownText("Snow forecast")
    /// PENDING OWNER: the same where the forecast is of ice.
    static let iceForecast = ShownText("Ice forecast")
    /// PENDING OWNER: under how cold it is forecast to feel that morning, "19°", where there is no snow and no
    /// ice to say. A no-break space holds the hour to its AM, as in every time the app writes.
    static let feelsAtSeven = ShownText("Feels like at 7 AM")
    // The weather outside a school (Words/OutsideLines.swift).
    /// PENDING OWNER: under the temperature outside now, before the school's town, while snow is seen falling there
    /// ("Snow in Sampleton").
    static let snowIn = ShownText("Snow in")
    /// PENDING OWNER: under it, around the town, while none is seen ("In Sampleton now").
    static let inTown = ShownText("In")
    static let now = ShownText("now")
    /// PENDING OWNER: the same two where the town is not known or has no room.
    static let snowOutside = ShownText("Snow outside")
    static let outsideNow = ShownText("Outside now")
    /// PENDING OWNER: after the day's snow in the first grey line, where the temperature has its place ("5 to 8 in of snow
    /// forecast today."), and the same of its ice.
    static let ofSnowForecastToday = ShownText("of snow forecast today.")
    static let ofIceForecastToday = ShownText("of ice forecast today.")
    /// PENDING OWNER: under the temperature beside a chance, before the hour ("Bus hour, 7 AM"), and a row of the Why page.
    static let busHour = ShownText("Bus hour")
    /// PENDING OWNER: that row's line, after the temperature ("19° at the bus stop").
    static let atTheBusStop = ShownText("at the bus stop")
    /// PENDING OWNER: once on the Why page, under that row's timeline.
    static let busHourIsSeven = ShownText("We use 7 AM for every school. Your bus can come earlier or later.")
    /// PENDING OWNER: the snow's row, where every school of the district has 4 inches or more by the bus hour.
    static let heavySnowOvernight = ShownText("Heavy snow overnight")
    /// PENDING OWNER: in Settings, by the page about how Snowlight guesses.
    static let temperatureComesFrom = ShownText("The temperature outside is from the National Weather Service. It can be a few degrees off.")
    /// Approved: the owner's own render of the closed screen: the reason in the next school day's card,
    /// while its night's chart shows.
    static let snowForecastOvernight = ShownText("Snow forecast overnight")
    /// PENDING OWNER: the key of the card that counts the schools around.
    static let nearby = ShownText("Nearby")
    /// PENDING OWNER: after those counts ("11 closed · 3 delayed within 10 miles").
    static let withinTenMiles = ShownText("within 10 miles")
    // My School while it cannot reach the live files (route step 8, sheet D's D5).
    /// Approved: the owner, R28 ("all yes"), owner question 14's recommended line: what the app
    /// says when it cannot reach the live files and has nothing yet, with the site's apostrophe
    /// (U+2019, as web/src/copy-account.ts:118 types "can’t").
    static let cantReach = ShownText("Snowlight can’t reach its data right now.")
    /// PENDING OWNER: under that line, what happens next with no tap: the reads go on by themselves.
    static let triesByItself = ShownText("It tries again by itself.")
    /// PENDING OWNER: in its place where iOS says that the phone is on no network.
    static let phoneOffline = ShownText("You’re offline. This page comes back by itself.")
    /// PENDING OWNER: what VoiceOver says of the map's globe with no school picked, when it goes back to the whole country.
    static let wholeCountry = ShownText("Show the whole country")
    /// PENDING OWNER: what VoiceOver says of the round button on the map behind My School and Call it, there once a
    /// hand has moved that map, which takes it back.
    static let backToSchool = ShownText("Back to your school")
    /// PENDING OWNER: its first words alone, on the map, in the day's place, where nothing was ever read.
    static let youreOffline = ShownText("You’re offline")
    /// PENDING OWNER: the button under them, which reads at once; the site's own words on a button that does the same
    /// (web/src/copy-trips.ts `retry`).
    static let tryAgain = ShownText("Try again")
    /// PENDING OWNER: under the shapes of what is coming, once they have stood for 8 s.
    static let stillLoading = ShownText("Still loading. This is taking longer than usual.")
    /// Approved: lead, Dec 26 2026: lane app-one, in the place of the map key's statuses, where the files are read and no school is lit.
    static let noClosingsNow = ShownText("No closings on the map now.")
    // My School with nothing posted (route step 9, sheet D's D3).
    /// Approved: the owner, R28 ("all yes"), owner question 2c's recommended line: what the app
    /// says where the closings file has no row for the school's day and no chance leads. Never
    /// "open": the file says only that nothing was posted.
    static let nothingPosted = ShownText("No closing or delay on file")

    // Pick, the Search tab and Settings' saved schools (lane PICK, R36): the words of approved
    // draft 3's onboarding-pick-light.html and settings-light.html, and three lines the lead
    // approved for what the drawings do not show (typed as the site types: U+2026 and U+2019).

    /// Approved: the drawing (onboarding-pick-light.html), its title.
    static let pickYourSchool = ShownText("Pick your school")
    /// Approved: the lead, Dec 25, 2026: the quiet button at its top right, which goes on to the map with no school.
    static let notNow = ShownText("Not now")
    /// PENDING OWNER: under the tab's name on Call it while no school is picked: what it shows.
    static let callItShows = ShownText("Guess if your school will close, and see if you’re right.")
    /// Approved: the drawing, the line under its title.
    static let opensToItEveryTime = ShownText("Snowlight opens to it every time.")
    /// Approved: the drawing.
    static let useMyLocation = ShownText("Use my location")
    /// Approved: the drawing, beside "Use my location".
    static let neverSentToUs = ShownText("Never sent to us")
    /// Approved: the drawing, over the schools found.
    static let results = ShownText("Results")
    /// Approved: the drawing ("4 schools"), after a count of one.
    static let school = ShownText("school")
    /// Approved: the drawing ("4 schools"), after any other count.
    static let schools = ShownText("schools")
    /// Approved: the drawing, its one button.
    static let goOn = ShownText("Continue")
    /// Approved: lead R36: while the schools load or the phone finds where it is.
    static let findingYourSchool = ShownText("Finding your school…")
    /// Approved: lead R36: nothing matches.
    static let noSchoolsFound = ShownText("No schools found")
    /// Approved: lead R36: the list of schools did not come; the app asks again by itself.
    static let couldntLoadSchools = ShownText("Couldn’t load schools. Trying again.")
    /// Approved: the drawing (settings-light.html), its first section.
    static let savedSchools = ShownText("Saved schools")
    /// Approved: the drawing ("2 of 5"), between the two counts.
    static let of = ShownText("of")
    /// Approved: the drawing, under the home school's name.
    static let homeSchoolOpensFirst = ShownText("Home school, opens first")
    /// Approved: the lead, on the pictures of version 4's first Mac run: the button on a school's page and on its
    /// card, which had the words above, that say in Settings which school is the home school.
    static let makeThisMyHomeSchool = ShownText("Make this my home school")
    /// Approved: the drawing, the row under the saved schools.
    static let addASchool = ShownText("Add a school")
    /// Approved: the drawing ("3 left"), after how many more can be saved.
    static let left = ShownText("left")

    // Search with nothing typed, under the saved schools' own heading.
    /// PENDING OWNER: that page's title.
    static let search = ShownText("Search")
    /// PENDING OWNER: over the schools last opened from what Search found.
    static let recentlySearched = ShownText("Recently searched")
    /// PENDING OWNER: the button beside that heading, and beside the next once its schools are listed.
    static let clear = ShownText("Clear")
    /// PENDING OWNER: the row that asks for the phone's place, and the heading over what it finds.
    static let schoolsNearYou = ShownText("Schools near you")

    // Pick's "Use my location" where the phone does not let the app have it (lead R37).
    /// Approved: lead R37: the person said no, or location is off for the whole phone or not theirs
    /// to turn on; true in each case.
    static let locationOff = ShownText("Location is off for Snowlight.")
    /// Approved: lead R37: opens the app's own page in iOS Settings.
    static let openSettings = ShownText("Open Settings")

    // What VoiceOver says while something is read, and why Pick is back (lead R36d).
    /// Approved: lead R36d: said for My School's grey shapes, which draw no word.
    static let loading = ShownText("Loading")
    /// Approved: lead R36d: said under Pick's and Search's field while the list of schools is read.
    static let loadingSchools = ShownText("Loading schools")
    /// Approved: lead R36d: the picked school is no longer in the site's directory.
    static let schoolGone = ShownText("Your school isn’t in the list any more. Pick it again.")

    // A saved school the directory no longer has, and the grabber of a panel (lead R37).
    /// Approved: lead R37: after the school's name, over the saved school shown in its place.
    static let isNoLongerListed = ShownText("is no longer listed.")
    /// Approved: lead R37: in the name's place where none was kept.
    static let yourSchool = ShownText("Your school")
    /// Approved: lead R37: in Settings, under such a school's name.
    static let noLongerListed = ShownText("No longer listed")
    /// Approved: lead R37: what VoiceOver says a double tap on the grabber does.
    static let raiseThePanel = ShownText("Raise the panel")
    /// Approved: lead R37: the same, the other way.
    static let lowerThePanel = ShownText("Lower the panel")

    // The card of a school tapped on the map, and a full list of saved schools (lead R38).
    /// Approved: lead R38: on the card, saves that very school.
    static let saveThisSchool = ShownText("Save this school")
    /// Approved: lead R38: before the name of the school that made room for a new home school.
    static let canSaveFive = ShownText("You can save 5 schools, so")
    /// Approved: lead R38: after its name.
    static let wasTakenOff = ShownText("was taken off.")
    /// Approved: lead R38: in the name's place where none was kept.
    static let one = ShownText("one")

    // Who does not make the app, and whose map it draws, at the foot of Settings (the App Store version).
    /// Approved: lead, Dec 26 2026: whose app it is not, and that it can be wrong.
    static let notBySchool = ShownText("Not made by a school or government. It can be late or wrong, so check with your school.")
    /// Approved: the owner, Dec 27 2026: beside Support, what opens the licenses of the map's engine and its letters.
    static let licenses = ShownText("Licenses")
    /// Approved: lead, Dec 26 2026: under it, before the two whose map data the maps are drawn from, each a link.
    static let mapData = ShownText("Map data")
    /// Approved: lead, Dec 26 2026: the first of the two.
    static let openMapTiles = ShownText("OpenMapTiles")
    /// Approved: lead, Dec 26 2026: the second.
    static let openStreetMap = ShownText("OpenStreetMap")

    // When this copy of the app stops opening (lead R39), joined by Words/InstallLines.swift.
    /// Approved: lead R39: before the day this copy stops opening.
    static let thisCopyWorksUntil = ShownText("This copy works until")
    /// Approved: lead R39: between that day and its time.
    static let at = ShownText("at")
    /// Approved: lead R39: sets the notice of the day before.
    static let remindMeTheDayBefore = ShownText("Remind me the day before")
    /// Approved: lead R39: what that notice says.
    static let stopsOpeningTomorrow = ShownText("Snowlight stops opening tomorrow. Install it again to keep it.")

    // The map's key.
    /// Approved: the approved draft-3 drawing (map-full-light.html:59): the site's "Early
    /// dismissal", as the key has room for it.
    static let early = ShownText("Early")
    // The chance's details and its Why page (R36, lane CHANCE), each as approved draft 3 draws it
    // (myschool-chance-light.html "HC", why-chance-light.html "WHY"), and joined to the site's
    // own words only by Words/ChanceDetailLines.swift.
    /// Approved: lead R36, as drawn (HC:53, WHY:75): the badge of a chance from 50%, drawn in capitals.
    static let highChance = ShownText("High chance")
    /// Approved: lead R36, as drawn (HC:57): after how cold it feels.
    static let degree = ShownText("°")
    /// Approved: lead R36, as drawn (HC:63), before how long.
    static let snowForecastIn = ShownText("Snow forecast in")
    /// Approved: lead R36, as drawn (WHY:81).
    static let snowForecastToStart = ShownText("Snow forecast to start")
    /// Approved: lead R36, as drawn (HC:69): the day's alert is out.
    static let active = ShownText("Active")
    /// Approved: lead R37: the day's alert is over, where the drawing says "Active".
    static let over = ShownText("Over")
    /// Approved: lead R36, as drawn (WHY:67), before "Wednesday’s 64%".
    static let countsToward = ShownText("Counts toward")
    /// Approved: lead R36, as drawn (WHY:67, WHY:84), after a weekday, with the site's apostrophe.
    static let possessive = ShownText("’s")
    /// Approved: lead R36, as drawn (WHY:72), after the site's "Why 64%".
    static let question = ShownText("?")
    /// Approved: lead R36, as drawn (WHY:84): "Wednesday’s call".
    static let call = ShownText("call")
    /// Approved: lead R36, as drawn (WHY:84): no status is posted for the day the chance is for.
    static let notPostedYet = ShownText("Not posted yet")

    // The live update a person texts (Screens/LiveCard.swift, Screens/LiveText.swift, ios/Card).
    /// Pending: the button on My School and on a school's page.
    static let textALiveUpdate = ShownText("Text a live update")
    /// Pending: at the card's foot once its school day is over.
    static let dayIsOver = ShownText("That day is over.")
    /// Pending: a card of a newer form than this copy of the app can read.
    static let updateToSee = ShownText("Update Snowlight to see this.")
    /// Pending: a card in a bubble that iOS has not told which one it is.
    static let tapToSee = ShownText("Tap to see this.")
    /// Pending: the button on the picture, for a phone without the app. It is drawn: what a tap does is up to Messages.
    static let tapToSeeLive = ShownText("Tap to see it live")
    /// Pending: before the time that picture was made: "as of Mon 9:20 PM".
    static let asOf = ShownText("as of")
    /// Pending: the last line under it, and the last of what VoiceOver reads.
    static let getForUpdates = ShownText("Get Snowlight for updates")
    /// Pending: the app's place in Messages' own list of apps, where no school is picked.
    static let howToText = ShownText("Open a school in Snowlight, then tap “Text a live update”.")

    // The widgets (Screens/Glance.swift, Words/GlanceLines.swift, ios/Widget).
    /// Approved: lead, Dec 26 2026, in "Nothing posted today": after the number or the status.
    static let today = ShownText("today")
    /// Approved: the same.
    static let tomorrow = ShownText("tomorrow")
    /// Approved: lead, Dec 26 2026: a school day with no status posted and no chance given, before "today", with the time after it.
    static let nothingPostedShort = ShownText("Nothing posted")
    /// Approved: lead, Dec 26 2026: a Saturday or a Sunday, before "today", and alone where the day stands under it.
    static let noSchool = ShownText("No school")
    /// Pending: a day of a long break or at Thanksgiving, before the day's short name.
    static let mostSchoolsOff = ShownText("Most schools off")
    /// Pending: under both, before the day it shows on.
    static let nextChance = ShownText("Next chance")
    /// Pending: what was read is too old to be said, before "since 6:12 PM".
    static let noUpdate = ShownText("No update")
    /// Pending: the same in the round one.
    static let noData = ShownText("No data")
    /// Pending: under it where nothing was ever read.
    static let tapToOpen = ShownText("Tap to open")
    /// Pending: no school is picked: the first line, and the second.
    static let pickASchool = ShownText("Pick a school")
    static let inSnowlight = ShownText("in Snowlight")
    /// Pending: the same in the round one.
    static let pick = ShownText("Pick")
    /// Pending: what VoiceOver says of a chance: "41 percent", "less than 1 percent", "more than 99 percent".
    static let percentSpoken = ShownText("percent")
    static let lessThan = ShownText("Less than")
    static let moreThan = ShownText("More than")
    /// Pending: the widgets' name and what they show, where a person adds one.
    static let widgetName = ShownText("Snow day")
    static let widgetAbout = ShownText("The chance of no school, and the closing once it is posted.")

    // The Home Screen's widget (Screens/Night.swift, Words/NightLines.swift).
    /// Approved: lead, Dec 25 2026, the design's own, the first eight: after the snow's amount, "5 to 8 in of snow".
    static let ofSnow = ShownText("of snow")
    /// "66 of 96 nearby schools".
    static let outOf = ShownText("of")
    static let nearbySchools = ShownText("nearby schools")
    /// A school day with nothing posted, and the line that says so.
    static let notPosted = ShownText("Not posted")
    static let noClosingOnFile = ShownText("No closing on file")
    static let noClosingOrDelay = ShownText("No closing or delay on file")
    /// Before the day school is back.
    static let back = ShownText("Back")
    /// What the gallery says of it, before whose map it is.
    static let nightAbout = ShownText("The chance of no school, and the closing when it is posted.")
    /// Pending: the days off that are no weekend.
    static let winterBreak = ShownText("Winter break")
    static let summerBreak = ShownText("Summer break")
    static let thanksgiving = ShownText("Thanksgiving")
    /// Pending: no school is picked: the line under it.
    static let tapToPick = ShownText("Tap to pick")
    /// Pending: the widget's own editor: the school it is of. The one that follows the app is "My School", as its tab is.
    static let nightSchool = ShownText("School")
    /// Approved: lead, Dec 25 2026: the names of its three looks, and what the editor calls them.
    static let nightMap = ShownText("Night map")
    static let snowHill = ShownText("Snow hill")
    static let lightBeams = ShownText("Light beams")
    static let homeLook = ShownText("Look")
    /// Approved: lead, Dec 26 2026: what the gallery says of the two others.
    static let hillAbout = ShownText("A snowflake that fills up with the chance of no school. It is full when school is closed.")
    static let beamsAbout = ShownText("A light over your school, as high as the chance of no school. It has no end when school is closed.")

    // The question about a person's age, before alerts or friends (Screens/AgeQuestion.swift).
    /// Pending: the question.
    static let ageAsks = ShownText("When were you born?")
    /// Pending: the line under it.
    static let ageNote = ShownText("This stays on your iPhone.")
    /// Pending: the two fields with nothing picked, and the button.
    static let ageMonth = ShownText("Month")
    static let ageYear = ShownText("Year")
    static let ageGo = ShownText("Next")

    // My School's season card, for a school with no day counted.
    /// The brief's.
    static let noDaysFound = ShownText("No closed, late or remote days found")

    // The menu of the map's layers button (Screens/MapLive.swift MapControls), and the map of tomorrow's chances.
    /// The brief's.
    static let closingsToday = ShownText("Closings today")
    /// The brief's.
    static let chanceForTomorrow = ShownText("Chance for tomorrow")
    /// The brief's.
    static let roads = ShownText("Roads")
    /// PENDING OWNER: what VoiceOver says of the button.
    static let mapLayers = ShownText("Map layers")
    /// PENDING OWNER: after a number, in that map's key: "10%+".
    static let orMore = ShownText("%+")
    /// PENDING OWNER: in the place of the key, where no school has a chance of 10% or more.
    static let noChanceTomorrow = ShownText("No chance of 10% or more tomorrow.")

    // A person's own picture of a school, in Settings (Screens/PictureMenu.swift).
    /// The three are the brief's.
    static let addPicture = ShownText("Add a picture")
    static let removePicture = ShownText("Remove picture")
    static let pictureStays = ShownText("Only on this iPhone. We never see it.")
    /// Pending: with a picture there, in the place of the first; what VoiceOver calls the menu; and for a photo that cannot be opened.
    static let changePicture = ShownText("Change picture")
    static let picture = ShownText("Picture")
    static let pictureFailed = ShownText("That picture can’t be used. Try another one.")

    // Friends in Call it (Screens/FriendsModel.swift, Words/FriendsLines.swift).
    /// Approved: the friends in Call it: the list's title.
    static let friends = ShownText("Friends")
    /// Pending: the row that starts a group.
    static let friendsPlay = ShownText("Play with friends")
    /// Pending: for a person under 13.
    static let friendsTooYoung = ShownText("Friends is for people 13 and older.")
    /// Pending: before anything is sent: one line, and behind its "?" all of it.
    static let friendsSeeShort = ShownText("Friends see your pick, streak and flakes.")
    static let friendsMore = ShownText("What friends see")
    static let friendsSee = ShownText("Your friends will see your name, your pick, your streak and your flakes. We keep them on our server until you leave or the school year ends.")
    /// Pending: the same, before a group is made.
    static let friendsSchoolStays = ShownText("We don’t keep your school with it. The link you send does name it. Up to ten people can be in a group.")
    /// Pending: the same, before one is joined.
    static let friendsSchoolNotKept = ShownText("We don’t keep your school with it.")
    /// Pending: over the field a person types what the group calls them in. It asks for no real name.
    static let friendsNameLabel = ShownText("Nickname")
    /// Pending: the button beside it, for a made-up one.
    static let friendsPickAnother = ShownText("Pick another")
    /// Pending: the line under it.
    static let friendsNickname = ShownText("Use a nickname, not your full name.")
    /// Pending: the button.
    static let friendsMake = ShownText("Make a group")
    /// Pending: once the group is there: the title, and the line under it.
    static let friendsReady = ShownText("Your group is ready")
    static let friendsSendLink = ShownText("Send it only to people you know.")
    /// Pending: the button that opens the share sheet.
    static let friendsInvite = ShownText("Invite a friend")
    /// Pending: under it, where the tap makes a new link.
    static let friendsNewLink = ShownText("A new link ends the old one.")
    /// Pending: the button that closes a sheet.
    static let friendsDone = ShownText("Done")
    /// Pending: an invitation: the title.
    static let friendsJoinThis = ShownText("Join this group?")
    /// Pending: the button.
    static let friendsJoin = ShownText("Join")
    /// Pending: an invitation with five schools saved.
    static let friendsFiveSchools = ShownText("You have five schools. Take one out first.")
    /// Pending: an invitation whose school did not come.
    static let friendsNoSchool = ShownText("We can’t load this group right now.")
    /// Pending: an invitation while in a group.
    static let friendsInAGroup = ShownText("Leave your own group first.")
    /// Pending: what a friend gets, before the link.
    static let friendsInvites = ShownText("Call snow days with me on Snowlight:")
    /// Pending: a friend's row: no pick for the day.
    static let friendsNoPick = ShownText("No pick yet")
    /// Pending: the person's own row.
    static let friendsYou = ShownText("You")
    /// Pending: in Settings, before the person's name.
    static let friendsKnowYouAs = ShownText("Your friends see you as")
    /// Pending: the button under it, and the title of its sheet.
    static let friendsChangeName = ShownText("Change name")
    /// Pending: the button, here and in Settings.
    static let friendsLeave = ShownText("Leave the group")
    /// Pending: before a person leaves.
    static let friendsLeaves = ShownText("We delete your picks, streak and flakes. Your own game stays.")
    /// Pending: the button, once the person has picked.
    static let friendsSeePicks = ShownText("See their picks")
    /// Pending: under it, and what VoiceOver says there, before the time.
    static let friendsLocks = ShownText("This locks your pick")
    static let friendsAllShow = ShownText("Everybody’s picks show at")
    /// Pending: a pick the server does not have.
    static let friendsCantSee = ShownText("Your friends can’t see your pick yet.")
    /// Pending: a pick that came after 9 PM.
    static let friendsTooLate = ShownText("Your pick came too late for your friends to see.")
    /// Pending: another school is shown than the group's.
    static let friendsGroupCalls = ShownText("Your group calls")
    static let friendsAnotherSchool = ShownText("Your group calls another school.")
    /// Pending: the group is gone.
    static let friendsOver = ShownText("You’re not in a group anymore.")
    /// Pending: a held row: a name of one's own.
    static let friendsNameOnlyYou = ShownText("Name only you see")
    /// Pending: a held row.
    static let friendsReport = ShownText("Report")
    /// Pending: a held row, for the one who made the group.
    static let friendsRemove = ShownText("Remove from group")
    /// Pending: before somebody is taken out.
    static let friendsRemoves = ShownText("They can’t come back. Your link stops working.")
    /// Pending: the button under a name.
    static let friendsSave = ShownText("Save")
    /// Pending: no app for mail on this phone, before the address.
    static let friendsNoMail = ShownText("Write to us at")
    /// Pending: after it, before the friend's code.
    static let friendsWithCode = ShownText("with this code:")
    /// Pending: the server did not answer.
    static let friendsNoAnswer = ShownText("We can’t connect right now. Try again soon.")
    /// Pending: friends are switched off.
    static let friendsNotNow = ShownText("Friends isn’t open right now.")
    /// Pending: an invitation that is over.
    static let friendsNoCode = ShownText("This link is over. Ask for a new one.")
    /// Pending: an invitation to a group of ten.
    static let friendsFull = ShownText("This group has ten people already.")
    /// Pending: no room for more.
    static let friendsFullHouse = ShownText("Friends is full right now.")
    /// Pending: a name the server turned down: somebody has it; it is not one to have, and no reason; its length; its signs.
    static let friendsNameTaken = ShownText("Somebody has that name.")
    static let friendsNameBlocked = ShownText("Try another name.")
    static let friendsNameLength = ShownText("2 to 20 letters.")
    static let friendsNameLetters = ShownText("Use letters and up to 4 numbers.")
    /// Pending: an invitation of a group one was taken out of.
    static let friendsRemoved = ShownText("You can’t join this group again.")
    /// Pending: too many tries.
    static let friendsSlowDown = ShownText("Too many tries. Try again later.")

    // Alerts (Screens/AlertsModel.swift) and the storm card (Screens/StormFace.swift).
    /// Pending: Settings: the section's heading.
    static let alertsTitle = ShownText("Alerts")
    /// Pending: the button, in Settings and on My School (the brief's words).
    static let alertsTurnOn = ShownText("Turn on alerts")
    /// Pending: the one line under it, before iOS asks.
    static let alertsNote = ShownText("We keep your schools, not your name.")
    /// Pending: the whole of it, behind the "?" (the brief's words).
    static let alertsKept = ShownText("We keep an address for your iPhone and your schools on our server to send these. No name, no account.")
    /// Pending: the "?", as VoiceOver says it.
    static let alertsMore = ShownText("More about alerts")
    /// Pending: the server or Apple gave no answer, or no place (the brief's words).
    static let alertsCant = ShownText("Alerts can’t be turned on right now. Try again later.")
    /// Pending: for somebody younger.
    static let alertsYoung = ShownText("Alerts are for people 13 and older.")
    /// Pending: iOS lets the app show none, over "Open Settings".
    static let alertsBlocked = ShownText("Off in iPhone Settings.")
    /// Pending: a choice (the site's words, copy-notify.ts).
    static let alertsPosted = ShownText("Closings and delays")
    /// Pending: a choice (the site's words).
    static let alertsChance = ShownText("Chance alerts")
    /// Pending: the three steps under it.
    static let alertsReach = ShownText("When it reaches")
    /// Pending: the same for VoiceOver (the site's words).
    static let alertsReachSpoken = ShownText("Alert when the chance reaches")
    /// Pending: a choice (the site's words).
    static let alertsEvening = ShownText("Evening check")
    /// Pending: its time (the site's words).
    static let alertsSendAt = ShownText("Send at")
    /// Pending: the heading of the two times (the site's words).
    static let alertsQuiet = ShownText("Quiet hours")
    /// Pending: what they hold back, behind the "?".
    static let alertsQuietHolds = ShownText("No chance alerts in your quiet hours. Closings still come.")
    /// Pending: the first of the two times.
    static let alertsQuietFrom = ShownText("From")
    /// Pending: the same for VoiceOver (the site's words).
    static let alertsQuietFromSpoken = ShownText("Quiet hours start")
    /// Pending: the second.
    static let alertsQuietTo = ShownText("To")
    /// Pending: the same for VoiceOver (the site's words).
    static let alertsQuietToSpoken = ShownText("Quiet hours end")
    /// Pending: a choice (the brief's words).
    static let alertsStorm = ShownText("Storm mornings")
    /// Pending: the line under it.
    static let alertsStormNote = ShownText("On your Lock Screen from 5 AM")
    /// Pending: when one comes, behind the "?".
    static let alertsStormMore = ShownText("Storm mornings are for your home school, when its chance is 30% or more.")
    /// Pending: the button that ends them.
    static let alertsTurnOff = ShownText("Turn off alerts")
    /// Pending: a change that did not reach the server.
    static let alertsNotSaved = ShownText("Not saved yet. We’ll try again.")
    /// Pending: off, and the server could not be told yet.
    static let alertsNotGone = ShownText("Still turning off. We’ll try again.")
    /// Pending: the whole of it, behind the "?".
    static let alertsNotGoneMore = ShownText("Alerts are off. Our server still has your iPhone’s address. Snowlight tries again when you open it.")
    /// Pending: an alert on a Lock Screen that hides what alerts say (the brief's words).
    static let alertsHidden = ShownText("School alert")
    /// Pending: the storm card's line, before its time (the brief's words).
    static let stormMorning = ShownText("Storm morning")
    /// Pending: the storm card, from two on (the brief's words).
    static let stormNearby = ShownText("Nearby districts are posting closings.")
    /// Pending: the storm card's stops (the brief's words).
    static let stormEvening = ShownText("Evening")
    /// Pending: the storm card's stops (the brief's words).
    static let stormMidnight = ShownText("Midnight")
    /// Pending: the storm card's stops (the brief's words).
    static let stormNow = ShownText("Now")
    /// Pending: the storm card's stops (the brief's words).
    static let stormCall = ShownText("School’s call")
}
