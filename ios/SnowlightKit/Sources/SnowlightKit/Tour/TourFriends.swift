// The friends of the tour's Call it pictures and of its UI tests. Debug builds only.
//
//     -tour.friends before   a group of four whose other three are ahead of the person: two have picked, and nobody has looked
//     -tour.friends looked   the same once the person has looked at their picks
//     -tour.friends told     a group after 9 PM at the school, when everybody's picks show
//     -tour.friends ten      a group of ten, the most there can be, looked at
//     -tour.friends make     no group, and the sheet that makes one is open
//     -tour.friends ready    the sheet with the link of a group just made
//     -tour.friends join     the sheet of an invitation
//
// It goes with a state of -tour.callit (TourCallIt.swift), whose game it is about, and shows in Settings too. On every other
// launch of the tour there is no group, and the page has the row that starts one.
//
// The groups are fixtures (Fixtures/tour/tour-friends-*.json), kept in a settings store of the tour's own. Nothing is sent
// and no key is read: a stand-in answers in the server's place, with the group of the launch, looked at once it was asked
// to be, and with a new one where one is made or joined.

#if DEBUG

import Foundation
import SnowlightCore

@MainActor enum TourFriends {
    /// The friends of a launch of the tour; nil on every other.
    static let store: FriendsStore? = TourFriends.made()

    /// The sheet that is open as the page is drawn; nil for none.
    static func sheet(for game: FriendsGame?) -> FriendsMake? {
        switch TourFriends.state {
        case "make":
            return game.flatMap { own in face.map { shown in FriendsMake(game: own, face: shown) } }
        case "ready":
            return FriendsMake(game: nil, face: nil)
        default:
            return nil
        }
    }

    /// The invitation the app was opened with; nil for none.
    static let invitation: JoinLink? = TourFriends.state == "join" ? TourNetwork.invitation.flatMap { address in JoinLink(opened: address) } : nil

    /// The name and color on the two sheets.
    static let face: FriendFace? = FriendName(number: 497).map { name in FriendFace(name: name, color: 2) }

    /// The record of the made-up school of every fixture, for the name on an invitation; nil for every other school.
    static func record(of school: HomeSchool) -> SchoolRecord? {
        guard let input = TourFixtures.bytes(named: "tour-callit").flatMap({ MySchoolInput.decode($0, viewerZone: nil) }) else {
            return nil
        }
        return input.shownSchool == school ? input.shownRecord : nil
    }

    /// The schools of the launch, for the words of a picture; none on most.
    static var schools: ChosenSchools {
        TourSchools.kept ?? ChosenSchools.kept(in: UserDefaults(suiteName: "tour.friends.schools") ?? UserDefaults.standard)
    }

    /// The words of the friends on the page, or of the sheet over it.
    static func words(_ game: CallItStore) -> [String] {
        guard let store = TourFriends.store else {
            return []
        }
        let moment = game.friendsMoment
        var words = store.model(game.friendsGame, schools).map { page in shownTexts(in: page) } ?? []
        if let shown = face, state == "make" {
            words = shownTexts(in: FriendsForm(making: shown, problem: nil))
        } else if let ready = FriendsReady(store.book, at: moment), state == "ready" {
            words = shownTexts(in: ready)
        } else if let shown = face, let link = invitation {
            words = shownTexts(in: FriendsForm(
                joining: link, record(of: link.school), isLost: false, isIn: false, as: shown, schools, problem: nil
            ))
        }
        return words.map { $0.drawnString }
    }

    /// The words of the section in Settings; none without a group.
    static var section: [String] {
        guard let seen = TourFriends.store?.book.seenAs else {
            return []
        }
        let asks = FriendsAsks()
        return [asks.title, seen, asks.leave].map { $0.drawnString }
    }

    private static var state: String? {
        TourPlan.ofThisLaunch == nil ? nil : UserDefaults.standard.string(forKey: "tour.friends")
    }

    /// The fixture of the launch's group; nil for none.
    private static let group: Data? = {
        guard let state = TourFriends.state, state != "make", state != "join" else {
            return nil
        }
        let name = state == "ready" ? "before" : state
        guard let bytes = TourFixtures.bytes(named: "tour-friends-" + name), FriendsBook.decode(bytes) != nil else {
            Tour.note("there is no tour group of friends named " + name + ", or it does not read")
            return nil
        }
        return bytes
    }()

    private static func made() -> FriendsStore? {
        guard TourPlan.ofThisLaunch != nil, let kept = UserDefaults(suiteName: "tour.friends.kept") else {
            return nil
        }
        (group.flatMap { bytes in FriendsBook.decode(bytes) } ?? FriendsBook()).keep(in: kept)
        return FriendsStore(store: kept, line: TourFriends.line)
    }

    /// The stand-in for the server and for the Keychain.
    private static var line: FriendsLine {
        let server = StandIn(group: group)
        return FriendsLine(
            send: { call in server.answer(call) },
            key: { server.key },
            keep: { key in
                server.key = key
                return true
            },
            forget: { server.key = nil }
        )
    }

    @MainActor private final class StandIn {
        var key: Data?
        private var group: Data?

        init(group: Data?) {
            self.group = group
            key = group == nil ? nil : ServerKey.letters(of: Data(count: 32))
        }

        func answer(_ call: ServerCall) -> ServerAnswer {
            let last = call.address.lastPathComponent
            switch call.method {
            case .delete:
                if last == "me" {
                    group = nil
                    return ServerAnswer.ok(Data())
                }
            case .post:
                if last == "look" {
                    group = TourFixtures.bytes(named: "tour-friends-looked")
                } else if last != "code" {
                    group = TourFixtures.bytes(named: "tour-friends-new")
                }
            case .get, .put:
                break
            }
            guard let now = group.flatMap({ kept in StandIn.told(kept) }) else {
                return ServerAnswer.unreachable
            }
            let code = #"{"code":"K7QM2XWD9FTR","until":"2027-01-19","group":"#
            return ServerAnswer.ok(Data(code.utf8) + now + Data("}".utf8))
        }

        /// A fixture as the server tells of a group: it has the word for the side picked where the phone keeps a yes or no.
        private static func told(_ kept: Data) -> Data? {
            guard var group = (try? JSONSerialization.jsonObject(with: kept)) as? [String: Any], let me = group["me"] as? [String: Any],
                  let others = group["others"] as? [[String: Any]] else {
                return nil
            }
            func sided(_ friend: [String: Any]) -> [String: Any] {
                var one = friend
                if let closed = one.removeValue(forKey: "closed") as? Bool {
                    one["side"] = closed ? "closed" : "open"
                }
                return one
            }
            group["me"] = sided(me)
            group["others"] = others.map { friend in sided(friend) }
            return try? JSONSerialization.data(withJSONObject: group)
        }
    }
}

#endif
