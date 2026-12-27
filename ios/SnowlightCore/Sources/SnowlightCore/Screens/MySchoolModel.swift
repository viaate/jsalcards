// The model of the My School screen (M1 4.2): everything the screen may show, as values,
// in the order the approved draft 3 stacks it: the tabs, the callout over the map, the
// school's header, its status, its season card. Every site line, note part or name part the
// screen does not draw is listed in `held`, so nothing the site says is lost without a trace.
//
// The rule (PLAN section 4; M0 item 40): the big status is the school's MAP DAY's row
// (`mySchoolDays`), so it is always the school's light on the site's map (`litStatus`). Every
// status is drawn (route step 9, sheet D's D2, approved in R28): its word, for a late start or an
// early dismissal the site's own fact line, the day and when it was posted. The other days the
// site has a line for (today or tomorrow, and the days after) are drawn too (route step 12, sheet
// D's D4, approved in R28): a card a day under what leads (D4a, D4b), or, where the chance leads,
// a line a day under the school's name (D4c). Where only the other of today and tomorrow is posted
// and no chance leads, its line stands where the big word would (D4d: "Closed tomorrow", posted
// before 3:30 PM; and "Closed today" in the evening after a closed day with no chance).
//
// The whole of the site's note is drawn (route step 13, sheet D's D8 in its details form): when it
// was posted beside the day, as draft 3 draws it, and "Checked by Snowlight" and the reason in
// the draft's details line under it, before the details the listings state; and the campus cut off
// the school's name stands under it.
//
// The chance (PLAN section 4, rule C; route-to-phone step 1b): the site's chance section's
// headline (Words/ChanceLines.swift) for the first of today and tomorrow that no posted row
// decides and that is not under way, from the predictions file. What leads the screen, first
// match wins (PLAN section 4): the big status; else the chance; else the other posted day;
// else the line that nothing is posted; else, with no closings file, that the data cannot be
// reached. The chance is drawn where it leads (route step 6): its number, its sign, its line and
// its late start's line, as sheet D's D1 and D1b draw them (the owner approved both, LEAD-RULINGS
// R28), its details (the night, the rows, the why: Screens/ChanceDetails.swift), with the chance's own
// marker and chip over the map; the model hands no season card under it, as the approved
// chance page draws none (R27 Q2 (b)), and holds it. A chance that does not lead (another
// day's, beside a status) is drawn as the first card under the status (route step 12, sheet D's
// D1c, approved in R28: R27 Q2 (a)): its weekday, its number, "Chance of no school" and, where the
// site gives one, its late start. As the renders draw that card, it has one reason under its
// line, the way to its Why page (its details are the same as a leading chance's) and, while the
// site shows the night's chart, the night's bars. Where the next day the file could give a chance
// for is no school day, a card with the site's own line on when the next chance shows stands in its
// place (`WaitCard`).
//
// Beside a posted status stands its own day's forecast (`Weather`): its snow, else its ice, else how
// cold it is forecast to feel (Words/DayWeatherLines.swift).
//
// Nothing posted (route step 9, sheet D's D3, approved in R28): where the file has no row for
// the school's today and tomorrow and no chance leads, the owner's line "No closing or delay on
// file" (owner question 2c), never "open", with the day the map is about under it, and, where
// the site gives it, the site's own line on when the next chance shows (`waitLine`,
// app/school.ts schoolView: no chance, no row for any day and `waitsForNextDay`). Over the map
// stands the marker of a school nothing lights, with its name and no chip. Where the school's day
// cannot be told at all (`Lead.held`: its zone is not known in the hours when that matters), the
// screen is D3's page without its claim: the name, the season card and the update line, as the
// site's panel then stands with no status line, never a tab with nothing on it.
//
// The first read and the update line (route step 8, sheet D's D5 and D6, approved in R28):
// until the first read of both the closings and the predictions file has ended (the site's
// `settled`, State/LiveHold.swift), the screen leads with `loading` and hands nothing of the
// school, as the site's skeleton shows "the shape of what is coming, without words"; once it
// has, with no closings file had and no chance to lead, it leads with the owner's line
// "Snowlight can’t reach its data right now." (R28, owner question 14) and hands nothing
// else. The site's update line of the closings file (`updateState`: "Live · 6:55 AM",
// "Updated 6:42 AM", "Offline · Updated 6:42 AM") stands at the foot of the panel, in D6's
// place, on every page that draws the school, as the site shows it beside every panel: the
// owner's answer to question 15 is that this line shows the screen is current, and R36 draws
// every part real data can reach. Where the chance leads it stands right under the chance instead
// (lead R39), after "Not posted yet" (`posting`), so that both are seen at once on a small phone. A
// fixture handed as it is (no reads) is had whole, settled, and tells no update line.
//
// "Not posted yet" is said, there and on the Why page, only where it is known to be so: the chance
// leads, the closings file is of the school's own directory and can say its day, and the update
// line calls that file live. An old file, one held since the phone went offline or one of another
// directory says nothing of what is posted by now, and then the update line stands alone.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes and
// makes no ShownText: every word comes from Words/ (the site's words and lines, and the app
// words and formats of the lead's rulings).

/// A status, as a view may know it (the file's codes 0 to 3).
public enum StatusKey: Equatable, Hashable, Sendable, CaseIterable {
    case closed
    case delayed
    case remote
    case earlyDismissal
}

