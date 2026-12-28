// The model of the friends in Call it: what stands under the question (`FriendsModel`), their letters on the map, how many
// picked a side over the school's marker, and the sheets with a person's name, by which they come into a group or change it
// (`FriendsForm`).
//
// A row is a name, a pick and a streak, and no sentence stands over or under the rows, but one short line where a pick did
// not get to the friends. How many flakes a friend has is on their held row; VoiceOver hears it with the row, and the place.
//
// The person's own row is of the game on this phone, as it is now, whatever the server has of it yet. The others are as the
// server last told of them, on the day the page asks about (`FriendsGroup.on`): a side stands there only where the server
// gave one. The order is by streak, then by right picks; who has as many of both shares the place, and the person's own row
// stands first among those. A streak is gray until its owner has picked for the day.

public struct FriendsModel: Equatable, Sendable {
    /// One person of the group.
    public struct Row: Equatable, Sendable, Identifiable {
        /// Whom a tap means; nil for the person's own row.
        public let friend: FriendRef?
        public let face: FriendMark
        /// "Frosty Penguin", what the person calls them, or "You".
        public let name: ShownText
        /// "Closed", or "Picked" while the side can't be seen; "No pick yet".
        public let pick: ShownText
        /// "2,480 flakes", over what a held row offers; nil for the person's own row.
        public let flakes: ShownText?
        /// "7"
        public let streak: ShownText?
        /// Whether the streak is of today.
        public let isFresh: Bool
        /// What VoiceOver reads for the row.
        public let said: FriendSaid

        /// Where the person sits in the ring on the map: their own seat, then the others' as they joined.
        fileprivate let seat: Int

        public var id: FriendRef {
            return friend ?? FriendRef(ref: String())
        }
    }

    /// What a person can do about the others' picks.
    public enum Look: Equatable, Sendable {
        case none
        /// "See their picks", and "This locks your pick".
        case offered(ShownText, CallItLine)
    }

    /// Another school is shown than the one the group calls.
    public struct Elsewhere: Equatable, Sendable {
        /// "Your group calls Synthetic Middle School B."
        public let text: ShownText
        /// "Make this my home school"; nil where it can't be, with five others saved.
        public let button: ShownText?
        public let school: HomeSchool
    }

    /// "Friends", over the rows; nil without a group.
    public let title: ShownText?
    /// The row that starts a group; nil in one.
    public let play: ShownText?
    /// Why there is none any more, or that the person is too young for one.
    public let note: ShownText?
    public let elsewhere: Elsewhere?
    /// That the friends can't see the person's pick; nil while they can.
    public let line: ShownText?
    public let look: Look
    public let rows: [Row]
    /// When the rows are of, where the server could not be asked since.
    public let updated: ShownText?
    /// "Invite a friend", with the link or, where a new code has to be asked for first, without; nil for a group of ten.
    public let invite: ShownText?
    public let link: FriendInvite?
    /// Under it where a new link has to be made: that it ends the one before, which a friend may still have.
    public let newLink: ShownText?
    public let leave: ShownText?
    /// What a held row offers; the last nil for a person who may take nobody out.
    public let rename: ShownText?
    public let report: ShownText?
    public let remove: ShownText?
    /// The callout over the school's marker: "3 of 4 picked Closed"; nil until two sides are seen.
    public let count: ShownText?
    /// Everybody's letter round the school, each in the same seat whatever the order of the rows; empty while another school
    /// is shown, and with nobody else in the group.
    public var ring: [FriendMark] {
        return rows.count > 1 ? rows.sorted { $0.seat < $1.seat }.map { $0.face } : []
    }
}

/// A person's letter on their color, and the side they picked where it can be seen.
public struct FriendMark: Equatable, Sendable {
    /// "F"
    public let letter: ShownText
    public let color: TokenColor
    public let side: CallSide?
    public let isMe: Bool
}

/// What the kit knows besides the book and the game.
public struct FriendsNow: Equatable, Sendable {
    /// Whether the last question to the server had no answer.
    public var isOffline: Bool = false
    /// Whether a group was there and is gone.
    public var isOver: Bool = false
    /// Whether the person said they are under 13.
    public var isTooYoung: Bool = false
    public var now: Int64

    public init(now: Int64) {
        self.now = now
    }
}

