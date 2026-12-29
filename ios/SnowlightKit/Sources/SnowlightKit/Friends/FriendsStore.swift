// A person's group of friends, as the app holds it while it runs (SnowlightCore's FriendsBook), kept in the settings store,
// and every call to the server about it. What is sent and what an answer means is SnowlightCore's; this file sends it, one
// call after another, and keeps the group's key in the Keychain (Shell/PhoneKeys.swift).
//
// The group is asked about only while the Call it tab is shown (`refresh`, by Friends/FriendsPart.swift): once a minute for
// five minutes and then every five, and at once where a pick or a count is to be told. The game alone waits for none of it.

import Foundation
import SnowlightCore
import SwiftUI

/// How the store reaches the server and the key: the picture tour has its own (Tour/TourFriends.swift).
struct FriendsLine {
    let send: @MainActor (ServerCall) async -> ServerAnswer
    let key: @MainActor () -> Data?
    let keep: @MainActor (Data) -> Bool
    let forget: @MainActor () -> Void

    static let server = FriendsLine(
        send: { call in await ServerFetcher.shared.send(call) },
        key: { PhoneKey.friends.read() },
        keep: { key in PhoneKey.friends.keep(key) },
        forget: { PhoneKey.friends.forget() }
    )
}

@MainActor
final class FriendsStore: ObservableObject {
    /// The one there is.
    static let shared: FriendsStore = FriendsStore.first()

    @Published private(set) var book: FriendsBook
    /// Whether the last question had no answer.
    @Published private(set) var isOffline = false
    /// Whether a group was there and is gone.
    @Published private(set) var isOver = false
    /// Whether the person said, when they asked to play with friends, that they are under 13.
    @Published var isTooYoung = false

    private let store: UserDefaults
    private let line: FriendsLine
    /// When the server was last asked, whatever came of it, and until when it wants to be left alone.
    private var askedAt: Int64?
    private var restsUntil: Int64 = 0
    /// The last of the calls, each of which waits for the one before.
    private var last: Task<Void, Never>?

    init(store: UserDefaults = .standard, line: FriendsLine = FriendsLine.server) {
        self.store = store
        self.line = line
        book = FriendsBook.kept(in: store)
    }

    private static func first() -> FriendsStore {
        #if DEBUG
        if let made = TourFriends.store {
            return made
        }
        #endif
        return FriendsStore()
    }

