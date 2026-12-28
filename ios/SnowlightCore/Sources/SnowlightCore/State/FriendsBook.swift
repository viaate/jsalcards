import Foundation

// A person's group of friends in the game Call it: what the phone keeps of it, what it asks the server and what it makes of
// the answers. The server's side is api/src/friends.ts; the bodies here are those of api/test/friends-golden.json, which
// FriendsBookTests reads a copy of.
//
// One group a phone, of up to ten people, for one school. The school is on the phones alone: it came with the invitation, or
// it is the maker's home school, and no body made here holds it. Without a group nothing is sent.
//
// Of the game goes only the pick for the group's school, with the streak, the right picks and the flakes. The server takes a
// pick for the school's tomorrow until 9 PM there, by its own clock, and it hands out the others' sides once the person has
// looked, which keeps their own (`CallItPick.looked`), or from 9 PM on. It alone decides that: no side is had here that it
// did not give.
//
// The last answer stays on the phone with the moment it came, so the rows stand with no network too. An answer of another
// day than the one asked about says who is in the group and how they stand, and nothing of their picks (`on`).
//
// A person's own name in the group is what they typed, or a made-up one (State/FriendFace.swift), as the server keeps it.
// What a person calls a friend is kept here, by the server's name for that friend, and is in no body.
//
// The moment is always a parameter (README rule 4).

/// One person of a group as the server tells of them.
struct Friend: Equatable, Sendable {
    /// The server's name for them: six letters, new in each group.
    let ref: String
    let name: FriendName
    /// One of `FriendColors`.
    let color: Int
    let picked: Bool
    /// Nil for one not picked, and for another's that is not to be seen yet.
    let side: CallSide?
    /// The next are nil until their phone has sent them once.
    let streak: Int?
    let right: Int?
    let told: Int?
    let flakes: Int?
    /// Whether they have picked for the day, so that their streak is of today.
    let fresh: Bool

    init(ref: String, name: FriendName, color: Int, picked: Bool, side: CallSide?, streak: Int?, right: Int?, told: Int?, flakes: Int?, fresh: Bool) {
        self.ref = ref
        self.name = name
        self.color = color
        self.picked = picked
        self.side = side
        self.streak = streak
        self.right = right
        self.told = told
        self.flakes = flakes
        self.fresh = fresh
    }

    init?(_ value: JSONValue?) {
        guard let fields = value?.fields, case .string(let ref)? = fields["ref"], isFriendRef(ref),
              case .string(let words)? = fields["name"], let name = FriendName(words), let color = wholeNumber(fields["color"]), color < FriendColors.count,
              case .bool(let picked)? = fields["picked"], case .bool(let fresh)? = fields["fresh"] else {
            return nil
        }
        var side: CallSide?
        if case .string(let word)? = fields["side"] {
            guard let read = CallSide(word: word) else {
                return nil
            }
            side = read
        }
        self.init(
            ref: ref, name: name, color: color, picked: picked, side: side, streak: wholeNumber(fields["streak"]), right: wholeNumber(fields["right"]),
            told: wholeNumber(fields["told"]), flakes: wholeNumber(fields["flakes"]), fresh: fresh
        )
    }

    /// The same person on a day nothing is known of.
    fileprivate var unpicked: Friend {
        return Friend(ref: ref, name: name, color: color, picked: false, side: nil, streak: streak, right: right, told: told, flakes: flakes, fresh: false)
    }
}

/// A group on one day, as the server tells one person of it.
struct FriendsGroup: Equatable, Sendable {
    let zone: String
    /// Whether this person may take others out.
    let isKeeper: Bool
    /// YYYY-MM-DD, the day the picks are for.
    let day: String
    /// Whether the person has looked at the others' picks for it.
    let looked: Bool
    let me: Friend
    /// In the order they joined.
    let others: [Friend]

    /// The most people in one, as the server has it.
    static let most = 10

    init(zone: String, isKeeper: Bool, day: String, looked: Bool, me: Friend, others: [Friend]) {
        self.zone = zone
        self.isKeeper = isKeeper
        self.day = day
        self.looked = looked
        self.me = me
        self.others = others
    }