/// The friends of a page for the home school; nil while there is neither a group nor a game to start one for. While the page
/// has no game yet, the rows are as the server last told of them, the person's own too.
public func friendsModel(_ book: FriendsBook, _ game: FriendsGame?, _ schools: ChosenSchools, _ state: FriendsNow) -> FriendsModel? {
    guard let group = book.group, let school = book.school, book.isIn else {
        return game == nil ? nil : FriendsModel(
            title: nil, play: AppWords.friendsPlay,
            note: state.isTooYoung ? AppWords.friendsTooYoung : state.isOver ? AppWords.friendsOver : nil, elsewhere: nil, line: nil, look: .none, rows: [],
            updated: nil, invite: nil, link: nil, newLink: nil, leave: nil, rename: nil, report: nil, remove: nil, count: nil
        )
    }
    let own = game.flatMap { book.isOf($0) ? $0 : nil }
    let isHome = own != nil || (game == nil && schools.home == school)
    let seen = own.map { group.on($0.day) } ?? group
    let rows = isHome ? rowsOf(seen, book, own) : []
    let isFull = group.others.count + 1 >= FriendsGroup.most
    let link = book.inviteCode(at: state.now).flatMap { InviteLink(code: $0, school: school.id) }.map { FriendInvite($0) }
    let sides = rows.compactMap { $0.face.side }
    let closed = sides.filter { $0 == CallSide.closed }.count
    let more: CallSide = closed * 2 >= sides.count ? CallSide.closed : CallSide.open
    return FriendsModel(
        title: AppWords.friends,
        play: nil,
        note: nil,
        elsewhere: isHome ? nil : elsewhere(school, schools),
        line: own.flatMap { line(seen, book, $0, state) },
        look: own.map { look(seen, book, $0) } ?? .none,
        rows: rows,
        updated: state.isOffline && isHome ? book.readAt.flatMap { try? SiteFormat.updatedAt($0, zone: own?.viewer ?? group.zone, now: state.now) } : nil,
        invite: isFull ? nil : AppWords.friendsInvite,
        link: isFull ? nil : link,
        newLink: isFull || link != nil ? nil : AppWords.friendsNewLink,
        leave: AppWords.friendsLeave,
        rename: AppWords.friendsNameOnlyYou,
        report: AppWords.friendsReport,
        remove: group.isKeeper ? AppWords.friendsRemove : nil,
        count: sides.count < 2 ? nil : FriendsLines.count(more == CallSide.closed ? closed : sides.count - closed, of: sides.count, picked: more)
    )
}

/// Whether the others' sides show: once the person has looked, and for everybody from 9 PM.
private func areSeen(_ group: FriendsGroup, _ game: FriendsGame) -> Bool {
    return group.looked || game.isTold
}

private func line(_ group: FriendsGroup, _ book: FriendsBook, _ game: FriendsGame, _ state: FriendsNow) -> ShownText? {
    if game.side != nil, !book.hasPick(game) {
        if game.isTaken, state.isOffline {
            return AppWords.friendsCantSee
        }
        if book.missed == game.day || !game.isTaken, group.day == game.day {
            return AppWords.friendsTooLate
        }
    }
    return nil
}

private func look(_ group: FriendsGroup, _ book: FriendsBook, _ game: FriendsGame) -> FriendsModel.Look {
    guard game.side != nil, game.isTaken, !areSeen(group, game), book.missed != game.day, group.others.contains(where: { $0.picked }) else {
        return .none
    }
    return .offered(AppWords.friendsSeePicks, FriendsLines.locks(until: game.tellsAt, viewer: game.viewer, zone: game.zone))
}

private func elsewhere(_ school: HomeSchool, _ schools: ChosenSchools) -> FriendsModel.Elsewhere {
    let name = schools.row(of: school).map { PickLines.whole($0.name) }
    return FriendsModel.Elsewhere(
        text: FriendsLines.groupCalls(name),
        button: schools.holds(school) ? AppWords.makeThisMyHomeSchool : nil,
        school: school
    )
}

private func rowsOf(_ group: FriendsGroup, _ book: FriendsBook, _ game: FriendsGame?) -> [FriendsModel.Row] {
    let me = game.map { own in
        Friend(
            ref: group.me.ref, name: group.me.name, color: group.me.color, picked: own.side != nil, side: own.side, streak: own.streak, right: own.right,
            told: own.told, flakes: own.flakes, fresh: own.side != nil
        )
    } ?? group.me
    // The person first, then the others as they joined: a sort that keeps that among equals.
    let all = [me] + group.others
    let order = all.indices.sorted { one, other in
        let (left, right) = (all[one], all[other])
        if left.streak ?? 0 != right.streak ?? 0 {
            return left.streak ?? 0 > right.streak ?? 0
        }
        if left.right ?? 0 != right.right ?? 0 {
            return left.right ?? 0 > right.right ?? 0
        }
        return one < other
    }
    return order.compactMap { at in
        let friend = all[at]
        let place = 1 + all.filter { ($0.streak ?? 0, $0.right ?? 0) > (friend.streak ?? 0, friend.right ?? 0) }.count
        guard let number = FriendsLines.number(place) else {
            return nil
        }
        return row(friend, number, seat: at, own: book.names[friend.ref])
    }
}