/// What the My School screen shows.
public struct MySchoolModel: Equatable, Sendable {
    /// The four tab titles, first to last.
    public let tabs: [ShownText]
    /// The name over the school's marker on the map, and its status chip, if it has one; nil where
    /// the record has no shown name, and where the lead draws no header.
    public let callout: Callout?
    /// The panel's header; nil where the lead draws none: while the first reads are on their
    /// way (`loading`) and where the app cannot reach its data (`cantReach`), as sheet D's D5
    /// draws them. Every other lead has it, a held one too, so no lead leaves the screen empty.
    public let header: Header?
    /// The lines of the other posted days, under the school's name, where the chance leads
    /// (sheet D's D4c), earliest first; empty under every other lead, which draws `cards`.
    /// "Nothing posted today", over the other posted days' lines: tomorrow's chance leads from 7:30 AM, and until
    /// 3:30 PM the page would say nothing of the day the school is in; nil where it does, or where that is not known.
    public var unposted: ShownText? = nil
    public let bands: [DayBand]
    /// The big status, or why it is not drawn.
    public internal(set) var lead: Lead
    /// What stands under the line that the data cannot be reached (Screens/WaitingModel.swift); nil under every other
    /// lead.
    public internal(set) var retry: Retry? = nil
    /// "Still loading. This is taking longer than usual.": under the shapes of `Lead.loading` once they have stood for a
    /// while; nil before then and under every other lead.
    public internal(set) var slow: ShownText? = nil
    /// The site's chance of no school, for its day; nil exactly where the site's panel gives
    /// no chance section. Drawn where it leads (`Lead.chance`), and in a card beside a status
    /// (`chanceCard`), where it is another day's (a chance never stands beside a status posted
    /// for its own day).
    public let chance: Chance?
    /// How easily the school closes next to those nearby, right under the day's answer (Screens/HabitBlock.swift); nil where
    /// nothing is known of it, and on a day that is no day for it (Days/HabitDay.swift).
    public internal(set) var habit: HabitBlock? = nil
    /// What the page has a use for of the past, for State/PastRun.swift to read.
    public internal(set) var past: PastWants = PastWants()
    /// The card of a chance that does not lead (sheet D's D1c): what it says besides the chance.
    public let chanceCard: ChanceCard?
    /// In that card's place, when the next chance shows: beside a posted status, where the file has
    /// no school day ahead. Nil wherever there is a chance, and where no day can be named.
    public internal(set) var waitCard: WaitCard? = nil
    /// The other posted days, a card each, earliest first (sheet D's D4a and D4b); empty where
    /// the chance leads.
    public let cards: [DayCard]
    /// The season card; nil where the site's panel has no season line, and where the chance
    /// leads, since the approved chance page draws none (held: `HeldPart.season`).
    public let season: Season?
    /// The season card's strip of days, under its counts: nil where the season file has no dates, and
    /// where there is no season card.
    public internal(set) var strip: SeasonStrip? = nil
    /// The school's phone and address, at the page's foot (lead R39): each where the directory gives it;
    /// empty where the lead draws no header.
    public internal(set) var facts: [Fact] = []
    /// "Not posted yet": where the chance leads and a live closings file of the school's own
    /// directory has no row for its day. Nil wherever that is not known.
    public internal(set) var posting: ShownText? = nil
    /// The update line of the closings file shown (the site's `updateState`, state/
    /// freshness.ts:70-86: "Live · 6:55 AM", "Updated 6:42 AM", "Offline · Updated 6:42 AM"),
    /// drawn at the foot of the panel, where sheet D's D6 draws it, on every page that draws the
    /// school, but under the chance where that leads (`freshness`). Nil with no reads (a fixture as
    /// it is), no closings file, no viewer's clock or a stamp the site's line refuses. Where the data cannot be
    /// reached it is of the closings file the phone keeps, if any: when Snowlight last got through.
    public internal(set) var update: ShownText?
    /// What the share button at the page's top hands over (lead R39); nil where the lead draws no header.
    /// It is drawn nowhere on the page, so its words are none of the page's (Words/ShareLines.swift).
    public internal(set) var share: SchoolShare? = nil
    /// The live update a person can text of the school (Screens/LiveText.swift): the card of the day the page leads
    /// with, or of the next school day where nothing is on file; nil where nothing is said of its day. It is
    /// drawn nowhere on the page either.
    public internal(set) var text: LiveText? = nil
    /// Which of the draft's rests the panel takes.
    public let rest: PanelRest
    /// Every site line, note part or name part the screen does not draw.
    public let held: [HeldPart]
    /// The school the page is of, in the edition of the directory its record is of (`nearby`).
    var place: SchoolPlace? = nil
    /// The next instant the model can change on its own, the site's panel's next turn
    /// (`panelTurn`, school.ts watchSchool's `turn`): the earlier of the chance's turn (7:30 AM
    /// or the buses) and the map's (the school's next 3:30 PM or midnight); nil where no clock
    /// can be read; and, while the update line calls the file live, the moment it stops (the
    /// site's UpdateTime: twenty minutes after the file was made, or after the app took it,
    /// whichever is first, and one millisecond on). Wired to a clock in M5.
    let nextChange: Int64?

    /// What a page whose data cannot be reached says next, and its button.
    public struct Retry: Equatable, Sendable {
        /// "It tries again by itself.", or that the phone is offline.
        public let next: ShownText
        /// "Try again"
        public let again: ShownText
        /// Whether the try the button asked for is on its way: the button then waits.
        public let isTrying: Bool
    }

    /// The site's chance of no school (app/chance.ts `chanceView`'s headline), in the order
    /// sheet D's D1 and D1b draw it.
    public struct Chance: Equatable, Sendable {
        /// "62", or "<1" and ">99" at the ends (`chanceFormat.chanceNumber`).
        public let number: ShownText
        /// "%", after the number (the app's word, LR-10).
        public let percent: ShownText
        /// "Chance of no school Tuesday" (`chanceFormat.chanceOn`).
        public let meaning: ShownText
        /// "21% chance of a late start instead" (`chanceFormat.delayInstead`), drawn under the
        /// meaning (D1b); nil where the site shows none.
        public let delay: ShownText?
        /// "62%" (`format.chance`): read by VoiceOver in place of the number and its sign, as
        /// the site's page reads it (ui/ChanceSection.svelte:129-133).
        public let spoken: ShownText
        /// The chance of no school, 0 to 1: drawn as an amount (the marker's ring and the
        /// chip's pie), never as words.
        public let fraction: Double
        /// The day it is for, YYYY-MM-DD on the school's clock.
        let day: String
        /// The night, the alert, the cold and the why (Screens/ChanceDetails.swift): drawn on the
        /// chance's own page where it leads; beside a status its card draws the link to the Why page
        /// alone (`why.link`), and what `ChanceCard` says of the rest.
        public internal(set) var details: ChanceDetails? = nil

