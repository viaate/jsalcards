import Foundation

// The text a person sends to start a live update: the card's address (Files/CardLink.swift), the picture of the card as
// it is now, and the words under it.
//
// On an iPhone with the app Messages draws the live card in the picture's place. Everywhere else the picture and its
// words are all there is, and they never change: so they say the number and its time together, and where the latest
// is. No time in them is the reader's own: it is the school's, named where the sender's clock reads otherwise.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// A live update ready to be sent. It holds no `ShownText`: the page draws none of it (`MySchoolModel.text`).
public struct LiveText: Equatable, Sendable {
    public let link: CardLink
    private let memory: CardMemory
    private let viewer: String?
    private let now: Int64

    fileprivate init(link: CardLink, memory: CardMemory, viewer: String?, now: Int64) {
        self.link = link
        self.memory = memory
        self.viewer = viewer
        self.now = now
    }

    /// "Text a live update".
    public static var button: ShownText {
        return AppWords.textALiveUpdate
    }

    /// The card in the picture.
    public var card: LiveCard {
        let name = memory.name.flatMap { PickLines.kept($0) }
        let teller = CardTeller(link: link, name: name, viewer: memory.zone ?? viewer, zone: memory.zone, now: now, online: true)
        if case .posted = memory.word.kind {
            return teller.still(memory.word, when: nil)
        }
        return teller.still(memory.word, when: line)
    }

    /// Under the picture: "41% at 5:02 PM", "Closed at 5:42 AM".
    public var line: ShownText {
        switch memory.word.kind {
        case .chance(let value):
            let said = (try? SiteFormat.chance(value)) ?? AppWords.nothingPosted
            return CardLines.sent(said, memory.word.made, school: memory.zone, viewer: viewer, now: now) ?? said
        case .posted(let row):
            let said = SiteWords.statusLine(row.status).on
            return CardLines.sent(said, row.announcedAt ?? memory.word.made, school: memory.zone, viewer: viewer, now: now) ?? said
        case .nothing, .waiting:
            return CardLines.sentUpdated(memory.word.made, school: memory.zone, viewer: viewer, now: now) ?? AppWords.nothingPosted
        }
    }

    /// Under that: where the latest is.
    public var latest: ShownText {
        return AppWords.latestAt
    }

    /// In the list of chats: "Maple Street School: 41% at 5:02 PM".
    public var summary: ShownText {
        return CardLines.summary(memory.name.flatMap { PickLines.kept($0) }, line)
    }
}

/// The live update of a day of a school's page; nil where the files say nothing of the day.
func liveText(_ input: MySchoolInput, day: String) -> LiveText? {
    guard let link = CardLink(school: HomeSchool(id: input.record.id), day: day), let word = cardRead(on: day, input).word else {
        return nil
    }
    let named = SchoolLines.schoolName(input.record)
    let memory = CardMemory(
        word: word, name: named?.name.drawnString, campus: named?.campus?.drawnString,
        zone: input.schoolZone.flatMap { isTimeZone($0) ? $0 : nil }
    )
    return LiveText(link: link, memory: memory, viewer: input.viewerZone, now: input.now)
}

/// The day a live update is about where nothing is on file: today while it is a school day not yet under way, else
/// the next school day.
func nextCardDay(_ input: MySchoolInput) -> String? {
    guard let today = schoolToday(input.now, input.schoolZone) else {
        return nil
    }
    let clock = input.schoolZone.flatMap { isTimeZone($0) ? $0 : nil }
    if isSchoolDay(today), let zone = clock, !underWay(today, now: input.now, zone: zone, buses: nil) {
        return today
    }
    return nextChance(today)?.day ?? today
}

/// The app's place in Messages' own list of apps, where no school is picked: how a live update is sent.
public enum LiveTextHelp {
    public static var line: ShownText {
        return AppWords.howToText
    }
}
