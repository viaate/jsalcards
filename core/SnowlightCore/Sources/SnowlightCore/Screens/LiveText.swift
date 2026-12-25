import Foundation

// The text a person sends to start a live update: the card's address (Files/CardLink.swift), the picture of the card as
// it is now, and the words under it.
//
// On an iPhone with the app Messages draws the live card in the picture's place. Everywhere else the picture and its
// words are all there is, and they never change: so the words, which a phone may show without the picture, say by
// themselves which school, which day, what the number is of and when it was so, and where the latest is. No time in them
// is the reader's own: it is the school's, named where the sender's clock reads otherwise.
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
        let teller = CardTeller(link: link, name: CardLines.whole(memory), viewer: memory.zone ?? viewer, zone: memory.zone, now: now, online: true)
        // A posted status has when it was posted with it.
        return teller.still(memory.word, when: postedAt == nil ? when : nil)
    }

    /// Under the picture: "Maple Street School: 41% chance of no school Tuesday", "Maple Street School: Delayed start
    /// Tue, Jan 12".
    public var line: ShownText {
        return CardLines.titled(CardLines.whole(memory), CardLines.said(memory.word.kind, on: link.day))
    }

    /// Under that: "As of 5:02 PM. Latest at snowlightmap.com", or "Posted 5:42 AM." and the same.
    public var latest: ShownText {
        return CardLines.sentences([when, AppWords.latestAt])
    }

    /// In the list of chats: "Maple Street School: 41% chance of no school Tuesday. As of 5:02 PM."
    public var summary: ShownText {
        return CardLines.sentences([line, when], isClosed: true)
    }

    private var postedAt: Int64? {
        if case .posted(let row) = memory.word.kind {
            return row.announcedAt
        }
        return nil
    }

    /// "As of 5:02 PM", or "Posted 5:42 AM" for a status that says when.
    private var when: ShownText? {
        return CardLines.when(memory.word.made, posted: postedAt, school: memory.zone, viewer: viewer, now: now)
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