        /// "62% chance of no school Tuesday": read by VoiceOver for the big number, whose line is then
        /// not read again. It is no field of the model: nothing draws it.
        public var said: ShownText {
            return SpokenWords.chance(spoken, day: day)
        }
    }

    /// A fact of the school under its day, as the site has it under its panel.
    public struct Fact: Equatable, Sendable {
        public let kind: FactKind
        /// "Phone", "Address".
        public let title: ShownText
        /// "(404) 555-0100"; "12 Sample St", "Sampleton, GA 00501".
        public let lines: [ShownText]
    }

    /// Which fact it is; the phone's comes with the call a tap asks iOS for.
    public enum FactKind: Equatable, Sendable {
        case phone(SchoolCall)
        case address
    }

    /// The callout over the marker: the school's name, as the header gives it, and its chip:
    /// the site's word for the status the map lights it with (`copy.status.<key>`), or where
    /// the chance leads, the chance (`format.chance`); none where nothing lights the school
    /// (`CalloutForm.unlit`).
    public struct Callout: Equatable, Sendable {
        public let name: ShownText
        public let chip: ShownText?
        /// How the chip and the marker under it are drawn.
        public let form: CalloutForm
        /// The day the chip is of; nil with no chip.
        var day: CalloutDay? = nil
        /// Whose name it is, for a person's own picture of it (State/OwnPicture.swift); nil for a school not picked yet.
        public var school: HomeSchool? = nil

        /// What VoiceOver reads for the chip: "Closed today", or "62% chance of no school Tuesday"; nil
        /// with no chip. It is no field of the model: nothing draws it.
        public var said: ShownText? {
            guard let word = chip, let named = day else {
                return chip
            }
            switch (form, named) {
            case (.status(let status), .today):
                return SpokenWords.status(status, isTomorrow: false)
            case (.status(let status), .tomorrow):
                return SpokenWords.status(status, isTomorrow: true)
            case (.chance, .dated(let date)):
                return SpokenWords.chance(word, day: date)
            case (.status, .dated), (.chance, .today), (.chance, .tomorrow), (.unlit, _):
                return word
            }
        }
    }

    /// The day of the callout's chip, as VoiceOver names it.
    enum CalloutDay: Equatable, Sendable {
        case today
        case tomorrow
        /// YYYY-MM-DD on the school's clock: named by its weekday, as the chance's line names it.
        case dated(String)
    }

    /// The form of the callout's chip and of the school's marker.
    public enum CalloutForm: Equatable, Sendable {
        /// A posted status's: the chip and the marker in its color (Shadows.statusChip, statusMarker).
        case status(StatusKey)
        /// The chance's (sheet D's D1, from draft 3's `pin({ kind: 'chance', chip: 'chance' })`):
        /// the tinted chip with its pie and the ring marker, each showing this fraction, 0 to 1.
        case chance(Double)
        /// Nothing lights the school (sheet D's D3, from draft 3's `pin({ kind: 'none' })`): the
        /// plain marker, and the name with no chip.
        case unlit
    }

    /// The panel's header: the line over the school's name, the name, and its campus.
    public struct Header: Equatable, Sendable {
        /// "Synthetic District One · Grades 6–8", the district alone, or the site's kind
        /// line (M1 4.2a, RD-6).
        public let districtLine: ShownText
        /// S3's shown name, its campus cut off; nil where the record has none (held: name).
        public let name: ShownText?
        /// The campus the site cuts off the name, "North Campus" (school.ts `splitName`), drawn
        /// under it (sheet D's D8); nil for none.
        public let campus: ShownText?
        /// Whose name it is, for a person's own picture of it (State/OwnPicture.swift).
        public let school: HomeSchool
    }

    /// What leads the panel: the big status, the chance (in `chance`), the first reads on
    /// their way, the line that says the data cannot be reached, or why nothing is drawn.
    public enum Lead: Equatable, Sendable {
        case posted(Posted)
        /// No row is posted for the status day, and the site gives a chance: drawn as sheet D's
        /// D1 and D1b (route step 6).
        case chance
        /// No row is posted for the status day and no chance leads, and the other of today and
        /// tomorrow has one: its line where the big word would be, drawn as sheet D's D4d (route
        /// step 12).
        case other(OtherDay)
        /// Nothing is posted for the school's today or tomorrow and no chance leads: the
        /// owner's line and the day, drawn as sheet D's D3 (route step 9).
        case nothing(Nothing)
        /// The first read of the closings and the predictions file has not ended yet (the
        /// site's `settled`): drawn as sheet D's D5 loading, the shape of what is coming
        /// without words (route step 8).
        case loading
        /// The first reads have ended, no closings file is had and no chance leads: the owner's
        /// line, "Snowlight can’t reach its data right now." (R28, owner question 14), drawn as
        /// sheet D's D5 can't reach (route step 8).
        case cantReach(ShownText)
        case held(HeldLead)
    }

