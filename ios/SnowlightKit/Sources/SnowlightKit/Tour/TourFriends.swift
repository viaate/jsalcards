// The friends of the tour's Call it pictures and of its UI tests. Debug builds only.
//
//     -tour.friends before   a group of four whose other three are ahead of the person: two have picked, and nobody has looked
//     -tour.friends looked   the same once the person has looked at their picks
//     -tour.friends told     a group after 9 PM at the school, when everybody's picks show
//     -tour.friends ten      a group of ten, the most there can be, looked at
//     -tour.friends make     no group, and the sheet that makes one is open
//     -tour.friends ready    the sheet with the link of a group just made
//     -tour.friends join     the sheet of an invitation
//     -tour.friends refused  the same with a name typed that somebody in the group has
//     -tour.friends rename   the group of four, and in Settings the sheet that changes the person's name is open
//
// It goes with a state of -tour.callit (TourCallIt.swift), whose game it is about, and shows in Settings too. On every other
// launch of the tour there is no group, and the page has the row that starts one.
//
// The groups are fixtures (Fixtures/tour/tour-friends-*.json), kept in a settings store of the tour's own. Nothing is sent
// and no key is read: a stand-in answers in the server's place, with the group of the launch, looked at once it was asked
// to be, and with a new one where one is made or joined. It takes a name as the server does, but for three: "Goalie 31" is
// somebody's, and "Merry Badger" in the group of the invitation; and "Snowlight Staff" is nobody's to have. No other alphabet
// than ours and no emoji is taken either.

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
    static let invitation: JoinLink? = ["join", "refused"].contains(TourFriends.state) ? TourNetwork.invitation.flatMap { address in JoinLink(opened: address) } : nil

    /// The name and color on the two sheets.
    static let face: FriendFace? = FriendName(number: 497).map { name in
        var shown = FriendFace(name: name, color: 2)
        if TourFriends.state == "refused" {
            shown.field.typed = "Goalie 31"
        }
        return shown
    }

    /// What the server said of the name; nil on most launches.
    static let problem: FriendsProblem? = TourFriends.state == "refused" ? FriendsProblem.nameTaken(nil) : nil

    /// Whether Settings opens with the sheet that changes the name.
    static let changesName: Bool = TourFriends.state == "rename"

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
                joining: link, record(of: link.school), isLost: false, isIn: false, as: shown, schools, problem: problem
            ))
        }
        return words.map { $0.drawnString }
    }

    /// The words of the section in Settings, and of the sheet over it; none without a group.
    static var section: [String] {
        guard let book = TourFriends.store?.book, let seen = book.seenAs else {
            return []
        }
        let asks = FriendsAsks()
        let sheet: [ShownText] = changesName ? FriendFace(of: book).map { shown in shownTexts(in: FriendsForm(changing: shown, problem: nil)) } ?? [] : []
        return ([asks.title, seen, asks.changeName, asks.leave] + sheet).map { $0.drawnString }
    }

    private static var state: String? {
        TourPlan.ofThisLaunch == nil ? nil : UserDefaults.standard.string(forKey: "tour.friends")
    }

    /// The fixture of the launch's group; nil for none.
    private static let group: Data? = {
        guard let state = TourFriends.state, !["make", "join", "refused"].contains(state) else {
            return nil
        }
        let name = ["ready", "rename"].contains(state) ? "before" : state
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
        /// What the person is called since they asked for a name here.
        private var name: String?

        init(group: Data?) {
            self.group = group
            key = group == nil ? nil : ServerKey.letters(of: Data(count: 32))
        }

        func answer(_ call: ServerCall) -> ServerAnswer {
            let last = call.address.lastPathComponent
            let sent = call.body.flatMap { body in (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] }
            if let asked = sent?["name"] as? String {
                if let word = StandIn.refusal(of: asked, joining: last == "join") {
                    return word
                }
                name = asked
            }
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
            guard let now = group.flatMap({ kept in StandIn.told(kept, name) }) else {
                return ServerAnswer.unreachable
            }
            let code = #"{"code":"K7QM2XWD9FTR","until":"2027-01-19","group":"#
            return ServerAnswer.ok(Data(code.utf8) + now + Data("}".utf8))
        }

        /// The server's no to a name, in its words; nil for one it takes.
        private static func refusal(of name: String, joining: Bool) -> ServerAnswer? {
            if name == "Snowlight Staff" {
                return ServerAnswer.refused(400, #"{"error":"name_blocked"}"#)
            }
            if name == "Goalie 31" || joining && name == "Merry Badger" {
                return ServerAnswer.refused(409, #"{"error":"name_taken","free":["Wintry Eagle","Lucky Penguin","Helpful Mitten"]}"#)
            }
            // The last letter of the two blocks of Latin letters with accents.
            if name.unicodeScalars.contains(where: { letter in letter.value > 0x24F }) {
                return ServerAnswer.refused(400, #"{"error":"name_chars"}"#)
            }
            return nil
        }

        /// A fixture as the server tells of a group: it has the word for the side picked where the phone keeps a yes or no, and the
        /// name the person asked for.
        private static func told(_ kept: Data, _ name: String?) -> Data? {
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
            var own = sided(me)
            own["name"] = name ?? own["name"]
            group["me"] = own
            group["others"] = others.map { friend in sided(friend) }
            return try? JSONSerialization.data(withJSONObject: group)
        }
    }
}

#endif