    /// Whether a group can be started or joined with this copy of the app: one built with what alerts and friends share, iOS's
    /// word on an age among it (project-alerts.yml). In another the page has no word of friends.
    static var isThere: Bool {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return true
        }
        #endif
        return ThisApp.hasAlerts
    }

    /// What the page says of them, with the game it shows.
    func model(_ game: FriendsGame?, _ schools: ChosenSchools) -> FriendsModel? {
        guard book.isIn || FriendsStore.isThere else {
            return nil
        }
        var state = FriendsNow(now: game.map { own in own.now } ?? DeviceClock.wall())
        state.isOffline = isOffline
        state.isOver = isOver
        state.isTooYoung = isTooYoung
        return friendsModel(book, game, schools, state)
    }

    // While the page is shown ----------------------------------------------------------------------

    /// Tells the server what is new in the game, or asks it about the group where that is due.
    func refresh(_ callIt: CallItStore, openedAt: Int64) async {
        await inTurn {
            await self.ask(callIt, openedAt: openedAt)
        }
    }

    /// How long until the group is to be asked about again, in milliseconds.
    func wait(_ callIt: CallItStore, openedAt: Int64) -> Int64 {
        let game = callIt.friendsGame
        let now = callIt.friendsMoment
        return max(FriendsBook.least, restsUntil - now, FriendsBook.wait(openedAt: openedAt, askedAt: askedAt, game))
    }

    private func ask(_ callIt: CallItStore, openedAt: Int64) async {
        guard book.isIn else {
            return
        }
        guard let key = line.key() else {
            end()
            return
        }
        // Somebody iOS says is under 13 is in no group, once the server can be told.
        guard Ages.answer != AgeAnswer.young else {
            if await gone(key) == nil {
                clear()
                isTooYoung = true
            }
            return
        }
        let game = callIt.friendsGame
        let now = callIt.friendsMoment
        guard now >= restsUntil else {
            return
        }
        if let game = game, let call = book.telling(game, key: key) {
            askedAt = now
            switch await line.send(call) {
            case .ok(let data):
                take(book.hearing(data, of: game, at: now), callIt)
                return
            case .refused(_, let text):
                let problem = FriendsProblem(Data(text.utf8))
                if problem == FriendsProblem.closedNow {
                    take(book.missing(game), callIt)
                } else if problem != FriendsProblem.looked {
                    failed(problem, at: now)
                    return
                }
            case .unreachable:
                isOffline = true
                return
            }
        } else if FriendsBook.wait(openedAt: openedAt, askedAt: askedAt, game) > 0 {
            return
        }
        guard let call = book.reading(game, key: key) else {
            return
        }
        askedAt = now
        switch await line.send(call) {
        case .ok(let data):
            take(book.hearing(data, at: now), callIt)
        case .refused(_, let text):
            failed(FriendsProblem(Data(text.utf8)), at: now)
        case .unreachable:
            isOffline = true
        }
    }

    private func failed(_ problem: FriendsProblem, at now: Int64) {
        switch problem {
        case .gone:
            end()
        case .slowDown(let wait):
            restsUntil = now + wait
        default:
            isOffline = true
        }
    }

    // What a person does ---------------------------------------------------------------------------

    /// Looks at the others' picks: the person's own is with the server first, and stays from then on. The game is told once
    /// the server has it. Nil where it was done.
    func look(_ callIt: CallItStore, openedAt: Int64) async -> FriendsProblem? {
        await inTurn {
            await self.ask(callIt, openedAt: openedAt)
            guard let game = callIt.friendsGame, !self.isOffline else {
                return FriendsProblem.noAnswer
            }
            return await self.act { key in self.book.looking(game, key: key) } done: { data in
                self.take(self.book.hearing(data, at: game.now), callIt)
            }
        }
    }

    /// A new code to invite with, where the one kept may have ended.
    func invite() async -> FriendsProblem? {
        await inTurn {
            await self.act { key in FriendsBook.inviting(key: key) } done: { data in
                self.take(self.book.hearingCode(data), nil)
            }
        }
    }

    func remove(_ friend: FriendRef, at now: Int64) async -> FriendsProblem? {
        await inTurn {
            await self.act { key in self.book.removing(friend, key: key) } done: { data in
                self.take(self.book.removed(data, at: now), nil)
            }
        }
    }

    /// Another name for the person, by which the group knows them from then on; nothing is asked for the one they have.
    func rename(as face: FriendFace, at now: Int64) async -> FriendsProblem? {
        await inTurn {
            guard !self.book.hasName(face) else {
                return nil
            }
            return await self.act { key in FriendsBook.renaming(face, key: key) } done: { data in
                self.take(self.book.hearing(data, at: now), nil)
            }
        }
    }

    /// A name of the person's own for a friend. It stays on the phone.
    func name(_ friend: FriendRef, _ typed: SearchQuery) {
        take(book.naming(friend, typed), nil)
    }

    /// Leaves the group: the server deletes all it has of the person, and only then the phone lets the group go.
    func leave() async -> FriendsProblem? {
        await inTurn {
            guard let key = self.line.key() else {
                self.clear()
                return nil
            }
            let problem = await self.gone(key)
            if problem == nil {
                self.clear()
            }
            return problem
        }
    }

    /// The same where iOS says late that the person is under 13. Where the server can't be told now, it is when the group is next
    /// asked about.
    func endForAge() async {
        if await leave() == nil {
            isTooYoung = true
        }
    }

    /// Makes a group for the school the game shows.
    func make(_ game: FriendsGame, as face: FriendFace) async -> FriendsProblem? {
        await enter { key in FriendsBook.making(game, as: face, key: key) } book: { data in FriendsBook.made(data, for: game, at: game.now) }
    }

    /// Joins the group of an invitation.
    func join(_ link: JoinLink, as face: FriendFace) async -> FriendsProblem? {
        let now = DeviceClock.wall()
        return await enter { key in FriendsBook.joining(link, as: face, key: key) } book: { data in FriendsBook.joined(data, by: link, at: now) }
    }

    /// Comes into a group with a new key, kept before it is used: with no key a person could never leave. A key without a
    /// group is one whose answer was lost: what the server may have for it goes first.
    private func enter(_ call: @escaping (Data) -> ServerCall?, book made: @escaping (Data) -> FriendsBook?) async -> FriendsProblem? {
        await inTurn {
            guard !self.book.isIn else {
                return FriendsProblem.inGroup
            }
            if let old = self.line.key() {
                if let problem = await self.gone(old) {
                    return problem
                }
                self.line.forget()
            }
            let key = PhoneKey.made()
            guard let ask = call(key), self.line.keep(key) else {
                return FriendsProblem.notNow
            }
            switch await self.line.send(ask) {
            case .ok(let data):
                guard let next = made(data) else {
                    return FriendsProblem.notNow
                }
                self.isOver = false
                self.isOffline = false
                self.askedAt = nil
                self.take(next, nil)
                return nil
            case .refused(_, let text):
                self.line.forget()
                return FriendsProblem(Data(text.utf8))
            case .unreachable:
                return FriendsProblem.noAnswer
            }
        }
    }

    /// Has the server delete what it has for a key; nil where nothing is left there.
    private func gone(_ key: Data) async -> FriendsProblem? {
        guard let call = FriendsBook.leaving(key: key) else {
            return nil
        }
        switch await line.send(call) {
        case .ok:
            return nil
        case .refused(_, let text):
            let problem = FriendsProblem(Data(text.utf8))
            return problem == FriendsProblem.gone ? nil : problem
        case .unreachable:
            return FriendsProblem.noAnswer
        }
    }

    // -----------------------------------------------------------------------------------------------

    private func act(_ call: (Data) -> ServerCall?, done: (Data) -> Void) async -> FriendsProblem? {
        guard let key = line.key(), let ask = call(key) else {
            return FriendsProblem.gone
        }
        switch await line.send(ask) {
        case .ok(let data):
            isOffline = false
            done(data)
            return nil
        case .refused(_, let text):
            let problem = FriendsProblem(Data(text.utf8))
            if problem == FriendsProblem.gone {
                end()
            }
            return problem
        case .unreachable:
            isOffline = true
            return FriendsProblem.noAnswer
        }
    }

    /// Runs one piece of work after all that were asked for before it. It ends even where the page that asked has gone.
    private func inTurn<Said: Sendable>(_ work: @escaping @MainActor () async -> Said) async -> Said {
        let before = last
        let turn = Task { @MainActor in
            await before?.value
            return await work()
        }
        last = Task { @MainActor in
            _ = await turn.value
        }
        return await turn.value
    }

    /// Keeps what was heard on the phone, and tells the game, whose pick a look keeps.
    private func take(_ next: FriendsBook, _ callIt: CallItStore?) {
        if next != book {
            next.keep(in: store)
            book = next
        }
        if let game = callIt {
            isOffline = false
            game.hear(book)
        }
    }

    /// The group is no more: the person was taken out, or its time was over.
    private func end() {
        clear()
        isOver = true
    }

    private func clear() {
        line.forget()
        take(FriendsBook(), nil)
        isOver = false
        isOffline = false
        askedAt = nil
        restsUntil = 0
    }
}

extension FriendFace {
    /// A name and a color by chance.
    static func byChance() -> FriendFace? {
        FriendName.byChance().map { name in
            FriendFace(name: name, color: Int.random(in: 0..<FriendColors.count))
        }
    }

    /// Asks the server for the person's name. Where it turns down a made-up one that nobody touched, the next is asked for by
    /// itself (`next`). Who the person is then, and why it was not done; nil where it was.
    @MainActor func asked(_ ask: @MainActor (FriendFace) async -> FriendsProblem?) async -> (face: FriendFace, problem: FriendsProblem?) {
        var one = self
        while let said = await ask(one) {
            guard let next = one.next(after: said, or: FriendName.byChance()) else {
                return (one, said)
            }
            one = next
        }
        return (one, nil)
    }
}

extension FriendName {
    /// One of the made-up ones.
    static func byChance() -> FriendName? {
        FriendName(number: Int.random(in: 0..<FriendName.count))
    }
}