    /// A posted status on the status day, drawn.
    public struct Posted: Equatable, Sendable {
        public let status: StatusKey
        /// The status's word, "Closed" (`copy.status.<key>`).
        public let word: ShownText
        /// What stands at the right of the word: for a status of today what is outside now, where that is
        /// known (Words/OutsideLines.swift); else what was forecast for the status day; nil where the predictions
        /// file says none (Words/DayWeatherLines.swift).
        public let weather: Weather?
        /// "5 to 8 in of snow forecast today.": the day's own snow or ice, where what is outside now has its place.
        /// The first grey line under the day.
        public let forecast: ShownText?
        /// What is known of a late start or an early dismissal, in the site's words: "2-hour
        /// delay · Starts at 10:00 AM" (`format.delay`), "Dismissal at 12:30 PM · 2 hours early"
        /// (`format.dismissal`); nil for the other statuses and where the row says neither.
        public let fact: ShownText?
        /// The status day, "Tuesday, January 12" (the app's day line).
        public let day: ShownText
        /// "Posted 5:42 AM" on the viewer's clock (the site's `format.posted`); nil when the
        /// row has no time.
        public let posted: ShownText?
        /// The rest of the site's note, "Checked by Snowlight · Winter storm": who set the row,
        /// where our team did by hand, and the reason; nil for neither. Drawn in the details line,
        /// before the details (sheet D's D8).
        public let note: ShownText?
        /// The plain details its listings state (the site's `said`), or nil.
        public let details: ShownText?
        /// The site's own line for it, "Closed today": read by VoiceOver, not drawn.
        public let spoken: ShownText
        /// Which of the school's two days it is; nil where it is neither: for the row, which says "Tomorrow" of a closing
        /// posted the evening before and no day of today's (Screens/SchoolRow.swift).
        var which: PostedDay? = nil
        /// Whether `posted` is a time of the day it is read on, and so names no day: for the row too, which has no room for
        /// "Posted Fri, Jan 15, 7:12 PM" after "Tomorrow".
        var isPostedToday: Bool = false
    }

    /// The forecast of a posted status's day, "5 to 8 in" and under it "Snow forecast"; or what is outside the school
    /// now, "28°" and "Snow in Sampleton".
    public struct Weather: Equatable, Sendable {
        /// Which sign stands before the value.
        public let kind: WeatherKind
        /// "5 to 8 in", "0.2 in", "−8°".
        public let value: ShownText
        /// "Snow forecast", "Ice forecast", "Wind chill at the bus stop"; "Snow in Sampleton", "In Sampleton now".
        public let title: ShownText
        /// "Snow outside", "Outside now": in the title's place where that has no room beside the word. Nil where the
        /// title is as short.
        public var short: ShownText? = nil
        /// "5 to 8 inches", "8 degrees below zero": read by VoiceOver in place of the value.
        public let spoken: ShownText
    }

    /// What the forecast is of.
    public enum WeatherKind: Equatable, Hashable, Sendable, CaseIterable {
        case snow
        case ice
        case cold
        /// What is outside now, with no snow seen falling.
        case mild
    }

    /// The other posted day where it leads, drawn (sheet D's D4d).
    public struct OtherDay: Equatable, Sendable {
        public let status: StatusKey
        /// The site's line, "Closed tomorrow" (`copy.statusLine.<status>`).
        public let line: ShownText
        /// What is known of a late start or an early dismissal, as `Posted.fact`.
        public let fact: ShownText?
        /// Its day, "Wednesday, January 13" (the app's day line).
        public let day: ShownText
        /// "Posted 12:58 PM" on the viewer's clock; nil when the row has no time.
        public let posted: ShownText?
        /// "Checked by Snowlight · Winter storm", as the site's note says them; nil for neither.
        public let note: ShownText?
        /// The plain details its listings state, or nil.
        public let details: ShownText?
        /// What is outside now, at the right of the line, where the day is today; nil where it is not, or not known.
        public var weather: Weather? = nil
        /// Which of the school's two days it is, as `Posted.which`: today only from 3:30 PM on, when the page's own day is
        /// tomorrow, and the row then says "Today" of it.
        var which: PostedDay? = nil
        /// Whether `posted` names no day, as `Posted.isPostedToday`.
        var isPostedToday: Bool = false
    }

    /// Another posted day as a card (sheet D's D4a and D4b).
    public struct DayCard: Equatable, Sendable {
        public let status: StatusKey
        /// The card's key, the day's weekday: "Wednesday" (`format.weekday`).
        public let weekday: ShownText
        /// The site's line: "Closed tomorrow", or for a day after tomorrow "Closed Thu, Jan 14"
        /// (`format.statusDated`).
        public let line: ShownText
        /// What is known of a late start or an early dismissal, as `Posted.fact`.
        public let fact: ShownText?
        /// The site's note: "Winter storm · Posted 6:02 AM"; nil for none.
        public let note: ShownText?
        /// The plain details its listings state, or nil.
        public let details: ShownText?
    }

    /// Another posted day as a line under the school's name (sheet D's D4c).
    public struct DayBand: Equatable, Sendable {
        public let status: StatusKey
        /// The site's line, "Closed today".
        public let line: ShownText
        /// What the site says under it, on the same line after a dot, " · Posted 5:42 AM"; nil
        /// for nothing.
        public let rest: ShownText?
    }

    /// The card of tomorrow's chance under a status (sheet D's D1c, and the renders); its number, sign,
    /// late start and fraction are the chance's, and the link at its key's end, "Why 41%", is
    /// `chance.details?.why?.link`.
    public struct ChanceCard: Equatable, Sendable {
        /// The card's key, the chance's weekday: "Wednesday" (`format.weekday`).
        public let weekday: ShownText
        /// "Chance of no school" (`chanceCopy.noSchool`), the day being the key.
        public let line: ShownText
        /// Under it, the one thing to say of why: "Snow forecast overnight" while the night shows, else
        /// the first of the details' rows, "Snow 1 to 2 in", "Winter advisory", "No winter alert"; nil
        /// where they have none.
        public let reason: ShownText?
        /// The night's bars, while the site shows its chart and new snow is ahead.
        public let night: ChanceDetails.CardNight?
    }

