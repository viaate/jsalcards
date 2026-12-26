// The lines of the friends in Call it (Screens/FriendsModel.swift), each joined from the site's numbers, days and times and
// the app words of Words/AppWords.swift. This file holds no text in quotes.
//
// None of them compares two people or says how long somebody was away: a row says what a friend picked and how they stand,
// and the list's order says the rest.
//
// Not public: no code outside SnowlightCore can name this table.

/// What "Invite a friend" hands to the app a person picks in the phone's own share sheet: one sentence and the link, which
/// holds the group's code and its school. The page draws neither, so the text is no `ShownText` for the page's words to be
/// read off (`shownTexts`), as with `PickShare`.
public struct FriendInvite: Equatable, Sendable {
    /// "Invite a friend"
    public let button: ShownText
    private let message: String

    init(_ link: InviteLink) {
        button = AppWords.friendsInvite
        message = AppWords.friendsInvites.drawnString + AppWords.space.drawnString + link.text
    }

    /// "Call snow days with me on Snowlight: https://snowlightmap.com/join/#…"
    public var text: ShownText {
        return ShownText(message)
    }
}

/// What VoiceOver reads for a friend's row, a stop after each part: "1. Frosty Penguin. Picked Closed. 2,480 flakes.
/// Streak 7." It is not drawn, so it is no `ShownText` for the page's words to be read off.
public struct FriendSaid: Equatable, Sendable {
    private let text: String

    init(_ parts: [ShownText?]) {
        text = parts.compactMap { $0 }.map { $0.drawnString + AppWords.callItStop.drawnString }.joined(separator: AppWords.space.drawnString)
    }

    public var words: ShownText {
        return ShownText(text)
    }
}

enum FriendsLines {
    /// "Frosty Penguin", by which everybody else knows a person.
    static func name(_ name: FriendName) -> ShownText {
        return ShownText(FriendNames.whole(name))
    }

    /// A person's own name for a friend, else the made-up one.
    static func name(_ friend: Friend, own: String?) -> ShownText {
        return own.map { ShownText($0) } ?? name(friend.name)
    }

    /// The letter a person has on the map and beside their row: a name's first.
    static func letter(_ name: ShownText) -> ShownText {
        return ShownText(String(name.drawnString.prefix(1)).uppercased())
    }

    /// "2"
    static func number(_ count: Int) -> ShownText? {
        return try? CallItLines.number(count)
    }

    /// "3 of 4 picked Closed", over the school's marker.
    static func count(_ some: Int, of all: Int, picked side: CallSide) -> ShownText? {
        guard let one = number(some), let other = number(all) else {
            return nil
        }
        return joined([one, AppWords.space, AppWords.outOf, AppWords.space, other, AppWords.space, lower(AppWords.callItPicked), AppWords.space, CallItLines.side(side)])
    }

    /// "2 friends have picked.", with "Pick to see what they said." before the person's own pick.
    static func have(_ count: Int, picksFirst: Bool) -> ShownText {
        let told = count == 0
            ? AppWords.friendsNobodyPicked
            : count == 1 ? AppWords.friendsOneHas : number(count).map { joined([$0, AppWords.space, AppWords.friendsHave]) } ?? AppWords.friendsNobodyPicked
        return count > 0 && picksFirst ? spaced([told, AppWords.friendsPickToSee]) : told
    }

    /// "Then you can’t change your pick. Everybody’s picks show at 9:00 PM.", on the reader's clock.
    static func stays(until end: Int64, viewer: String?, zone: String) -> ShownText? {
        guard let time = try? SiteFormat.time(end, zone: viewer ?? zone) else {
            return nil
        }
        return joined([AppWords.friendsThenStays, AppWords.space, time, AppWords.callItStop])
    }

    /// "It calls Synthetic Middle School B."
    static func calls(_ school: ShownText) -> ShownText {
        return joined([AppWords.friendsItCalls, AppWords.space, school, AppWords.callItStop])
    }

    /// "Your group calls Synthetic Middle School B."; without a name, "Your group calls another school."
    static func groupCalls(_ school: ShownText?) -> ShownText {
        return school.map { joined([AppWords.friendsGroupCalls, AppWords.space, $0, AppWords.callItStop]) } ?? AppWords.friendsAnotherSchool
    }

    /// "Your friends see you as Frosty Penguin."
    static func seenAs(_ name: FriendName) -> ShownText {
        return joined([AppWords.friendsKnowYouAs, AppWords.space, self.name(name), AppWords.callItStop])
    }

    /// "Send the link to people you know. It works until Tuesday, Jan 19."
    static func sendLink(until day: String) -> ShownText? {
        guard let last = try? SiteFormat.weekdayAndDay(day) else {
            return nil
        }
        return joined([AppWords.friendsSendLink, AppWords.space, last, AppWords.callItStop])
    }

    /// "Write to us at … with this code: m4tb9w", on a phone with no app for mail.
    static func write(about ref: String) -> ShownText {
        return spaced([AppWords.friendsNoMail, ShownText(reportAddress), AppWords.friendsWithCode, ShownText(ref)])
    }

    /// "Picked Closed"
    static func picked(_ side: CallSide) -> ShownText {
        return spaced([AppWords.callItPicked, CallItLines.side(side)])
    }

    /// Why the server did not do it.
    static func problem(_ problem: FriendsProblem) -> ShownText? {
        switch problem {
        case .noAnswer:
            return AppWords.friendsNoAnswer
        case .notNow, .pickFirst, .closedNow, .looked:
            return AppWords.friendsNotNow
        case .noCode:
            return AppWords.friendsNoCode
        case .full:
            return AppWords.friendsFull
        case .fullHouse:
            return AppWords.friendsFullHouse
        case .taken:
            return AppWords.friendsNameTaken
        case .inGroup:
            return AppWords.friendsInAGroup
        case .removed:
            return AppWords.friendsRemoved
        case .slowDown:
            return AppWords.friendsSlowDown
        case .gone:
            return AppWords.friendsOver
        }
    }

    private static func lower(_ word: ShownText) -> ShownText {
        return ShownText(word.drawnString.lowercased())
    }

    private static func spaced(_ sentences: [ShownText]) -> ShownText {
        return ShownText(sentences.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }

    private static func joined(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined())
    }
}