    init?(_ value: JSONValue?) {
        guard let fields = value?.fields, case .string(let zone)? = fields["zone"], isTimeZone(zone), case .bool(let keeper)? = fields["keeper"],
              case .string(let day)? = fields["day"], siteDayStart(day) != nil, case .bool(let looked)? = fields["looked"],
              let me = Friend(fields["me"]), let items = fields["others"]?.items, items.count < FriendsGroup.most else {
            return nil
        }
        let others = items.compactMap { Friend($0) }
        guard others.count == items.count else {
            return nil
        }
        self.init(zone: zone, isKeeper: keeper, day: day, looked: looked, me: me, others: others)
    }

    /// The same group on a day: with no pick where it was told of another.
    func on(_ day: String) -> FriendsGroup {
        guard day != self.day else {
            return self
        }
        return FriendsGroup(zone: zone, isKeeper: isKeeper, day: day, looked: false, me: me.unpicked, others: others.map { $0.unpicked })
    }
}

extension CallSide {
    fileprivate init?(word: String) {
        switch word {
        case "closed":
            self = .closed
        case "open":
            self = .open
        default:
            return nil
        }
    }

    fileprivate var word: String {
        return self == CallSide.closed ? "closed" : "open"
    }
}

/// A whole number of 0 to a billion, the most the server takes; nil for anything else.
private func wholeNumber(_ value: JSONValue?) -> Int? {
    guard case .number(let number)? = value, number >= 0, number <= 1_000_000_000, number == number.rounded() else {
        return nil
    }
    return Int(number)
}

/// The person's own game as a group is told of it, at a moment, for the school the game shows.
public struct FriendsGame: Equatable, Sendable {
    let school: String
    /// The school's clock.
    let zone: String
    /// YYYY-MM-DD: the day the page asks about, else the one picks are about by the school's clock.
    let day: String
    /// The side picked for it; nil for none.
    let side: CallSide?
    /// Whether a side can be picked or changed now.
    let canPick: Bool
    /// Whether the server takes a pick for the day: from 3:30 PM to 9 PM the evening before.
    let isTaken: Bool
    /// Whether everybody's picks show: from 9 PM the evening before.
    let isTold: Bool
    /// When that is, and when the next day's picks begin.
    let tellsAt: Int64?
    let turnsAt: Int64?
    let streak: Int
    let right: Int
    let told: Int
    let flakes: Int
    /// The reader's clock.
    let viewer: String?
    /// The moment the page is of.
    public let now: Int64
}

extension FriendsGame {
    /// Nil where the school's clock is not known.
    public init?(_ book: CallItBook, _ input: MySchoolInput) {
        guard let zone = input.schoolZone, isTimeZone(zone), let today = localDay(input.now, zone), let tomorrow = siteNextDay(today),
              let opens = atWall(today, CallIt.opensAtMinute, zone), let closes = atWall(today, CallIt.closesAtMinute, zone) else {
            return nil
        }
        school = input.record.id
        self.zone = zone
        let offer = book.offer(input)
        let waiting = book.open.last { $0.school == input.record.id && $0.isUnfound != true && $0.day >= today }
        day = offer?.day ?? waiting?.day ?? (input.now >= opens ? tomorrow : today)
        side = book.pick(for: input.record.id, day: day)?.side ?? book.past.first { [day] in $0.school == input.record.id && $0.day == day }?.side
        canPick = offer != nil
        isTaken = day == tomorrow && input.now >= opens && input.now < closes
        isTold = day <= today || input.now >= closes
        tellsAt = day == tomorrow && input.now < closes ? closes : nil
        turnsAt = input.now < opens ? opens : siteNextDay(today).flatMap { atWall($0, 0, zone) }
        streak = book.streak
        let year = book.year.flatMap { $0.from == schoolYear(of: today) ? $0 : nil }
        right = year?.yours ?? 0
        told = year?.told ?? 0
        flakes = book.flakes
        viewer = input.viewerZone
        now = input.now
    }
}

/// What the server was last told of the person's game.
private struct FriendsSent: Equatable, Codable {
    var day: String?
    var closed: Bool?
    var streak: Int
    var right: Int
    var told: Int
    var flakes: Int

    /// The four counts, and the pick where there is one to send.
    init(_ game: FriendsGame, withPick: Bool) {
        day = withPick ? game.day : nil
        closed = withPick ? game.side.map { $0 == CallSide.closed } : nil
        streak = game.streak
        right = game.right
        told = game.told
        flakes = game.flakes
    }