private func row(_ friend: Friend, _ place: ShownText, seat: Int, own: String?) -> FriendsModel.Row {
    let isMe = seat == 0
    let name = FriendsLines.name(friend, own: own)
    return FriendsModel.Row(
        friend: isMe ? nil : FriendRef(ref: friend.ref),
        face: FriendMark(letter: FriendsLines.letter(name), color: FriendColors.color(friend.color), side: friend.side, isMe: isMe),
        name: isMe ? AppWords.friendsYou : name,
        pick: friend.side.map { CallItLines.side($0) } ?? (friend.picked ? AppWords.callItPicked : AppWords.friendsNoPick),
        flakes: isMe ? nil : friend.flakes.flatMap { try? CallItLines.flakes($0) },
        streak: friend.streak.flatMap { FriendsLines.number($0) },
        isFresh: friend.fresh,
        said: FriendSaid([
            place, isMe ? AppWords.friendsYou : name, friend.side.map { FriendsLines.picked($0) } ?? (friend.picked ? AppWords.callItPicked : AppWords.friendsNoPick),
            friend.flakes.flatMap { try? CallItLines.flakes($0) }, friend.streak.flatMap { try? CallItLines.streak($0) },
        ]),
        seat: seat
    )
}

/// A sheet with a person's name: of a group they make, of an invitation, or from Settings, where they change it. What it says
/// stands before anything is sent.
///
/// The name itself is in a field (`FriendFace.field`), which starts with a made-up one, and the server may turn it down: then
/// the sheet stays with what was typed and one line.
public struct FriendsForm: Equatable, Sendable {
    /// "Play with friends", "Join this group?" or "Change name"
    public let title: ShownText
    /// "Synthetic Middle School B", the invitation's.
    public let school: ShownText?
    /// "Friends see your pick, streak and flakes."; nil for somebody in a group, who has read it.
    public let see: ShownText?
    /// Behind the "?" after it, and what VoiceOver calls that: all that is kept, and where.
    public let more: FriendsMore?
    /// "Your name", over the field.
    public let yourName: ShownText
    /// The letter of the name in the field, with each key.
    public let face: FriendMark
    /// "Frosty Penguin", what is in the field; nil with nothing in it.
    public let name: ShownText?
    /// What stands in the field in gray while nothing is in it.
    public let given: FriendGiven
    /// "Pick another", for a made-up name.
    public let another: ShownText
    /// "Use a nickname, not your full name."
    public let nickname: ShownText
    public let go: ShownText
    public let notNow: ShownText
    /// Whether it can be done: not with fewer than two letters in the field, nor without the school of an invitation or room for it
    /// on the phone.
    public let canGo: Bool
    /// Why it was not done, or can't be.
    public let problem: ShownText?
    /// The invitation's school, to be saved once the group is joined.
    public let row: PickRow?

    /// A group for the home school.
    public init(making face: FriendFace, problem: FriendsProblem?) {
        self.init(
            AppWords.friendsPlay, school: nil, see: AppWords.friendsSeeShort, stays: AppWords.friendsSchoolStays, face, go: AppWords.friendsMake, canGo: true,
            problem: problem.flatMap { FriendsLines.problem($0) }, row: nil
        )
    }

    /// The group of an invitation. `school` is what was read of its school, nil until then; `isLost` once it did not come.
    /// `isIn` while the phone is in a group already.
    public init(joining link: JoinLink, _ school: SchoolRecord?, isLost: Bool, isIn: Bool, as face: FriendFace, _ schools: ChosenSchools, problem: FriendsProblem?) {
        let row = school.flatMap { PickLines.row($0, at: nil) } ?? schools.row(of: link.school)
        let hasRoom = schools.holds(link.school) || !schools.isFull
        let blocked = isIn ? AppWords.friendsInAGroup : !hasRoom ? AppWords.friendsFiveSchools : row == nil && isLost ? AppWords.friendsNoSchool : nil
        self.init(
            AppWords.friendsJoinThis, school: row.map { PickLines.whole($0.name) }, see: AppWords.friendsSeeShort, stays: AppWords.friendsSchoolNotKept, face,
            go: AppWords.friendsJoin, canGo: !isIn && hasRoom && row != nil,
            problem: blocked ?? problem.flatMap { FriendsLines.problem($0) }, row: row
        )
    }

