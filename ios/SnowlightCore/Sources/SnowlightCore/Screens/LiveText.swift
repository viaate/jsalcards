import Foundation

// The text a person sends to start a live update: the card's address (Files/CardLink.swift), a picture for phones without the
// app (Screens/SentCard.swift), and the words under it.
//
// On an iPhone with the app Messages draws the live card in the picture's place. Everywhere else the picture and its
// words are all there is, and they never change: so the words, which a phone may show without the picture, say by
// themselves which school, which day, what the number is of and when it was so, and how to have it live. No time in them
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

    /// The picture, for a phone without the app.
    public var picture: SentCard {
        let teller = CardTeller(link: link, name: CardLines.whole(memory), viewer: memory.zone ?? viewer, zone: memory.zone, now: now, online: true)
        return teller.sent(memory.word, asOf: when)
    }

    /// Under the picture: "Maple Street School: 41% chance of no school Tue as of Mon 9:20 PM", "Maple Street School: Delayed
    /// start Tue, Jan 12 as of Mon 9:20 PM".
    public var line: ShownText {
        return CardLines.told(CardLines.whole(memory), said, when)
    }

    /// Under that: "Get Snowlight for updates". One line also where the phone's text is large: what the words take, the picture loses.
    public var offer: ShownText {
        return AppWords.getForUpdates
    }

    /// In the list of chats, which people with the app read too: the line under the picture, as a sentence.
    public var summary: ShownText {
        return CardLines.sentences([line], isClosed: true)
    }

    /// For VoiceOver, which reads this in place of the picture and the lines under it: "Snowlight. Maple Street School. Delayed start
    /// Tuesday, January 12 as of Monday 9:20 PM. Get Snowlight for updates."
    public var spoken: ShownText {
        let time = CardLines.asOf(memory.word.made, for: link.day, school: memory.zone, viewer: viewer, isSpoken: true)
        let said = CardLines.said(memory.word.kind, on: link.day, isSpoken: true)
        return CardLines.spoken([CardLines.whole(memory), CardLines.told(nil, said, time), offer].compactMap { $0 })
    }

    private var said: ShownText {
        return CardLines.said(memory.word.kind, on: link.day)
    }

    /// "as of Mon 9:20 PM".
    private var when: ShownText? {
        return CardLines.asOf(memory.word.made, for: link.day, school: memory.zone, viewer: viewer)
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