    func hasSamePick(as other: FriendsSent) -> Bool {
        return day == other.day && closed == other.closed
    }

    func hasSameCounts(as other: FriendsSent) -> Bool {
        return streak == other.streak && right == other.right && told == other.told && flakes == other.flakes
    }
}

/// Why the server did not do what it was asked.
public enum FriendsProblem: Equatable, Sendable {
    /// No answer came.
    case noAnswer
    /// The server's part for friends is switched off, or it says something this build does not know.
    case notNow
    /// The invitation's code is over, or was never one.
    case noCode
    /// The group has its ten.
    case full
    /// No room for one more person in all.
    case fullHouse
    /// A name of fewer than two letters or more than twenty.
    case nameLength
    /// A name with a letter or a sign the server does not take, or too many numbers.
    case nameChars
    /// A name the server does not let anybody have. It does not say why.
    case nameBlocked
    /// Somebody in the group has the name; a made-up one that is free.
    case nameTaken(FriendName?)
    /// The person is in a group on the server already.
    case inGroup
    case removed
    /// Too much was asked for; how long to wait, in milliseconds.
    case slowDown(Int64)
    /// There is no group with this person in it.
    case gone
    case looked
    case pickFirst
    case closedNow

    /// From what the server wrote, whole.
    public init(_ body: Data) {
        guard let said = ServerRefusal(body) else {
            self = .noAnswer
            return
        }
        switch said.error {
        case "no_code":
            self = .noCode
        case "full":
            self = .full
        case "full_house":
            self = .fullHouse
        case "name_length":
            self = .nameLength
        case "name_chars":
            self = .nameChars
        case "name_blocked":
            self = .nameBlocked
        case "name_taken":
            self = .nameTaken(said.free.compactMap { FriendName($0) }.first)
        case "in_group":
            self = .inGroup
        case "removed":
            self = .removed
        case "slow_down":
            self = .slowDown((said.retryAfter ?? 60) * 1_000)
        case "no_group":
            self = .gone
        case "looked":
            self = .looked
        case "pick_first":
            self = .pickFirst
        case "closed_now":
            self = .closedNow
        default:
            self = .notNow
        }
    }
}

/// All that the phone keeps of a group; empty with none.
public struct FriendsBook: Equatable, Sendable {
    /// The school it calls, which the server is not told.
    private(set) var school: HomeSchool?
    private(set) var group: FriendsGroup?
    /// When the server last told of it, on the phone's clock.
    private(set) var readAt: Int64?
    /// The code to invite with, and the last day it surely works.
    private(set) var code: String?
    private(set) var codeUntil: String?
    /// What this person calls the others, by the server's name for each.
    private(set) var names: [String: String]
    private var sent: FriendsSent?
    /// The day whose pick came to the server too late.
    private(set) var missed: String?

    /// The most letters of a name of one's own.
    static let nameMost = 20

    public init() {
        names = [:]
    }

    /// Whether this phone is in a group.
    public var isIn: Bool {
        return group != nil && school != nil
    }

    /// "Your friends see you as Frosty Penguin."; nil without a group.
    public var seenAs: ShownText? {
        return isIn ? group.map { FriendsLines.seenAs($0.me.name) } : nil
    }

    /// Whether a game is the one the group plays: its school is the one shown.
    func isOf(_ game: FriendsGame) -> Bool {
        return school?.id == game.school
    }

    // What the server is asked -------------------------------------------------------------------

    /// A new group for the school a game shows.
    public static func making(_ game: FriendsGame, as face: FriendFace, key: Data) -> ServerCall? {
        return body(["zone": .text(game.zone), "name": .text(face.field.typed), "color": .number(face.color)]).flatMap { ServerCall.friendsNew($0, key: key) }
    }

    /// Joins the group of an invitation. Its school stays here.
    public static func joining(_ link: JoinLink, as face: FriendFace, key: Data) -> ServerCall? {
        return body(["code": .text(link.code), "name": .text(face.field.typed), "color": .number(face.color)]).flatMap { ServerCall.friendsJoin($0, key: key) }
    }

    /// Another name for the person, by which the group they are in knows them from then on.
    public static func renaming(_ face: FriendFace, key: Data) -> ServerCall? {
        return body(["name": .text(face.field.typed)]).flatMap { ServerCall.friendsName($0, key: key) }
    }

