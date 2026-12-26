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
    // The four tabs, in the order the owner ruled.

    /// Approved: owner ruling, the four tabs.
    static let mySchool = ShownText("My School")
    /// Approved: owner ruling, the four tabs.
    static let map = ShownText("Map")
    /// Approved: owner ruling, the four tabs.
    static let callIt = ShownText("Call it")
    /// Approved: owner ruling, the four tabs.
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
    /// Approved: the drawing ("36% open").
    static let callItRest = ShownText("open")
    /// Approved: the drawing, the second tile; the first is the site's "Closed".
    static let callItOpen = ShownText("Open")
    /// Approved: the drawing ("Win 156 flakes").
    static let callItWin = ShownText("Win")
    /// Approved: the drawing.
    static let callItFlakes = ShownText("flakes")
    /// Approved: lead, Dec 25 2026 (lane callit4), one of them, as after a sale once the chance is nearly gone ("Sold for 1 flake.").
    static let callItFlake = ShownText("flake")
    /// Approved: the owner's yes to the pictures of putting flakes on a pick, Dec 25 2026, first under the tiles.
    static let callItFree = ShownText("Your pick is free.")
    /// Approved: lead, Dec 25 2026 (lane callit4), after it, while no side is picked and flakes could go on one.
    static let callItThenPut = ShownText("Then you can put flakes on it.")
    /// Approved: the drawing.
    static let callItNoCash = ShownText("Flakes have no cash value.")
    /// Approved: the owner's yes to those pictures, over the amounts, before the side ("Put flakes on Closed?").
    static let callItPutFlakesOn = ShownText("Put flakes on")
    /// Approved: the owner's yes to those pictures, the button for the amount chosen ("Put 100 on Closed").
    static let callItPut = ShownText("Put")
    /// Approved: the owner's yes to those pictures, under that button.
    static let callItLoses = ShownText("A wrong pick loses them.")
    /// Approved: the owner's yes to those pictures, after it, before the time picks close.
    static let callItSellUntil = ShownText("You can sell until")
    /// Approved: the owner's yes to those pictures, with flakes on ("The chance went from 64% to 79%.").
    static let callItWentFrom = ShownText("The chance went from")
    /// Approved: lead, Dec 25 2026 (lane callit4), the same with the flakes on Open, where the title over it names the side the chance is not of.
    static let callItNoSchoolWentFrom = ShownText("The chance of no school went from")
    static let callItTo = ShownText("to")
    /// Approved: the owner's yes to those pictures, the button that sells them, before the price.
    static let callItSellFor = ShownText("Sell for")
    /// Approved: the owner's yes to those pictures, with flakes on, under the side that is not picked.
    static let callItSellToSwitch = ShownText("Sell to switch")
    /// Approved: lead, Dec 25 2026 (lane callit4), after a sale, before the price; in the row of a sold pick too.
    static let callItSoldFor = ShownText("Sold for")
    /// Approved: lead, Dec 25 2026 (lane callit4), after it ("Sold for 123 flakes. Your pick still counts.").
    static let callItStillCounts = ShownText("Your pick still counts.")
    /// Approved: lead, Dec 25 2026 (lane callit4), while the closings file is not live, so nothing goes on and nothing is sold.
    static let callItPaused = ShownText("Flakes are paused until the next update comes in.")
    /// Approved: lead, Dec 26 2026: in its place once a closing was seen for the day and is gone again, before the day: no update brings
    /// the flakes back then.
    static let callItWasUp = ShownText("A closing was up for")
    /// Approved: lead, Dec 26 2026: right after the day ("A closing was up for Tuesday, so flakes are locked.").
    static let callItFlakesLocked = ShownText(", so flakes are locked.")
    /// Approved: lead, Dec 25 2026 (lane callit4), at a second school on one evening, before the day.
    static let callItElsewhere = ShownText("You already put flakes on another school for")
    /// Approved: lead, Dec 25 2026 (lane callit4), from the thirteenth evening on (`CallIt.eveningsMost`).
    static let callItUsed = ShownText("You’ve used your 12 evenings with flakes this school year. Picks stay free.")
    /// Approved: the drawing ("Picked Closed").
    static let callItPicked = ShownText("Picked")
    /// Approved: the drawing: read by VoiceOver before the flame's number.
    static let callItStreak = ShownText("Streak")
    /// Approved: lead R36, before the time picks close, "9:00 PM" on the reader's clock.
    static let callItCloses = ShownText("Picks close at")
    /// Approved: the drawing's own full stop, after that time.
    static let callItStop = ShownText(".")
    /// Approved: lead, Dec 26 2026: what a pick is settled by: the closings found, which are not every one posted. It was "Settled by the
    /// closings we find.", which a child does not read at once.
    static let callItSettles = ShownText("The closings we find decide it.")
    /// Approved: the owner's yes to those pictures, after it while flakes are on.
    static let callItWillAsk = ShownText("If we find none, we’ll ask you.")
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
    /// Approved: lead, Dec 24 2026, where no pick can be made: the site's wait line said of the
    /// pick, its day after it ("on Sunday", "Sunday, Jan 3").
    static let callItNext = ShownText("Your next pick shows up here")
    /// Approved: lead, Dec 24 2026, before the weekday it shows on, as the site's wait line has it.
    static let callItOn = ShownText("on")
    /// Approved: lead, Dec 24 2026, on that day itself, as the site's wait line has it.
    static let callItLater = ShownText("later today")
    /// Approved: lead, Dec 24 2026, where no day can be named, as the site's own fallback ended then.
    static let callItBeforeSchool = ShownText("the day before school")
    /// Approved: lead R36, over the last picks, where the drawing has "Friends".
    static let callItList = ShownText("Your picks")
    /// Approved: lead, Dec 25 2026 (lane callit2), under it, before how many the person had right this school year ("Right this year:
    /// you 12 of 15, the forecast 13 of 15.").
    static let callItYear = ShownText("Right this year: you")
    /// Approved: lead, Dec 25 2026 (lane callit2), right after those, before how many the forecast had right.
    static let callItForecasts = ShownText(", the forecast")
    /// Approved: lead, Dec 25 2026 (lane callit2), under that line, before the most right picks in a row there have been, where that
    /// is more than the flame says.
    static let callItBest = ShownText("Best streak")
    /// Approved: lead R36, before the flakes a right pick brought.
    static let callItWon = ShownText("Won")
    /// Approved: lead R36, before the flakes a wrong pick cost.
    static let callItLost = ShownText("Lost")
    /// Approved: lead, Dec 26 2026: before the flakes given back for a day that could not be told ("Got back 100"), as "Won" and "Lost" stand
    /// before theirs. It was "100 back".
    static let callItBack = ShownText("Got back")
    /// Approved: the owner's yes to the pictures of putting flakes on a pick, Dec 25 2026: a right pick with none on it.
    static let callItRowRight = ShownText("Right")
    /// Approved: lead, Dec 25 2026 (lane callit4), a wrong pick with no flakes on it.
    static let callItRowWrong = ShownText("Wrong")
    /// Approved: lead, Dec 25 2026 (lane callit4), a day that could not be told, with no flakes on its pick.
    static let callItRowNoCount = ShownText("Doesn’t count")
    /// Approved: lead, Dec 25 2026 (lane callit2), in the same place on the row of a pick that waits.
    static let callItWaiting = ShownText("Waiting")
    /// Approved: lead, Dec 26 2026: lane app-one, over the page of a school with nothing to ask, while a pick with flakes at another waits.
    static let callItAsksElsewhere = ShownText("Your pick at another school is waiting for your answer.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the result of a right Closed, before its day ("You got Tuesday right. Won 156 flakes.").
    static let callItYouGot = ShownText("You got")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that day.
    static let callItRight = ShownText("right.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the result of a right Open, before its day ("Your pick for Tuesday won 278 flakes."):
    /// no closing was found, which does not tell that the school was open.
    static let callItYourPick = ShownText("Your pick for")
    /// Approved: lead, Dec 25 2026 (lane callit2), after that day, before what it won.
    static let callItPickWon = ShownText("won")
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
    /// Approved: lead, Dec 25 2026 (lane callit2), over the six lines a person reads until their first pick has settled, where
    /// "Your picks" goes after it.
    static let callItWorks = ShownText("How it works")
    /// Approved: lead, Dec 25 2026 (lane callit4), the first of them: when a pick is made, of what, and that it costs nothing.
    static let callItWorksPick = ShownText("The evening before a school day, call Closed or Open. It’s free.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the second: when flakes can go on, and how many (`CallIt.chances`, `amounts`, `quarter`, `eveningsMost`).
    static let callItWorksPut = ShownText("When the chance of no school is 20% to 80%, you can put flakes on your pick: 50 to 500, up to a quarter of what you have. That’s once an evening, on up to 12 evenings a school year.")
    /// Approved: lead, Dec 26 2026: the third, whose end was "at a price that follows the chance.": what they bring, and what they are sold for.
    static let callItWorksWin = ShownText("A right pick wins them back and more. A wrong one loses them. Until picks close you can sell them. When your side’s chance goes up, so does the price. When it goes down, the price drops too.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the fourth: which side a posting is, that it has to be found, and who is asked where none is.
    static let callItWorksSides = ShownText("Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal. But if we find nothing and there are flakes on your pick, we ask you.")
    /// Approved: lead, Dec 25 2026 (lane callit4), the fifth: what flakes are, and are not (`CallIt.least`).
    static let callItWorksPoints = ShownText("Flakes are points for this game only. You can’t buy them, and they have no cash value. If you run low, you’re back at 200.")
    /// Approved: lead, Dec 25 2026 (lane callit2), the sixth: the flame's number, "Streak 4" to VoiceOver.
    static let callItWorksStreak = ShownText("The flame is your streak of right picks in a row. Skip a day and it stays.")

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
    /// PENDING OWNER: under the tab's name while no school is picked: what My School shows.
    static let mySchoolShows = ShownText("See if your school is closed, and the chance of no school.")
    /// PENDING OWNER: the same on the Map tab, which only a debug launch that makes no map shows.
    static let mapShows = ShownText("See schools closing across the country, live.")
    /// PENDING OWNER: the same on Call it.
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
    /// Pending: under the picture, for a phone without the app, whose picture stays as it was sent.
    static let latestAt = ShownText("Latest at snowlightmap.com")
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
    static let ageNote = ShownText("This stays on your iPhone. We don’t keep the date or send it anywhere.")
    /// Pending: the two fields with nothing picked, and the button.
    static let ageMonth = ShownText("Month")
    static let ageYear = ShownText("Year")
    static let ageGo = ShownText("Next")

    // Friends in Call it (Screens/FriendsModel.swift, Words/FriendsLines.swift).
    /// Approved: the friends in Call it: the list's title.
    static let friends = ShownText("Friends")
    /// Pending: the row that starts a group, and the line under it.
    static let friendsPlay = ShownText("Play with friends")
    static let friendsUpTo = ShownText("Up to ten people, one school.")
    /// Pending: for a person under 13.
    static let friendsTooYoung = ShownText("Friends is for people 13 and older. You can still play on your own.")
    /// Pending: before anything is sent.
    static let friendsSee = ShownText("Your friends will see your pick, your streak and your flakes. We keep them on our server under a made-up name, until you leave or the school year ends.")
    /// Pending: the same, before a group is made.
    static let friendsSchoolStays = ShownText("We don’t keep your school with it. The link you send does name it, so send it only to people you know.")
    /// Pending: the same, before one is joined.
    static let friendsSchoolNotKept = ShownText("We don’t keep your school with it.")
    /// Pending: over the made-up name.
    static let friendsYourName = ShownText("Your name in the group")
    /// Pending: the button beside it.
    static let friendsPickAnother = ShownText("Pick another")
    /// Pending: the button.
    static let friendsMake = ShownText("Make a group")
    /// Pending: once the group is there: the title, and before the day.
    static let friendsReady = ShownText("Your group is ready")
    static let friendsSendLink = ShownText("Send the link to people you know. It works until")
    /// Pending: the button that opens the share sheet.
    static let friendsInvite = ShownText("Invite a friend")
    /// Pending: the button that closes a sheet.
    static let friendsDone = ShownText("Done")
    /// Pending: an invitation: the title.
    static let friendsJoinThis = ShownText("Join this group?")
    /// Pending: before the school's name.
    static let friendsItCalls = ShownText("It calls")
    /// Pending: the button.
    static let friendsJoin = ShownText("Join")
    /// Pending: an invitation with five schools saved.
    static let friendsFiveSchools = ShownText("You have five schools. Take one out first.")
    /// Pending: an invitation whose school did not come.
    static let friendsNoSchool = ShownText("We can’t load this group’s school right now. Try again in a bit.")
    /// Pending: an invitation while in a group.
    static let friendsInAGroup = ShownText("You’re in a group already. Leave it first.")
    /// Pending: what a friend gets, before the link.
    static let friendsInvites = ShownText("Call snow days with me on Snowlight:")
    /// Pending: a friend's row: no pick for the day.
    static let friendsNoPick = ShownText("No pick yet")
    /// Pending: the person's own row.
    static let friendsYou = ShownText("You")
    /// Pending: at the list's foot, before the made-up name.
    static let friendsKnowYouAs = ShownText("Your friends see you as")
    /// Pending: the button, here and in Settings.
    static let friendsLeave = ShownText("Leave the group")
    /// Pending: before a person leaves.
    static let friendsLeaves = ShownText("This deletes your picks, streak and flakes from our server. Your own game stays.")
    /// Pending: a group of one.
    static let friendsNobodyHere = ShownText("It’s just you so far. Send the link to a friend.")
    /// Pending: nobody else has picked.
    static let friendsNobodyPicked = ShownText("None of your friends have picked yet.")
    /// Pending: how many have picked, the number before the second.
    static let friendsOneHas = ShownText("1 friend has picked.")
    static let friendsHave = ShownText("friends have picked.")
    /// Pending: after it, before the person's own pick.
    static let friendsPickToSee = ShownText("Pick to see what they said.")
    /// Pending: the button, once the person has picked.
    static let friendsSeePicks = ShownText("See their picks")
    /// Pending: under it, before the time.
    static let friendsThenStays = ShownText("Then you can’t change your pick. Everybody’s picks show at")
    /// Pending: once the person has looked.
    static let friendsStays = ShownText("You saw their picks, so yours stays.")
    /// Pending: a pick the server does not have.
    static let friendsCantSee = ShownText("Your friends can’t see this pick yet.")
    /// Pending: a pick that came after 9 PM.
    static let friendsTooLate = ShownText("Your pick got there too late for your friends to see it.")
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
    static let friendsRemoves = ShownText("They can’t come back, and the link you sent stops working.")
    /// Pending: the button under a name of one's own.
    static let friendsSave = ShownText("Save")
    /// Pending: no app for mail on this phone, before the address.
    static let friendsNoMail = ShownText("Write to us at")
    /// Pending: after it, before the friend's code.
    static let friendsWithCode = ShownText("with this code:")
    /// Pending: the server did not answer.
    static let friendsNoAnswer = ShownText("We can’t reach our server. Try again in a bit.")
    /// Pending: friends are switched off.
    static let friendsNotNow = ShownText("Friends isn’t open right now.")
    /// Pending: an invitation that is over.
    static let friendsNoCode = ShownText("This link doesn’t work anymore. Ask your friend for a new one.")
    /// Pending: an invitation to a group of ten.
    static let friendsFull = ShownText("This group has ten people already.")
    /// Pending: no room for more.
    static let friendsFullHouse = ShownText("Friends is full right now.")
    /// Pending: the name went to somebody else.
    static let friendsNameTaken = ShownText("That name is taken in this group. Here’s another one.")
    /// Pending: an invitation of a group one was taken out of.
    static let friendsRemoved = ShownText("You can’t join this group again.")
    /// Pending: too many tries.
    static let friendsSlowDown = ShownText("That was a lot of tries. Try again later.")
}