    /// When the next chance shows, beside a posted status, in the place of its card.
    public struct WaitCard: Equatable, Sendable {
        /// The card's key, "Chance of no school" (`chanceCopy.noSchool`).
        public let key: ShownText
        /// "Monday’s chance of no school shows up here on Sunday." (the site's `waitLine`).
        public let line: ShownText
    }

    /// Nothing posted, drawn (sheet D's D3).
    public struct Nothing: Equatable, Sendable {
        /// "No closing or delay on file" (the owner, R28, question 2c), or "No school" of a Saturday or a Sunday
        /// (`isNoSchoolWeekend`).
        public let line: ShownText
        /// The day the map is about, "Saturday, January 16" (the app's day line).
        public let day: ShownText
        /// "Monday’s chance of no school shows up here on Sunday." or, in a long break, "Most
        /// schools are on winter break. Snow day chances are back Sunday, Jan 3." (the site's
        /// `waitLine`), where the site gives it; nil elsewhere. The site gives it too with no
        /// closings file, or with one of another edition of the directory: what leads then is
        /// `cantReach` or `held`, and the line is not said. It names a day by the school's own, so
        /// it may be another one after the school's midnight (`nextChange`).
        public let wait: ShownText?
        /// Which of the school's two days it is, where it is such a Saturday or Sunday; nil on every other, and
        /// where it is neither: for a row that shows no day beside its line (Screens/SavedDays.swift).
        let off: PostedDay?
        /// What is outside now, at the right of the line; nil where that is not known.
        public var weather: Weather? = nil
    }

    /// The season card: how many of the school's days were posted, and since when they are counted.
    public struct Season: Equatable, Sendable {
        /// "This school year".
        public let key: ShownText
        /// "2 closed · 1 delayed · 1 remote ", with the space before `since`.
        public let counts: ShownText
        /// "since Oct 27"; nil where the days are counted from the school year's first.
        public let since: ShownText?
        /// Whether none were found: the line is then a plain sentence, with no number to stand out.
        public let isNone: Bool
    }

    /// Why nothing of the school's day is said: its page stands without a status (D3's, but for
    /// its line and its day).
    public enum HeldLead: Equatable, Sendable {
        /// Nothing can be said of the day: the school has no day now (its clock is not known,
        /// or no file has told it yet and the day is not the same everywhere), the closings
        /// file is for another edition of the directory than the school's record, or the file
        /// has a row whose line the site's own formatters refuse, so the site shows none. The
        /// app then says nothing of the day, never that nothing is posted.
        case unsaid
    }

    /// A part of what the site says that the screen does not draw.
    public enum HeldPart: Equatable, Sendable {
        /// The school's name: the record has no shown name.
        case name
        /// The season card, where the chance leads: the approved chance page draws none
        /// (LEAD-RULINGS R27 Q2 (b), R28), so the model hands none. A ruled omission, never
        /// drawn under the chance.
        case season
    }

    /// The panel's rest (State/PanelPlace.swift): with the status alone, with a details line
    /// under the day (the note's or the details), or under the chance.
    public enum PanelRest: Equatable, Sendable {
        case statusOnly
        case details
        case chance
    }
}

extension MySchoolModel {
    /// The line under a leading chance: "Not posted yet · Live · 5:50 AM", or the update line
    /// alone. It is no field of the model: its two parts are.
    public var freshness: ShownText? {
        return AppFormat.oneLine([posting, update].compactMap { $0 })
    }

    /// What VoiceOver says for the shapes of `Lead.loading`, which are drawn without a word (lead
    /// ruling R36d). It is no field of the model: nothing draws it.
    public static var loading: ShownText {
        return AppWords.loading
    }
}

/// The status of a row, as a view may know it.
func statusKey(_ status: ClosingStatus) -> StatusKey {
    switch status {
    case .closed:
        return StatusKey.closed
    case .delayed:
        return StatusKey.delayed
    case .remote:
        return StatusKey.remote
    case .earlyDismissal:
        return StatusKey.earlyDismissal
    }
}

/// The drawn status: the hero line's word, fact, day, posted time, details and the site's line.
/// It throws where a formatter of the site's throws.
/// `outside` is what is outside the school now, for a status of today: it has the place of the day's forecast.
private func postedOf(
    _ line: SchoolStatusLine, day: String, today: String?, input: MySchoolInput, weather: MySchoolModel.Weather?, outside: MySchoolModel.Weather?
) throws -> MySchoolModel.Posted {
    return MySchoolModel.Posted(
        status: statusKey(line.tone),
        word: SiteWords.status(line.tone),
        weather: outside ?? weather,
        forecast: outside == nil ? nil : OutsideLines.forecast(weather),
        fact: line.detail,
        day: try AppFormat.dayLine(day),
        // With no viewer's clock, no time is told (route step 1c).
        posted: line.posted,
        note: line.remark,
        details: line.said,
        spoken: line.headline,
        which: postedDay(day, today: today),
        isPostedToday: isPostedToday(line, input)
    )
}

/// The other posted day where it leads (D4d). It throws for a line with no day of its own, which
/// the site gives only where the school has no today, and so no line.
private func otherOf(_ line: SchoolStatusLine, today: String?, input: MySchoolInput, outside: MySchoolModel.Weather?) throws -> MySchoolModel.OtherDay {
    guard let day = line.day else {
        throw SiteRefusal()
    }
    return MySchoolModel.OtherDay(
        status: statusKey(line.tone),
        line: line.headline,
        fact: line.detail,
        day: try AppFormat.dayLine(day),
        posted: line.posted,
        note: line.remark,
        details: line.said,
        weather: outside,
        which: postedDay(day, today: today),
        isPostedToday: isPostedToday(line, input)
    )
}