    /// Whether the group knows the person by that name already, so that nothing is to be asked.
    public func hasName(_ face: FriendFace) -> Bool {
        return group?.me.name.text == face.name
    }

    /// The group on the game's day; without a game of its school, on the last day asked about.
    public func reading(_ game: FriendsGame?, key: Data) -> ServerCall? {
        let day = game.flatMap { isOf($0) ? $0.day : nil } ?? group?.day
        return day.flatMap { LiveDay($0) }.flatMap { ServerCall.friends(on: $0, key: key) }
    }

    /// The pick and the counts, where the server does not have them yet; nil with nothing new to say. The pick goes along
    /// while the server takes it, with the counts beside it; else the counts alone.
    public func telling(_ game: FriendsGame, key: Data) -> ServerCall? {
        return news(game).flatMap { FriendsBook.body($0) }.flatMap { ServerCall.friendsMe($0, key: key) }
    }

    /// Looks at the others' picks for the game's day.
    public func looking(_ game: FriendsGame, key: Data) -> ServerCall? {
        return FriendsBook.body(["day": .text(game.day)]).flatMap { ServerCall.friendsLook($0, key: key) }
    }

    /// A new code to invite with; the one before then works no more.
    public static func inviting(key: Data) -> ServerCall? {
        return ServerCall.friendsCode(key: key)
    }

    public func removing(_ friend: FriendRef, key: Data) -> ServerCall? {
        return ServerCall.friendsRemove(friend.ref, key: key)
    }

    public static func leaving(key: Data) -> ServerCall? {
        return ServerCall.friendsLeave(key: key)
    }

    /// Whether the pick of a game is one to send: made, not had by the server, and in time by the phone's clock.
    func sendsPick(_ game: FriendsGame) -> Bool {
        return isOf(game) && game.side != nil && game.isTaken && missed != game.day && !hasPick(game)
    }

    /// Whether the server has the pick a game shows.
    func hasPick(_ game: FriendsGame) -> Bool {
        guard let side = game.side else {
            return true
        }
        return group.map { $0.day == game.day && $0.me.picked && $0.me.side == side } ?? false || sent.map { $0.hasSamePick(as: FriendsSent(game, withPick: true)) } ?? false
    }

    private func news(_ game: FriendsGame) -> [String: Sent]? {
        guard isIn, isOf(game) else {
            return nil
        }
        let counts: [String: Sent] = ["streak": .number(game.streak), "right": .number(game.right), "told": .number(game.told), "flakes": .number(game.flakes)]
        if sendsPick(game), let side = game.side {
            return counts.merging(["day": .text(game.day), "side": .text(side.word)]) { own, _ in own }
        }
        return sent.map { $0.hasSameCounts(as: FriendsSent(game, withPick: false)) } ?? false ? nil : counts
    }

    /// A value of a body.
    private enum Sent: Encodable {
        case text(String)
        case number(Int)

        func encode(to encoder: Encoder) throws {
            var place = encoder.singleValueContainer()
            switch self {
            case .text(let text):
                try place.encode(text)
            case .number(let number):
                try place.encode(number)
            }
        }
    }

    private static func body(_ fields: [String: Sent]) -> Data? {
        return try? JSONEncoder().encode(fields)
    }

    // What it said ------------------------------------------------------------------------------

    /// The book of a group just made for the school of a game; nil for an answer that is none.
    public static func made(_ answer: Data, for game: FriendsGame, at now: Int64) -> FriendsBook? {
        guard let fields = JSONValue.read(answer)?.fields, let group = FriendsGroup(fields["group"]) else {
            return nil
        }
        var book = FriendsBook()
        book.school = HomeSchool(id: game.school)
        book.group = group
        book.readAt = now
        book.takeCode(fields)
        return book
    }

    /// The book of a group just joined. The invitation's code goes on working for that day at the least, and one who joined
    /// can hand it on: a new one would end it for the friend who made it.
    public static func joined(_ answer: Data, by link: JoinLink, at now: Int64) -> FriendsBook? {
        guard let group = FriendsGroup(JSONValue.read(answer)?.fields?["group"]) else {
            return nil
        }
        var book = FriendsBook()
        book.school = link.school
        book.group = group
        book.readAt = now
        book.code = link.code
        book.codeUntil = localDay(now, group.zone)
        return book
    }