    /// What is in the field, for VoiceOver to say where a tap beside it changed it.
    public static func name(in face: FriendFace) -> ShownText? {
        return FriendsLines.name(face)
    }

    /// Another name for somebody in a group.
    public init(changing face: FriendFace, problem: FriendsProblem?) {
        self.init(
            AppWords.friendsChangeName, school: nil, see: nil, stays: nil, face, go: AppWords.friendsSave, canGo: true,
            problem: problem.flatMap { FriendsLines.problem($0) }, row: nil
        )
    }

    private init(
        _ title: ShownText, school: ShownText?, see: ShownText?, stays: ShownText?, _ face: FriendFace, go: ShownText, canGo: Bool, problem: ShownText?, row: PickRow?
    ) {
        self.title = title
        self.school = school
        self.see = see
        more = stays.map { FriendsMore(name: AppWords.friendsMore, words: [AppWords.friendsSee, $0]) }
        yourName = AppWords.friendsYourName
        name = FriendsLines.name(face)
        given = FriendGiven(FriendsLines.name(face.given))
        self.face = FriendMark(letter: FriendsLines.letter(face), color: FriendColors.color(face.color), side: nil, isMe: false)
        another = AppWords.friendsPickAnother
        nickname = AppWords.friendsNickname
        self.go = go
        notNow = AppWords.notNow
        self.canGo = canGo && face.isEnough
        self.problem = problem
        self.row = row
    }
}

/// The name a field was given, for while nothing is in it. Until then it is not on the page (`shownTexts`).
public struct FriendGiven: Equatable, Sendable, CustomReflectable {
    public let words: ShownText

    init(_ words: ShownText) {
        self.words = words
    }

    public var customMirror: Mirror {
        return Mirror(self, unlabeledChildren: [ShownText]())
    }
}

/// What the "?" of those sheets opens. None of it is on the page before that, so its words are not the page's (`shownTexts`).
public struct FriendsMore: Equatable, Sendable, CustomReflectable {
    public let name: ShownText
    public let words: [ShownText]

    public var customMirror: Mirror {
        return Mirror(self, unlabeledChildren: [name])
    }
}

/// The sheet once a group is made: its link, to be sent.
public struct FriendsReady: Equatable, Sendable {
    public let title: ShownText
    public let text: ShownText
    public let link: FriendInvite
    public let done: ShownText

    /// Nil with no code to send.
    public init?(_ book: FriendsBook, at now: Int64) {
        guard let school = book.school, let code = book.inviteCode(at: now), let link = InviteLink(code: code, school: school.id) else {
            return nil
        }
        title = AppWords.friendsReady
        text = AppWords.friendsSendLink
        self.link = FriendInvite(link)
        done = AppWords.friendsDone
    }
}

/// The questions and answers in small windows: leaving, taking somebody out, a name of one's own, and what went wrong.
public struct FriendsAsks: Equatable, Sendable {
    public let leave: ShownText
    public let leaves: ShownText
    public let remove: ShownText
    public let removes: ShownText
    public let rename: ShownText
    /// The button in Settings for the person's own name in the group.
    public let changeName: ShownText
    public let save: ShownText
    public let notNow: ShownText
    public let report: ShownText
    public let done: ShownText
    /// "Friends", over what went wrong, and over the section in Settings.
    public let title: ShownText
    /// For a person under 13 who was invited.
    public let tooYoung: ShownText

    public init() {
        leave = AppWords.friendsLeave
        leaves = AppWords.friendsLeaves
        remove = AppWords.friendsRemove
        removes = AppWords.friendsRemoves
        rename = AppWords.friendsNameOnlyYou
        changeName = AppWords.friendsChangeName
        save = AppWords.friendsSave
        notNow = AppWords.notNow
        report = AppWords.friendsReport
        done = AppWords.friendsDone
        title = AppWords.friends
        tooYoung = AppWords.friendsTooYoung
    }

    public func problem(_ problem: FriendsProblem) -> ShownText? {
        return FriendsLines.problem(problem)
    }

    /// The mail that reports a friend, and what to say where no app here can write one.
    public func mail(about friend: FriendRef) -> FriendReport? {
        return FriendReport(ref: friend.ref)
    }

    public func write(about friend: FriendRef) -> ShownText {
        return FriendsLines.write(about: friend.ref)
    }
}