/// Another posted day's card (D4a, D4b). It throws as `otherOf` does.
private func cardOf(_ line: SchoolStatusLine) throws -> MySchoolModel.DayCard {
    guard let day = line.day else {
        throw SiteRefusal()
    }
    return MySchoolModel.DayCard(
        status: statusKey(line.tone),
        weekday: try SiteFormat.weekday(day),
        line: line.headline,
        fact: line.detail,
        note: line.note,
        details: line.said
    )
}

/// Another posted day's line under the school's name (D4c).
private func bandOf(_ line: SchoolStatusLine) -> MySchoolModel.DayBand {
    let parts: [ShownText?] = [line.detail, line.note, line.said]
    return MySchoolModel.DayBand(status: statusKey(line.tone), line: line.headline, rest: AppFormat.trailing(parts.compactMap { $0 }))
}

/// The model of a screen that draws nothing of the school: the tabs and the lead alone (the
/// first reads on their way, or the data out of reach, sheet D's D5), at the status page's rest.
private func bareModel(_ tabs: [ShownText], _ lead: MySchoolModel.Lead) -> MySchoolModel {
    return MySchoolModel(
        tabs: tabs,
        callout: nil,
        header: nil,
        bands: [],
        lead: lead,
        chance: nil,
        chanceCard: nil,
        cards: [],
        season: nil,
        update: nil,
        rest: MySchoolModel.PanelRest.statusOnly,
        held: [],
        nextChange: nil
    )
}

/// The moment the update line stops calling the file live, one millisecond on, as the site's
/// UpdateTime sets its timers (ui/UpdateTime.svelte:62-77): twenty minutes after the file was
/// made, or after the app took it, whichever comes first; nil where the line does not call it
/// live.
func liveTurn(_ state: UpdateState?, generatedAt: Int64, heldMs: Int64, now: Int64) -> Int64? {
    guard let shown = state, shown.live else {
        return nil
    }
    let byHold = now + max(0, liveFreshMs - heldMs) + 1
    let byAge = generatedAt + liveFreshMs + 1
    return byAge > now ? min(byHold, byAge) : byHold
}