    /// The book once the server has told of the group; the same one for an answer that is none.
    public func hearing(_ answer: Data, at now: Int64) -> FriendsBook {
        guard isIn, let next = FriendsGroup(JSONValue.read(answer)?.fields?["group"]) else {
            return self
        }
        var book = self
        book.group = next
        book.readAt = now
        // A friend who left has no name here any more.
        book.names = names.filter { name in next.others.contains { $0.ref == name.key } }
        return book
    }

    /// The same once it took what `telling` had of a game.
    public func hearing(_ answer: Data, of game: FriendsGame, at now: Int64) -> FriendsBook {
        var book = hearing(answer, at: now)
        guard book.readAt == now else {
            return self
        }
        let hadPick = sendsPick(game)
        var told = FriendsSent(game, withPick: hadPick)
        if !hadPick {
            told.day = sent?.day
            told.closed = sent?.closed
        }
        book.sent = told
        return book
    }

    /// The book with a new code to invite with.
    public func hearingCode(_ answer: Data) -> FriendsBook {
        var book = self
        if let fields = JSONValue.read(answer)?.fields {
            book.takeCode(fields)
        }
        return book
    }

    /// The book once somebody was taken out: that ends the code they may still have.
    public func removed(_ answer: Data, at now: Int64) -> FriendsBook {
        var book = hearing(answer, at: now)
        book.code = nil
        book.codeUntil = nil
        return book
    }

    /// The book once the server took a pick for too late: it is not sent again.
    public func missing(_ game: FriendsGame) -> FriendsBook {
        var book = self
        book.missed = game.day
        return book
    }

    /// The book with a name of the person's own for a friend; the friend's again for nothing typed.
    public func naming(_ friend: FriendRef, _ typed: SearchQuery) -> FriendsBook {
        var book = self
        book.names[friend.ref] = typed.name
        return book
    }

    /// The person's own name for a friend as it is typed; empty for none. It is input, as a search is, and never sent.
    public func ownName(of friend: FriendRef) -> SearchQuery {
        var typed = SearchQuery()
        typed.typed = names[friend.ref] ?? String()
        return typed
    }

    private mutating func takeCode(_ fields: [String: JSONValue]) {
        guard case .string(let letters)? = fields["code"], isGroupCode(letters), case .string(let day)? = fields["until"], siteDayStart(day) != nil else {
            return
        }
        code = letters
        codeUntil = day
    }

    /// The code that can be sent at a moment; nil for none, and once it may have ended.
    func inviteCode(at now: Int64) -> String? {
        guard let letters = code, let until = codeUntil, let zone = group?.zone, let today = localDay(now, zone), today <= until else {
            return nil
        }
        return letters
    }

    // When it is asked again --------------------------------------------------------------------

    /// Once a minute for the first five minutes the page is open, then every five.
    static let often: Int64 = 60_000
    static let seldom: Int64 = 300_000
    static let oftenFor: Int64 = 300_000

    /// The least that is waited between two questions, in milliseconds.
    public static let least: Int64 = 1_000

    /// How long to wait before the group is read again, in milliseconds: none for the first time since a day turned, or 9 PM
    /// struck, when everybody's picks show. `askedAt` is the last try, whatever came of it.
    public static func wait(openedAt: Int64, askedAt: Int64?, _ game: FriendsGame?) -> Int64 {
        guard let game = game, let last = askedAt, last <= game.now else {
            return askedAt == nil ? 0 : often
        }
        let now = game.now
        let every = now - openedAt < oftenFor ? often : seldom
        let turn = [game.tellsAt, game.turnsAt].compactMap { $0 }.filter { $0 > now }.min().map { $0 - now } ?? every
        return max(0, min(last + every - now, max(turn, last + often - now)))
    }
}

/// Somebody else in the group, for a tap on their row to carry; nothing of it is drawn.
public struct FriendRef: Equatable, Hashable, Sendable {
    let ref: String
}

extension SearchQuery {
    /// What was typed as a name: no spaces at its ends, no line breaks, twenty letters at most; nil for none.
    fileprivate var name: String? {
        let line = typed.unicodeScalars.map { $0.value < 0x20 || $0.value == 0x7F ? " " : Character($0) }
        let words = String(line).split(separator: " ").joined(separator: " ")
        return words.isEmpty ? nil : String(words.prefix(FriendsBook.nameMost))
    }
}

