// The one row My School's panel shows once it is let down over the map: the school's name, one gray line under
// it, and at the right the big word, where there is one (the lead's picture of the one screen, Dec 27, 2026).
//
// It says nothing of its own: it is what the page under it leads with, shortened, so the row and the page never
// differ. It goes by the day a closing is for, and not by which of the two leads tells it: from 3:30 PM on the
// page's own day is tomorrow, and "Closed" alone would then be read as today. While nothing can be said of the
// day the line is the school's town, and never a word about waiting.
//
//   posted for today      its hours, else "Posted 5:42 AM" with the clock's glyph, else the day    "Closed"
//   posted for tomorrow   "Tomorrow", and after it its hours or when it was posted                 "Closed"
//   posted, day unsure    that day's own line, "Tuesday, January 12"                               "Closed"
//   a chance              "Chance of no school Tuesday"                                            "41%"
//   nothing posted        "No school today", "No closing or delay on file"                         no word
//   on its way, unsaid    the town                                                                 no word
//   out of reach          the page's own line, or the town where the map's pill has that line      no word
//
// How high the row stands is State/PanelHeights.swift's (`PanelRow`).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What the panel let down over the map says.
public struct SchoolRow: Equatable, Sendable {
    /// The school's name; "Pick your school" with none.
    public let name: ShownText
    /// The gray line under it; nil for none.
    public let line: ShownText?
    /// Whether the clock's glyph stands before the line: before "Posted 5:42 AM" alone.
    public let clock: Bool
    /// The big word at the right, "Closed" or "41%"; nil for none, which then takes no room.
    public let word: ShownText?
    /// Whose ink the word has: a posted status's own; nil for the chance's, the plain one.
    public let status: StatusKey?

    /// What VoiceOver reads for the row, one button. It is no field of the model: nothing draws it.
    public var spoken: ShownText {
        return SiteFormat.dotted([name, line, word].compactMap { $0 }) ?? name
    }
}

/// The row for the page My School has now. `kept` is the home school as it was picked (`ChosenSchools.row`): its town, and
/// its name while the page has none; `offline` what the pill over the map says, which is not said twice. With
/// neither a page nor a school there is none picked.
public func schoolRow(_ model: MySchoolModel?, kept: PickRow?, offline: ShownText?) -> SchoolRow {
    guard model != nil || kept != nil else {
        return SchoolRow(name: AppWords.pickYourSchool, line: nil, clock: false, word: nil, status: nil)
    }
    let name = model?.header?.name ?? kept?.whole ?? AppWords.yourSchool
    let town = kept?.place

    func row(_ line: ShownText?, clock: Bool = false, word: ShownText? = nil, status: StatusKey? = nil) -> SchoolRow {
        return SchoolRow(name: name, line: line, clock: clock, word: word, status: status)
    }
    func posted(_ status: StatusKey, for which: PostedDay?, fact: ShownText?, posted: ShownText?, day: ShownText) -> SchoolRow {
        let word = CardLines.short(status)
        switch which {
        case .some(.today):
            return row(fact ?? posted ?? day, clock: fact == nil && posted != nil, word: word, status: status)
        case .some(.tomorrow):
            // Of "2-hour delay · Starts at 10:00 AM" the first part: all of it has no room after the day.
            let rest: ShownText? = fact.map { $0.parts.first ?? $0 } ?? posted
            return row(AppFormat.oneLine([CardLines.when(PostedDay.tomorrow), rest].compactMap { $0 }), word: word, status: status)
        case .none:
            return row(day, word: word, status: status)
        }
    }

    guard let page = model else {
        return row(town)
    }
    switch page.lead {
    case .posted(let shown):
        return posted(shown.status, for: shown.which, fact: shown.fact, posted: shown.posted, day: shown.day)
    case .other(let shown):
        return posted(shown.status, for: shown.which, fact: shown.fact, posted: shown.posted, day: shown.day)
    case .chance:
        return row(page.chance?.meaning ?? town, word: page.chance?.spoken)
    case .nothing(let shown):
        return row(CardLines.nothing(shown.line, off: shown.off))
    case .cantReach(let line):
        return row(line == offline ? town : line)
    case .loading, .held:
        return row(town)
    }
}