/// The My School model for an input.
public func mySchoolModel(_ input: MySchoolInput) -> MySchoolModel {
    let record = input.record
    let zone = input.schoolZone
    let tabs = [AppWords.mySchool, AppWords.map, AppWords.callIt, AppWords.settings]

    // Until the first read of both files has ended, nothing of the school is drawn (the site's
    // `settled`): the shape of what is coming, D5's loading.
    if let reads = input.reads, !reads.settled {
        return bareModel(tabs, MySchoolModel.Lead.loading)
    }

    var held: [MySchoolModel.HeldPart] = []
    let named = SchoolLines.schoolName(record)
    if named == nil {
        held.append(MySchoolModel.HeldPart.name)
    }
    let header = MySchoolModel.Header(districtLine: SchoolLines.districtLine(record), name: named?.name, campus: named?.campus, school: HomeSchool(id: record.id))

    var callout: MySchoolModel.Callout?
    let lit = litStatus(input.closings, directory: record.directory, school: input.school, zone: zone, now: input.now)
    if let name = named?.name, let light = lit {
        callout = MySchoolModel.Callout(name: name, chip: SiteWords.status(light), form: MySchoolModel.CalloutForm.status(statusKey(light)))
        // The light is of the map's day, tomorrow from 3:30 PM.
        var isTomorrow = false
        if let shown = mapDay(input.now, zone), let today = schoolToday(input.now, zone) {
            isTomorrow = shown > today
        }
        callout?.day = isTomorrow ? MySchoolModel.CalloutDay.tomorrow : MySchoolModel.CalloutDay.today
    }

    // The site's status rows and lines; with no closings file, none.
    let status = schoolStatus(school: input.school, directory: record.directory, closings: input.closings, now: input.now, zone: zone)
    // Where a formatter of the site's refuses a line, the site shows no status line at all.
    let lines = (try? SchoolLines.statusLines(status, now: input.now, zone: input.viewerZone, today: schoolToday(input.now, zone), shown: mapDay(input.now, zone))) ?? []
    let decided = SchoolLines.decided(status, lines: lines)
    // A private school has no district: its own outlook (school.ts watchSchool).
    let outlook = schoolOutlook(
        district: record.district?.index,
        school: record.district == nil ? record.index : nil,
        directory: record.directory,
        shipped: true,
        predictions: input.predictions,
        now: input.now
    )
    var chance: MySchoolModel.Chance?
    var told: ChanceHeadline?
    if let headline = ChanceLines.headline(outlook, decidedToday: decided.today, decidedTomorrow: decided.tomorrow, now: input.now) {
        chance = MySchoolModel.Chance(
            number: headline.number,
            percent: AppWords.percent,
            meaning: headline.meaning,
            delay: headline.delay,
            spoken: headline.spoken,
            fraction: headline.noSchool,
            day: headline.day
        )
        told = headline
    }

    // The school said itself that it is open today: no chance of no school stands against its own word, and tomorrow's
    // keeps its place.
    let saysOpen = saysOpenToday(input, status, zone: zone)
    if saysOpen, let today = schoolToday(input.now, zone), chance?.day == today {
        chance = nil
        told = nil
    }

    // How easily it closes, and what is known of its district's own past storm days.
    let habitDay = HabitDay(status: status, outlook: outlook, closings: input.closings, predictions: input.predictions, record: record, zone: zone, now: input.now)
    let habitFits = habitDay.fits(input.past.points)
    let asked = habitDay.ask(habitFits)
    let (past, pastWants) = ChanceDetailLines.past(input, outlook: outlook, asked: asked, fits: habitFits)

    // With no closings file had, nothing of the school's day can be said: unless the chance
    // leads, the screen says it cannot reach its data (D5).
    var lead = MySchoolModel.Lead.cantReach(AppWords.cantReach)
    // The site's lines that what leads does not say: the other posted days, in its order.
    var others: [SchoolStatusLine] = lines
    // Whether the closings file can say the school's day: it is for the school's directory, the
    // school has a today, and the site's formatters refuse none of its lines.
    var saysTheDay = false
    // The day a live update of the page is about.
    var cardDay: String? = chance?.day
    // What is outside the school now, told of its today and never of another day's status.
    let seen = input.weather.outside(record, at: input.now)
    let outside = seen.map { OutsideLines.now($0, record) }
    let today = schoolToday(input.now, zone)
    if let closings = input.closings {
        let days = mySchoolDays(closings: closings, directory: record.directory, school: input.school, zone: zone, now: input.now)
        lead = MySchoolModel.Lead.held(MySchoolModel.HeldLead.unsaid)
        let anyRow = status.today != nil || status.tomorrow != nil || !status.later.isEmpty
        saysTheDay = sameStamp(closings.directory, record.directory) && schoolToday(input.now, zone) != nil && anyRow != lines.isEmpty
        if let statusDay = days.statusDay, days.hero != nil,
           let at = lines.firstIndex(where: { $0.dated == false && $0.day == statusDay }),
           let line = element(lines, at),
           let posted = try? postedOf(
               line, day: statusDay, today: today, input: input, weather: DayWeatherLines.weather(statusDay, outlook: outlook, input: input),
               outside: statusDay == today ? outside : nil
           ) {
            // The status day's row: the big status.
            lead = MySchoolModel.Lead.posted(posted)
            cardDay = statusDay
            others.remove(at: at)
        } else if chance != nil {
            // No row for the status day (PLAN section 4, second).
            lead = MySchoolModel.Lead.chance
        } else if let at = lines.firstIndex(where: { $0.dated == false }), let line = element(lines, at),
                  let other = try? otherOf(line, today: today, input: input, outside: line.day == today ? outside : nil) {
            lead = MySchoolModel.Lead.other(other)
            cardDay = line.day
            others.remove(at: at)
        } else if saysTheDay, let statusDay = days.statusDay, let day = try? AppFormat.dayLine(statusDay) {
            // The site's line for when the next chance shows, in the chance's place (schoolView's
            // `waits`): no chance, no row for any day, and the file holding no school day ahead.
            let waits = !anyRow
                && waitsForNextDay(outlook, decidedToday: decided.today, decidedTomorrow: decided.tomorrow, now: input.now)
            let isOpen = saysOpen && statusDay == schoolToday(input.now, zone)
            lead = MySchoolModel.Lead.nothing(MySchoolModel.Nothing(
                line: isOpen ? SiteWords.openToday : CardLines.nothing(on: statusDay),
                day: day,
                wait: waits ? ChanceLines.waitLine(outlook, now: input.now) : nil,
                off: isOpen ? nil : offDay(statusDay, today: today),
                weather: outside
            ))
            cardDay = nextCardDay(input)
        }
    } else if chance != nil {
        lead = MySchoolModel.Lead.chance
    }
    if case .cantReach = lead {
        // D5 draws the line alone: no name, no marker, no callout, no card.
        return bareModel(tabs, lead)
    }

    // The site's update line of the closings file, on the viewer's clock, from the screen's
    // reads; a fixture as it is tells none, nor does a phone whose zone has no clock here.
    var update: ShownText?
    var updateTurn: Int64?
    var isLive = false
    if let reads = input.reads, let closings = input.closings, let viewer = input.viewerZone {
        let state = try? updateState(generatedAt: closings.generatedAt, online: reads.online, zone: viewer, now: input.now, heldMs: reads.closingsHeldMs)
        update = state?.text
        isLive = state?.live == true
        updateTurn = liveTurn(state, generatedAt: closings.generatedAtMs, heldMs: reads.closingsHeldMs, now: input.now)
    }

    // A season file the site's reader throws on gives no card, as it gives the site no line.
    var season = try? SchoolLines.seasonCard(input.season, record: record, now: input.now)
    if season?.isNone == true, status.today != nil {
        // The file counts a day once it is over: that none was found would stand under the first one.
        season = nil
    }
    var strip: SeasonStrip?
    if season != nil, let file = input.season, let today = schoolToday(input.now, zone) {
        strip = seasonStrip(
            (try? seasonMarks(file, school: record.index, directory: record.directory, now: input.now)).flatMap { $0 },
            file: file, today: today, status: lines.isEmpty ? nil : status.today.map { statusKey($0.status) }
        )
    }

    var rest = MySchoolModel.PanelRest.statusOnly
    if case .posted(let posted) = lead, posted.forecast != nil || posted.note != nil || posted.details != nil {
        rest = MySchoolModel.PanelRest.details
    }
    var unlit = false
    // Whether a posted status leads: the status day's own, or the other day's.
    var isStatus = false
    switch lead {
    case .nothing, .held:
        // D3's marker: nothing lights the school.
        unlit = lit == nil
    case .other:
        // D4d's, the same one.
        unlit = lit == nil
        isStatus = true
    case .posted:
        isStatus = true
    case .chance, .loading, .cantReach:
        break
    }
    if unlit, let name = named?.name {
        callout = MySchoolModel.Callout(name: name, chip: nil, form: MySchoolModel.CalloutForm.unlit)
    }
    // The other posted days: a line each under the name where the chance leads (D4c), else a
    // card each (D4a, D4b). Their days are the site's own, so none is refused (MySchoolModelTests
    // holds that every line is drawn).
    var bands: [MySchoolModel.DayBand] = []
    var cards: [MySchoolModel.DayCard] = []
    var unposted: ShownText?
    if lead == MySchoolModel.Lead.chance {
        bands = others.map { bandOf($0) }
        // Only by a file known to be new, only on a day the forecast holds for a school day; "Open today" only by the
        // school's own word.
        if saysOpen, mapDay(input.now, zone) == schoolToday(input.now, zone) {
            unposted = SiteWords.openToday
        } else if saysTheDay, isLive, status.today == nil, let day = chance?.day, let today = schoolToday(input.now, zone), day > today,
           mapDay(input.now, zone) == today, case .some(.forecast) = outlook.map({ $0.today }) {
            unposted = GlanceLines.nothingToday
        }
    } else {
        cards = others.compactMap { try? cardOf($0) }
    }
    var chanceCard: MySchoolModel.ChanceCard?
    var waitCard: MySchoolModel.WaitCard?
    var posting: ShownText?
    // A chance stands for a day with no row; in a file known to be new, that day is not posted yet.
    let notPosted = saysTheDay && isLive
    if let shown = chance {
        if lead == MySchoolModel.Lead.chance {
            // Drawn as D1 and D1b: under the chance's own chip and marker over the map, with no
            // season card under it. A chance leads only where no row is posted for the map's
            // day, so nothing lights the school; were the map to light it all the same (a row
            // whose line the site's formatters refuse), no drawing has a status's chip over
            // the chance, and no callout is drawn.
            rest = MySchoolModel.PanelRest.chance
            posting = notPosted ? AppWords.notPostedYet : nil
            // Its night, its rows and its why (ChanceDetails).
            if let headline = told, let clock = outlook?.timeZone {
                chance?.details = ChanceDetailLines.details(headline, zone: clock, input: input, notPosted: notPosted, past: past)
            }
            callout = nil
            if let name = named?.name, lit == nil {
                callout = MySchoolModel.Callout(name: name, chip: shown.spoken, form: MySchoolModel.CalloutForm.chance(shown.fraction))
                callout?.day = MySchoolModel.CalloutDay.dated(shown.day)
            }
            if season != nil {
                held.append(MySchoolModel.HeldPart.season)
                season = nil
                strip = nil
            }
        } else if let weekday = try? SiteFormat.weekday(shown.day) {
            // Another day's, beside a status: D1c's card.
            var beside: ChanceDetailLines.Beside?
            if let headline = told, let clock = outlook?.timeZone {
                beside = ChanceDetailLines.beside(headline, zone: clock, input: input, notPosted: notPosted, past: past)
            }
            chance?.details = beside?.details
            chanceCard = MySchoolModel.ChanceCard(
                weekday: weekday, line: SiteWords.chanceNoSchool, reason: beside?.reason, night: beside?.night
            )
        }
    } else if isStatus, saysTheDay, status.tomorrow == nil, status.later.isEmpty,
              waitsBeside(outlook, decidedToday: decided.today, decidedTomorrow: decided.tomorrow, now: input.now),
              let line = ChanceLines.namedWait(outlook, now: input.now) {
        waitCard = MySchoolModel.WaitCard(key: SiteWords.chanceNoSchool, line: line)
    }

    callout?.school = HomeSchool(id: record.id)
    return MySchoolModel(
        tabs: tabs,
        callout: callout,
        header: header,
        unposted: unposted,
        bands: bands,
        lead: lead,
        chance: chance,
        habit: asked.flatMap { place in
            input.past.habit(of: place).flatMap { HabitLines.block($0, place, of: record, isClosedToday: habitDay.isClosedToday) }
        },
        past: pastWants,
        chanceCard: chanceCard,
        waitCard: waitCard,
        cards: cards,
        season: season,
        strip: strip,
        facts: ShareLines.facts(record),
        posting: posting,
        update: update,
        share: ShareLines.share(input, lines: lines, chance: told, isOpen: saysOpen),
        text: cardDay.flatMap { liveText(input, day: $0) },
        rest: rest,
        held: held,
        // The line is shown again when it stops calling the file live, where it is handed.
        place: record.place(in: record.directory),
        nextChange: earlier(
            earlier(
                panelTurn(outlook, record: record, zone: zone, predictions: input.predictions, now: input.now),
                update == nil ? nil : updateTurn
            ),
            earlier(chance?.details?.nextChange, seen?.until)
        )
    )
}