extension CallItBook {
    /// The book with what a group of friends knows of it: a look, once the server has it, keeps the pick of that day.
    public func hearing(_ friends: FriendsBook) -> CallItBook {
        guard let group = friends.group, let school = friends.school, group.looked, let side = group.me.side else {
            return self
        }
        return looking(side, school: school.id, day: group.day)
    }
}

// What is kept in the settings store --------------------------------------------------------

private struct KeptFriend: Codable {
    let ref: String
    let name: String
    let color: Int
    let picked: Bool
    let closed: Bool?
    let streak: Int?
    let right: Int?
    let told: Int?
    let flakes: Int?
    let fresh: Bool

    init(_ friend: Friend) {
        ref = friend.ref
        name = friend.name.text
        color = friend.color
        picked = friend.picked
        closed = friend.side.map { $0 == CallSide.closed }
        streak = friend.streak
        right = friend.right
        told = friend.told
        flakes = friend.flakes
        fresh = friend.fresh
    }

    var friend: Friend? {
        guard isFriendRef(ref), let name = FriendName(name), color >= 0, color < FriendColors.count,
              [streak, right, told, flakes].allSatisfy({ $0 ?? 0 >= 0 }) else {
            return nil
        }
        return Friend(
            ref: ref, name: name, color: color, picked: picked, side: closed.map { $0 ? CallSide.closed : CallSide.open }, streak: streak, right: right,
            told: told, flakes: flakes, fresh: fresh
        )
    }
}

private struct KeptFriends: Codable {
    let version: Int
    let school: String
    let zone: String
    let keeper: Bool
    let day: String
    let looked: Bool
    let me: KeptFriend
    let others: [KeptFriend]
    let readAt: Int64
    let code: String?
    let codeUntil: String?
    let names: [String: String]?
    let sent: FriendsSent?
    let missed: String?
}

extension FriendsBook {
    /// The key of the app's settings store it is kept under.
    static let storeKey = "friends"
    private static let version = 1

    /// The group kept in a settings store. Nothing kept, or anything this build does not read, is none.
    public static func kept(in store: UserDefaults) -> FriendsBook {
        return store.data(forKey: FriendsBook.storeKey).flatMap(FriendsBook.decode) ?? FriendsBook()
    }

    /// Keeps it there; with no group nothing is left.
    public func keep(in store: UserDefaults) {
        if let data = stored() {
            store.set(data, forKey: FriendsBook.storeKey)
        } else {
            store.removeObject(forKey: FriendsBook.storeKey)
        }
    }

    /// The stored form; nil with no group.
    func stored() -> Data? {
        guard let group = group, let school = school, let read = readAt else {
            return nil
        }
        return try? JSONEncoder().encode(KeptFriends(
            version: FriendsBook.version, school: school.id, zone: group.zone, keeper: group.isKeeper, day: group.day, looked: group.looked, me: KeptFriend(group.me),
            others: group.others.map { KeptFriend($0) }, readAt: read, code: code, codeUntil: codeUntil, names: names, sent: sent, missed: missed
        ))
    }

    /// The group in its stored form; nil for bytes that are not one.
    public static func decode(_ data: Data) -> FriendsBook? {
        guard let kept = try? JSONDecoder().decode(KeptFriends.self, from: data), kept.version == version, isSchoolId(kept.school), isTimeZone(kept.zone),
              siteDayStart(kept.day) != nil, let me = kept.me.friend, kept.others.count < FriendsGroup.most else {
            return nil
        }
        let others = kept.others.compactMap { $0.friend }
        guard others.count == kept.others.count else {
            return nil
        }
        var book = FriendsBook()
        book.school = HomeSchool(id: kept.school)
        book.group = FriendsGroup(zone: kept.zone, isKeeper: kept.keeper, day: kept.day, looked: kept.looked, me: me, others: others)
        book.readAt = kept.readAt
        if let code = kept.code, isGroupCode(code), let until = kept.codeUntil, siteDayStart(until) != nil {
            book.code = code
            book.codeUntil = until
        }
        for (ref, name) in kept.names ?? [:] where others.contains(where: { $0.ref == ref }) {
            var typed = SearchQuery()
            typed.typed = name
            book.names[ref] = typed.name
        }
        book.sent = kept.sent
        book.missed = kept.missed
        return book
    }
}