/// Whether the school said itself that it is open on its own today, with nothing posted for it (Files/OpensFile.swift).
private func saysOpenToday(_ input: MySchoolInput, _ status: SchoolStatus, zone: String?) -> Bool {
    guard status.today == nil, let word = input.opens, let closings = input.closings, let today = schoolToday(input.now, zone) else {
        return false
    }
    return word.says(input.school, on: today, directory: input.record.directory, beside: closings)
}

/// Whether a Saturday or a Sunday the app says "No school" of is the school's today or its tomorrow; nil for any
/// other day.
private func offDay(_ day: String, today: String?) -> PostedDay? {
    return isNoSchoolWeekend(day) ? postedDay(day, today: today) : nil
}

/// Whether a day (YYYY-MM-DD) is the school's today or its tomorrow; nil for any other, and where its today is not known.
private func postedDay(_ day: String, today: String?) -> PostedDay? {
    guard let now = today else {
        return nil
    }
    if day == now {
        return PostedDay.today
    }
    return day == siteNextDay(now) ? PostedDay.tomorrow : nil
}

/// Whether a line was posted on the day it is read on, by the viewer's clock, the one its "Posted 5:42 AM" is told by
/// (`SiteFormat.posted`, which names every other day before the time); false where it says no time.
private func isPostedToday(_ line: SchoolStatusLine, _ input: MySchoolInput) -> Bool {
    guard let at = line.announcedAt, let viewer = input.viewerZone, let day = localDay(at, viewer) else {
        return false
    }
    return day == localDay(input.now, viewer)
}
