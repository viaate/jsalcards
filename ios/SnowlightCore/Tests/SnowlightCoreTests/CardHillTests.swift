import Foundation
import XCTest
@testable import SnowlightCore

/// The face of a live update (Screens/CardHill.swift), how its light moves (State/CardLight.swift) and where all of it stands
/// (State/CardPlan.swift): one made-up school's Tuesday, told at moments from the evening before to days after.
final class CardHillTests: XCTestCase {
    private let eastern = "America/New_York"
    private let tuesday = "2027-01-12"

    private func at(_ instant: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(instant), instant)
    }

    private func teller(_ now: String, viewer: String? = "America/New_York", zone: String? = "America/New_York", day: String = "2027-01-12", name: String? = "Maple Street School") throws -> CardTeller {
        let link = try XCTUnwrap(CardLink(school: HomeSchool(id: "000000000002"), day: day))
        return CardTeller(link: link, name: name.map { ShownText($0) }, viewer: viewer, zone: zone, now: try at(now), online: true)
    }

    private func word(_ kind: CardWord.Kind, _ made: String) throws -> CardWord {
        return CardWord(kind: kind, made: try at(made))
    }

    private func row(_ status: ClosingStatus, posted: String? = "2027-01-12T10:42:00Z", shift: Int? = nil, clock: Int? = nil) throws -> CardWord.Kind {
        return .posted(StatusRow(status: status, reason: nil, announcedAt: try posted.map { try at($0) }, shiftMinutes: shift, clockMinute: clock, manual: false, details: []))
    }

    private func plain(_ text: ShownText) -> String {
        return text.drawnString.replacingOccurrences(of: "\u{202f}", with: " ").replacingOccurrences(of: "\u{a0}", with: " ")
    }

    /// What stands in the snow at the standard text size: the big thing, the day beside it, the longest line.
    private func says(_ hill: CardHill) -> [String] {
        let big = [hill.word, hill.sign].compactMap { $0 }.map(plain).joined()
        return [hill.sentence.map(plain) ?? big] + [hill.day, hill.line.first].compactMap { $0 }.map(plain)
    }

    private func rows(_ hill: CardHill) -> [String?] {
        return hill.rows.map { $0.first.map(plain) }
    }

    // The words of the picture ----------------------------------------------------------------

    /// The three cards of the design: sent once, later that night, in the morning.
    func testTheThreeCardsOfTheDesign() throws {
        let sent = try teller("2027-01-11T22:03:00Z").hill(try word(.chance(0.41), "2027-01-11T22:02:00Z"))
        XCTAssertEqual(says(sent), ["41%", "Tomorrow", "Chance of no school"])
        XCTAssertEqual(sent.name.drawnString, "Maple Street School")
        XCTAssertEqual(sent.light, .chance(0.41))
        XCTAssertEqual(sent.level, 0.41)
        let later = try teller("2027-01-12T01:15:00Z").hill(try word(.chance(0.82), "2027-01-12T01:10:00Z"))
        XCTAssertEqual(says(later), ["82%", "Tomorrow", "Chance of no school"])
        let morning = try teller("2027-01-12T10:50:00Z").hill(try word(try row(.closed), "2027-01-12T10:49:00Z"))
        XCTAssertEqual(says(morning), ["Closed", "Today · Posted 5:42 AM"])
        XCTAssertEqual(rows(morning), ["Today", "Posted 5:42 AM"])
        XCTAssertEqual(morning.light, CardPlan.closing)
        XCTAssertEqual(morning.level, 1)
    }

    /// The ends of the chances, and that none of them fills the snowflake.
    func testNoChanceFillsTheSnowflake() throws {
        for (value, number) in [(0.0, "<1%"), (0.004, "<1%"), (0.02, "2%"), (0.96, "96%"), (0.998, ">99%"), (1.0, ">99%")] {
            let hill = try teller("2027-01-11T22:03:00Z").hill(try word(.chance(value), "2027-01-11T22:02:00Z"))
            XCTAssertEqual(says(hill).first, number)
            XCTAssertLessThanOrEqual(hill.level, mostOfAChance)
            XCTAssertLessThan(hill.level, 1)
        }
    }

    func testEveryPostedStatus() throws {
        let now = try teller("2027-01-12T10:50:00Z")
        let made = "2027-01-12T10:49:00Z"
        let want: [(CardWord.Kind, Night.Light, [String])] = [
            (try row(.delayed, shift: 120, clock: 600), .posted(.delayed, isNew: true), ["Delayed", "Today · Starts at 10:00 AM"]),
            (try row(.delayed, shift: 120), .posted(.delayed, isNew: true), ["Delayed", "Today · 2-hour delay"]),
            (try row(.delayed), .posted(.delayed, isNew: true), ["Delayed", "Today · Posted 5:42 AM"]),
            (try row(.remote), .posted(.remote, isNew: true), ["Remote", "Today · Posted 5:42 AM"]),
            (try row(.earlyDismissal, clock: 750), .posted(.earlyDismissal, isNew: true), ["Early", "Today · Dismissal at 12:30 PM"]),
            (try row(.earlyDismissal), .posted(.earlyDismissal, isNew: true), ["Early", "Today · Early dismissal"]),
            (try row(.closed, posted: nil), CardPlan.closing, ["Closed", "Today"]),
            // Posted the evening before.
            (try row(.closed, posted: "2027-01-12T01:30:00Z"), CardPlan.closing, ["Closed", "Today · Posted Mon 8:30 PM"]),
        ]
        for (kind, light, words) in want {
            let hill = now.hill(try word(kind, made))
            XCTAssertEqual(hill.light, light)
            XCTAssertEqual(says(hill), words)
            XCTAssertEqual(hill.level, light == CardPlan.closing ? 1 : 0)
        }
        let eve = try teller("2027-01-12T01:55:00Z").hill(try word(try row(.closed, posted: "2027-01-12T01:30:00Z"), "2027-01-12T01:54:00Z"))
        XCTAssertEqual(says(eve), ["Closed", "Tomorrow · Posted 8:30 PM"])
    }

    func testTheDaysWithNothingToSay() throws {
        let file = "2027-01-12T12:59:00Z"
        XCTAssertEqual(says(try teller("2027-01-12T13:00:00Z").hill(try word(.nothing, file))), ["Not posted", "Today · No closing on file"])
        // A weekend, and a day of a break, which is most schools' and maybe not this one's.
        XCTAssertEqual(says(try teller("2027-01-15T22:00:00Z", day: "2027-01-16").hill(try word(.nothing, "2027-01-15T21:59:00Z"))), ["No school", "Saturday · Back Monday"])
        let off = try teller("2026-12-28T22:00:00Z", day: "2026-12-29").hill(try word(.nothing, "2026-12-28T21:59:00Z"))
        XCTAssertEqual(says(off).first, "Winter break")
        XCTAssertTrue(says(off)[1].hasPrefix("Most schools off · Back "), says(off)[1])
        // Friday evening, a card of the next school day: its chance shows the day before it.
        let friday = "2027-01-15"
        let next = try XCTUnwrap(nextChance(friday))
        let waits = try teller("2027-01-15T22:00:00Z", day: next.day).hill(try word(.waiting, "2027-01-15T21:59:00Z"))
        XCTAssertEqual(says(waits), ["Not posted", "Next chance " + (try SiteFormat.weekday(next.shows).drawnString)])
        // On that day itself.
        let sunday = try teller(next.shows + "T15:00:00Z", day: next.day).hill(try word(.waiting, next.shows + "T14:59:00Z"))
        XCTAssertEqual(says(sunday), ["Not posted", "Next chance today"])
        for hill in [off, waits, sunday] {
            XCTAssertEqual(hill.light, .plain)
            XCTAssertEqual(hill.level, 0)
        }
    }

    // Today and tomorrow ----------------------------------------------------------------------

    /// "Tomorrow" stands only while it is true on the reader's clock and on the school's.
    func testTomorrowStandsOnlyWhileItIsTrue() throws {
        let chance = try word(.chance(0.41), "2027-01-12T04:30:00Z")
        func day(_ now: String, _ viewer: String?, _ zone: String?) throws -> String? {
            return try teller(now, viewer: viewer, zone: zone).hill(chance).day?.drawnString
        }
        XCTAssertEqual(try day("2027-01-12T04:59:59Z", eastern, eastern), "Tomorrow")
        XCTAssertEqual(try day("2027-01-12T05:00:00Z", eastern, eastern), "Today")
        // The reader in California at 9:01 PM on Monday, the school past midnight: neither word is right for both.
        XCTAssertEqual(try day("2027-01-12T05:01:00Z", "America/Los_Angeles", eastern), "Tuesday")
        XCTAssertEqual(try day("2027-01-12T03:01:00Z", "America/Los_Angeles", eastern), "Tomorrow")
        // A reader a day ahead, and a clock that is not known.
        XCTAssertEqual(try day("2027-01-11T22:00:00Z", "Pacific/Kiritimati", eastern), "Tuesday")
        XCTAssertEqual(try day("2027-01-11T22:00:00Z", eastern, nil), "Tuesday")
        XCTAssertEqual(try day("2027-01-11T22:00:00Z", nil, eastern), "Tuesday")
        // Sent on the Friday before.
        XCTAssertEqual(try day("2027-01-08T22:00:00Z", eastern, eastern), "Tuesday")
    }

    /// The card is made again at the midnight that ends a "tomorrow", with no new file.
    func testTheCardChangesAtMidnight() throws {
        XCTAssertEqual(try teller("2027-01-12T04:30:00Z").midnight, try at("2027-01-12T05:00:00Z"))
        // The first of the two midnights ahead.
        XCTAssertEqual(try teller("2027-01-12T04:30:00Z", viewer: "America/Los_Angeles").midnight, try at("2027-01-12T05:00:00Z"))
        XCTAssertEqual(try teller("2027-01-12T05:30:00Z", viewer: "America/Los_Angeles").midnight, try at("2027-01-12T08:00:00Z"))
        XCTAssertNil(try teller("2027-01-12T05:30:00Z", viewer: nil, zone: "No/Where").midnight)
        // At 8:30 PM a kept closing has nothing but the midnight to wait for.
        let kept = CardMemory(word: try word(try row(.closed), "2027-01-11T22:00:00Z"), name: nil, campus: nil, zone: eastern)
        XCTAssertEqual(try teller("2027-01-12T01:30:00Z").last(kept, isWaiting: false).nextChange, try at("2027-01-12T05:00:00Z"))
    }

    // What is old -----------------------------------------------------------------------------

    /// A chance stands for 90 minutes after its file was made and not a moment longer; then all light is out.
    func testAnOldChanceIsGray() throws {
        let kept = CardMemory(word: try word(.chance(0.41), "2027-01-11T22:02:00Z"), name: nil, campus: nil, zone: eastern)
        for isWaiting in [true, false] {
            let near = try teller("2027-01-11T23:32:00Z").last(kept, isWaiting: isWaiting)
            XCTAssertEqual(says(near.hill), ["41%", "Tomorrow", "Chance of no school"])
            XCTAssertEqual(near.nextChange, try at("2027-01-11T23:32:00Z") + 1)
            let old = try teller("2027-01-11T23:32:01Z").last(kept, isWaiting: isWaiting)
            XCTAssertEqual(says(old.hill), ["No update", "Since 5:02 PM"])
            XCTAssertEqual(old.hill.light, .out)
            XCTAssertEqual(old.hill.level, 0)
        }
        // VoiceOver still hears the last number and its time, since that is what the card knows.
        XCTAssertTrue(plain(try teller("2027-01-11T23:32:01Z").last(kept, isWaiting: false).spoken).contains("41% at 5:02 PM"))
        // Also where the phone's clock was set back, by the clock that only moves forward.
        XCTAssertEqual(says(try teller("2027-01-11T22:03:00Z").last(kept, isWaiting: false, chanceIsOver: true).hill), ["No update", "Since 5:02 PM"])
        // The next morning the time has its day.
        XCTAssertEqual(says(try teller("2027-01-12T11:00:00Z").last(kept, isWaiting: false).hill), ["No update", "Since Mon 5:02 PM"])
    }

    /// The number is held against the posted closings: without them, or with old ones, it is not on the card.
    func testAChanceNeedsTheClosingsBesideIt() throws {
        let now = try teller("2027-01-11T22:03:00Z")
        let memory = CardMemory(word: try word(.chance(0.41), "2027-01-11T22:02:00Z"), name: nil, campus: nil, zone: eastern)
        let alone = now.new(memory, closings: nil, update: nil, turn: nil)
        XCTAssertEqual(says(alone.hill), ["No update", "Since 5:02 PM"])
        // And it is not kept, or the next opening would begin with it.
        XCTAssertNil(alone.memory)
        let old = now.new(memory, closings: try at("2027-01-11T20:00:00Z"), update: nil, turn: nil)
        XCTAssertEqual(says(old.hill), ["No update", "Since 3:00 PM"])
        // Opened again with no network it does not say the number as if it were new.
        XCTAssertEqual(says(now.last(try XCTUnwrap(old.memory), isWaiting: false).hill), ["No update", "Since 3:00 PM"])
        // VoiceOver hears the time too.
        let update = (state: try XCTUnwrap(try updateState(generatedAt: "2027-01-11T20:00:00Z", online: true, zone: eastern, now: now.now, heldMs: 0)), turn: Int64?.none)
        XCTAssertTrue(plain(now.new(memory, closings: try at("2027-01-11T20:00:00Z"), update: update, turn: nil).spoken).contains("3:00 PM"))
        let fresh = now.new(memory, closings: try at("2027-01-11T21:00:00Z"), update: nil, turn: nil)
        XCTAssertEqual(says(fresh.hill).first, "41%")
        XCTAssertEqual(fresh.memory?.word, try word(.chance(0.41), "2027-01-11T21:00:00Z"))
        // It turns by the clock alone when that file is too old.
        XCTAssertEqual(fresh.nextChange, try at("2027-01-11T22:30:00Z") + 1)
    }

    /// A posted status stands until a file takes it back, and where none has been read for long it says how old its word is.
    func testAnOldClosingSaysSince() throws {
        let kept = CardMemory(word: try word(try row(.closed), "2027-01-12T10:49:00Z"), name: nil, campus: nil, zone: eastern)
        XCTAssertEqual(says(try teller("2027-01-12T11:30:00Z").last(kept, isWaiting: false).hill), ["Closed", "Today · Posted 5:42 AM"])
        let old = try teller("2027-01-12T13:00:00Z").last(kept, isWaiting: false)
        XCTAssertEqual(says(old.hill), ["Closed", "Today · Updated 5:49 AM"])
        // While the new files are on their way it does not change for a moment and back.
        XCTAssertEqual(says(try teller("2027-01-12T13:00:00Z").last(kept, isWaiting: true).hill), ["Closed", "Today · Posted 5:42 AM"])
    }

    func testWithNothingKept() throws {
        let now = try teller("2027-01-11T22:03:00Z", name: nil)
        let waits = now.last(nil, isWaiting: true)
        XCTAssertEqual(waits.hill.light, .chance(0))
        XCTAssertEqual(waits.hill.level, 0)
        XCTAssertNil(waits.hill.word)
        XCTAssertEqual(waits.hill.line.map(plain), ["Loading"])
        // The app's own name stands where no school is known.
        XCTAssertEqual(waits.hill.name.drawnString, "Snowlight")
        XCTAssertEqual(says(now.last(nil, isWaiting: false).hill), ["No data", "Tap to open"])
        XCTAssertEqual(says(LiveCard.untold.hill), ["Tap to see this."])
        XCTAssertEqual(LiveCard.untold.hill.light, .plain)
        // The whole icon, in its own light.
        XCTAssertEqual(LiveCard.untold.hill.level, 1)
        XCTAssertEqual(LiveCard.unreadable.hill.level, 0)
        XCTAssertEqual(says(LiveCard.unreadable.hill), ["Update Snowlight to see this."])
    }

    /// Every card that nobody has told anything has words on its face, at every text size and with two rows too: which iOS
    /// names no message for, whose address cannot be read, with no file, no network, nothing kept, or no school that is known.
    func testNoCardIsWithoutWords() throws {
        func holds(_ card: LiveCard, _ says: [String], _ line: UInt = #line) {
            let big = [card.hill.sentence, card.hill.word].compactMap { $0 }.map(plain)
            for lines in [[card.hill.line], card.hill.rows] {
                XCTAssertEqual(big + lines.compactMap { $0.first.map(plain) }, says, line: line)
            }
            XCTAssertFalse(says.contains(""), line: line)
            // And in a bubble too low for the hill.
            let few = card.hill.few
            XCTAssertEqual((few.big + [few.small].compactMap { $0 }).map(plain), says, line: line)
            XCTAssertEqual(card.hill.name.drawnString, "Snowlight", line: line)
            XCTAssertTrue(plain(card.spoken).hasPrefix("Snowlight. ") && card.spoken.drawnString.count > 12, line: line)
            // Drawn first, it is there whole at once.
            let first = CardMove(still: card.hill).frame(at: 0)
            XCTAssertEqual([first.next, first.shown], [1, 1], line: line)
        }
        func told(_ now: String, settled: Bool, online: Bool, viewer: String? = "America/New_York", isMissing: Bool = false) throws -> LiveCard {
            let link = try XCTUnwrap(CardLink(school: HomeSchool(id: "000000000002"), day: tuesday))
            let files = MapCardInput(closings: nil, predictions: nil, viewerZone: viewer, now: try at(now), settled: settled)
            return liveCard(link, record: nil, isMissing: isMissing, memory: nil, SchoolPageInput(files: files, season: nil, online: online, heldMs: 0))
        }
        holds(LiveCard.untold, ["Tap to see this."])
        holds(LiveCard.unreadable, ["Update Snowlight to see this."])
        for online in [true, false] {
            for viewer in [eastern, nil] {
                // The reader has not answered, then it could not.
                holds(try told("2027-01-11T22:03:00Z", settled: false, online: online, viewer: viewer), ["Loading"])
                holds(try told("2027-01-11T22:03:00Z", settled: true, online: online, viewer: viewer), ["No data", "Tap to open"])
                // Opened for the first time once the day is over.
                holds(try told("2027-01-14T14:00:00Z", settled: false, online: online, viewer: viewer), ["Over", "Tue, Jan 12"])
            }
        }
        holds(try told("2027-01-11T22:03:00Z", settled: true, online: true, isMissing: true), ["Your school is no longer listed."])
    }

    /// What is sent has its words whether or not its picture is shown, also of a school with no name, and where no clock can tell when
    /// it was so.
    func testWhatIsSentHasWordsWithoutItsPicture() throws {
        for name in ["Maple Street School", nil] {
            let now = try teller("2027-01-11T22:03:00Z", name: name)
            for kind in [CardWord.Kind.chance(0.41), try row(.closed), try row(.delayed, posted: nil), try row(.remote), try row(.earlyDismissal, posted: nil), .nothing, .waiting] {
                let picture = now.sent(try word(kind, "2027-01-11T22:02:00Z"), asOf: nil)
                XCTAssertFalse(picture.word.drawnString.isEmpty)
                XCTAssertEqual(plain(picture.day), "Tue, Jan 12")
                XCTAssertEqual(picture.button.drawnString, "Tap to see it live")
                XCTAssertEqual(picture.name.drawnString, name ?? "Snowlight")
                let line = CardLines.told(name.map { ShownText($0) }, CardLines.said(kind, on: tuesday), nil)
                XCTAssertFalse(line.drawnString.isEmpty || line.drawnString.hasPrefix(":") || line.drawnString.hasSuffix(": ") || line.drawnString.hasSuffix(" "), line.drawnString)
                XCTAssertEqual(CardLines.sentences([line, nil], isClosed: true).drawnString, line.drawnString + ".")
            }
        }
    }

    func testTheDayIsOver() throws {
        let after = try teller("2027-01-14T14:00:00Z")
        func over(_ kind: CardWord.Kind?) throws -> CardHill {
            return after.over(try kind.map { CardMemory(word: try word($0, "2027-01-12T10:49:00Z"), name: nil, campus: nil, zone: eastern) }).hill
        }
        XCTAssertEqual(says(try over(try row(.closed))), ["Closed", "Tue, Jan 12 · Posted 5:42 AM"])
        XCTAssertEqual(try over(try row(.closed)).light, CardPlan.closing)
        XCTAssertEqual(says(try over(try row(.delayed, shift: 120, clock: 600))), ["Delayed", "Tue, Jan 12 · Starts at 10:00 AM"])
        XCTAssertEqual(says(try over(.chance(0.64))), ["64%", "Tue, Jan 12", "That day is over."])
        // Nobody read the closings once that day was under way: one may have been posted.
        for kind in [CardWord.Kind.nothing, .waiting] {
            XCTAssertEqual(says(try over(kind)), ["Over", "Tue, Jan 12"])
            let late = CardMemory(word: try word(kind, "2027-01-12T18:00:00Z"), name: nil, campus: nil, zone: eastern)
            XCTAssertEqual(says(after.over(late).hill), ["Not posted", "Tue, Jan 12 · Over"])
        }
        XCTAssertEqual(says(try over(nil)), ["Over", "Tue, Jan 12"])
        for kind in [CardWord.Kind.chance(0.64), .nothing, .waiting, nil] {
            XCTAssertEqual(try over(kind).light, .out)
            XCTAssertEqual(try over(kind).level, 0)
        }
    }

    // The picture that is sent ----------------------------------------------------------------

    /// It stays in a chat for good: it has the date and the time it was so, and no word that gets old.
    func testThePictureThatIsSentSaysNothingThatGetsOld() throws {
        let now = try teller("2027-01-11T22:03:00Z")
        let time = ShownText("as of Mon 5:02 PM")
        func says(_ kind: CardWord.Kind) throws -> [String] {
            let picture = now.sent(try word(kind, "2027-01-11T22:02:00Z"), asOf: time)
            return ([picture.day, picture.word] + [picture.sign].compactMap { $0 } + picture.lines).map(plain)
        }
        XCTAssertEqual(try says(.chance(0.41)), ["Tue, Jan 12", "41", "%", "Chance of no school", "as of Mon 5:02 PM"])
        XCTAssertEqual(try says(row(.closed)), ["Tue, Jan 12", "Closed", "as of Mon 5:02 PM"])
        XCTAssertEqual(try says(row(.delayed, shift: 120, clock: 600)), ["Tue, Jan 12", "Delayed", "as of Mon 5:02 PM"])
        XCTAssertEqual(try says(row(.remote)), ["Tue, Jan 12", "Remote", "as of Mon 5:02 PM"])
        XCTAssertEqual(try says(row(.earlyDismissal, clock: 750)), ["Tue, Jan 12", "Early", "as of Mon 5:02 PM"])
        for kind in [CardWord.Kind.nothing, .waiting] {
            XCTAssertEqual(try says(kind), ["Tue, Jan 12", "Not posted", "No closing on file", "as of Mon 5:02 PM"])
        }
        for kind in [CardWord.Kind.chance(0.41), try row(.closed), try row(.delayed, shift: 120, clock: 600), .nothing, .waiting] {
            let all = try says(kind).map { $0.lowercased() }
            XCTAssertFalse(all.contains { $0.contains("tomorrow") || $0.contains("today") || $0.contains("next") || $0.contains("starts") }, "\(all)")
        }
        // A Saturday has no school, posted or not.
        let saturday = try teller("2027-01-15T22:03:00Z", day: "2027-01-16").sent(try word(.nothing, "2027-01-15T22:02:00Z"), asOf: time)
        XCTAssertEqual([saturday.day, saturday.word].map(plain) + saturday.lines.map(plain), ["Sat, Jan 16", "No school", "as of Mon 5:02 PM"])
        // Lit as the live card is: a closing whole, the highest chance not to its tip.
        XCTAssertEqual(now.sent(try word(try row(.closed), "2027-01-11T22:02:00Z"), asOf: time).level, 1)
        XCTAssertEqual(now.sent(try word(.chance(0.99), "2027-01-11T22:02:00Z"), asOf: time).level, mostOfAChance)
        XCTAssertEqual(now.sent(try word(.nothing, "2027-01-11T22:02:00Z"), asOf: time).level, 0)
    }

    /// Everything on the picture stands inside what Messages shows of it, apart from each other and from the snowflake.
    func testThePictureThatIsSentIsNotCut() {
        let plan = SentPlan()
        XCTAssertEqual([plan.hill.width, plan.hill.height], [plan.width, plan.height])
        // What the words under it leave of a bubble: two, three and four lines at the standard text size, then four of them two sizes
        // larger and at the largest of the usual sizes.
        for (left, largest) in [(222.0, 0.0), (204, 0), (176, 4), (160, 12)] {
            let cut = max(0, (plan.height - left) / 2)
            XCTAssertLessThanOrEqual(cut, largest)
            XCTAssertLessThan(cut, plan.nameAt - 0.5 * plan.nameSize)
            XCTAssertLessThan(cut + 3, plan.height - plan.button.y - plan.button.height)
        }
        // The name is beside Messages' own icon, which ends at 38 and lies over the picture's.
        XCTAssertGreaterThan(plan.nameFrom, 38)
        XCTAssertTrue(plan.icon.x >= 6 && plan.icon.y >= 6 && plan.icon.x + plan.icon.width <= 38 && plan.icon.y + plan.icon.height <= 30)
        // From the top down: two lines of the name, the day, the big thing, two lines, the hill, the button.
        let named = plan.nameAt + 0.5 * plan.nameStep + 0.5 * plan.nameSize
        XCTAssertGreaterThan(plan.nameAt - 0.5 * plan.nameStep - 0.5 * plan.nameSize, 0)
        XCTAssertLessThan(named, plan.dayAt - 0.72 * plan.lineSize)
        XCTAssertLessThan(plan.dayAt + 0.02 * plan.lineSize, plan.bigAt - 0.72 * plan.numberSize)
        XCTAssertLessThan(plan.bigAt, plan.linesAt[0] - 0.72 * plan.lineSize)
        XCTAssertLessThan(plan.bigAt + 0.24 * plan.wordSize, plan.lineAloneAt - 0.72 * plan.lineSize)
        XCTAssertLessThan(plan.linesAt[0] + 0.2 * plan.lineSize, plan.linesAt[1] - 0.72 * plan.lineSize)
        XCTAssertLessThan(plan.linesAt[1] + 0.25 * plan.lineSize, plan.hill.crest)
        XCTAssertGreaterThan(plan.button.y, [0, plan.hill.middle, plan.width].map { plan.hill.hill(at: $0) }.max() ?? plan.height)
        XCTAssertEqual(plan.button.x * 2 + plan.button.width, plan.width)
        // The snowflake: all of it in the sky, under both lines of the name, right of the words and left of the edge.
        let flake = plan.hill.flake
        XCTAssertGreaterThan(flake.map(\.y).min() ?? 0, named)
        XCTAssertLessThan(flake.map(\.y).max() ?? plan.height, plan.hill.crest)
        XCTAssertLessThan(flake.map(\.x).max() ?? plan.width, plan.width - 8)
        XCTAssertGreaterThan(flake.map(\.x).min() ?? 0, plan.side + plan.room)
    }

    // The movement ----------------------------------------------------------------------------

    private func faces() throws -> [String: CardHill] {
        let evening = try teller("2027-01-11T22:03:00Z")
        let morning = try teller("2027-01-12T10:50:00Z")
        let made = "2027-01-11T22:02:00Z"
        return [
            "41": evening.hill(try word(.chance(0.41), made)), "64": evening.hill(try word(.chance(0.64), made)), "most": evening.hill(try word(.chance(0.999), made)),
            "closed": morning.hill(try word(try row(.closed), "2027-01-12T10:49:00Z")), "late": morning.hill(try word(try row(.delayed), "2027-01-12T10:49:00Z")),
            "old": morning.old(since: try at(made)), "nothing": morning.hill(try word(.nothing, "2027-01-12T10:49:00Z")), "waits": evening.waits,
        ]
    }

    func testTheLightGoesFromTheLastNumberToTheNew() throws {
        let all = try faces()
        let one = try XCTUnwrap(all["41"])
        let two = try XCTUnwrap(all["64"])
        // The first thing drawn, the same again and Reduce Motion move nothing.
        for move in [CardMove(from: nil, to: two, isStill: false), CardMove(from: two, to: two, isStill: false), CardMove(from: one, to: two, isStill: true)] {
            XCTAssertEqual(move.seconds, 0)
            XCTAssertEqual(move.frame(at: 0), CardFrame.still(two))
        }
        let on = CardMove(from: one, to: two, isStill: false)
        let back = CardMove(from: two, to: one, isStill: false)
        XCTAssertEqual(on.seconds, 1.2 + 2.4 * 0.23, accuracy: 1e-9)
        XCTAssertEqual(on.seconds, back.seconds)
        XCTAssertEqual(on.frame(at: 0).level, 0.41)
        XCTAssertEqual(on.frame(at: 0.5).level, 0.525, accuracy: 1e-9)
        XCTAssertEqual(on.frame(at: 1), CardFrame.still(two))
        // Always on, never past the end and back, and the number turns with it.
        var last = on.frame(at: 0)
        for step in 1 ... 100 {
            let now = on.frame(at: Double(step) / 100)
            XCTAssertGreaterThanOrEqual(now.level, last.level)
            XCTAssertLessThanOrEqual(now.level, 0.64)
            XCTAssertEqual(now.closing, 0)
            XCTAssertEqual(now.turned ?? 1, step == 100 ? 1 : (now.level - 0.41) / 0.23, accuracy: 1e-9)
            last = now
        }
    }

    /// From a card that knew nothing of the school no light runs to a closing.
    func testNoLightRunsWhereNothingWasKnown() throws {
        let closed = try XCTUnwrap(try faces()["closed"])
        let now = try teller("2027-01-12T10:50:00Z")
        let turn = CardMove(from: now.waits, to: closed, isStill: false).seconds
        XCTAssertEqual(CardMove(from: now.noData, to: closed, isStill: false).seconds, turn)
        XCTAssertEqual(CardMove(from: LiveCard.unreadable.hill, to: closed, isStill: false).seconds, turn)
        XCTAssertGreaterThan(CardMove(from: now.old(since: now.now), to: closed, isStill: false).seconds, 3)
    }

    func testAClosingFillsItAndThenSaysSo() throws {
        let all = try faces()
        let closed = try XCTUnwrap(all["closed"])
        for from in ["64", "old", "nothing"] {
            let before = try XCTUnwrap(all[from])
            let move = CardMove(from: before, to: closed, isStill: false)
            XCTAssertEqual(move.seconds, 1.2 + 2.4 * (1 - before.level) + 0.4, accuracy: 1e-9)
            var last = move.frame(at: 0)
            XCTAssertEqual(last.level, before.level)
            XCTAssertEqual(last.last, 1)
            var isWhole = false
            for step in 1 ... 400 {
                let now = move.frame(at: Double(step) / 400)
                XCTAssertGreaterThanOrEqual(now.level, last.level)
                // At rest it has the closing's own colors.
                let turned = now.light == CardPlan.closing ? 1 : now.closing
                XCTAssertGreaterThanOrEqual(turned, last.closing)
                // A fifth of a second, and the number is gone.
                XCTAssertTrue(now.last == 0 || Double(step) / 400 * move.seconds < 0.2)
                // The word comes when the light is at the tip and the sky is blue.
                XCTAssertTrue(now.next == 0 || (now.level == 1 && turned == 1))
                isWhole = isWhole || now.level == 1
                last = now
            }
            XCTAssertTrue(isWhole)
            XCTAssertEqual(last, CardFrame.still(closed))
            XCTAssertEqual(last.level, 1)
            XCTAssertEqual(last.light, CardPlan.closing)
        }
    }

    func testAClosingTakenBack() throws {
        let all = try faces()
        let closed = try XCTUnwrap(all["closed"])
        let one = try XCTUnwrap(all["41"])
        let move = CardMove(from: closed, to: one, isStill: false)
        XCTAssertEqual(move.seconds, 0.4 + 1.2 + 2.4 * 0.59, accuracy: 1e-9)
        XCTAssertEqual(move.frame(at: 0).level, 1)
        XCTAssertEqual(move.frame(at: 0).closing, 1)
        for step in 0 ... 200 {
            let now = move.frame(at: Double(step) / 200)
            // The word is gone before the light falls and before there is a number.
            XCTAssertTrue(now.last == 0 || (now.level == 1 && now.next == 0))
        }
        XCTAssertEqual(move.frame(at: 1), CardFrame.still(one))
    }

    /// Any other change moves no light, and nothing but a closing ever fills the snowflake.
    func testEverythingElseTakesTheOthersPlace() throws {
        let all = try faces()
        for (from, before) in all {
            for (to, next) in all where from != to {
                let move = CardMove(from: before, to: next, isStill: false)
                let frames = (0 ... 100).map { move.frame(at: Double($0) / 100) }
                if to != "closed", from != "closed" {
                    XCTAssertFalse(frames.contains { $0.level > mostOfAChance || $0.closing > 0 }, "\(from) to \(to)")
                }
                XCTAssertEqual(frames.last, CardFrame.still(next))
                if [from, to].contains("late") || from == "waits" {
                    XCTAssertEqual(move.seconds, 0.4)
                    XCTAssertTrue(frames.allSatisfy { $0.level == next.level })
                }
            }
        }
        // The highest chance keeps the tip dark, on its way too.
        let most = CardMove(from: try XCTUnwrap(all["41"]), to: try XCTUnwrap(all["most"]), isStill: false)
        XCTAssertEqual(most.frame(at: 1).level, 0.95)
    }

    // The measures ----------------------------------------------------------------------------

    /// The design's own table, in points of the card.
    func testTheMeasuresOfTheDesign() {
        XCTAssertEqual(CardPlan.height(width: 240, grown: 1), 262)
        let plan = CardPlan(width: 240, height: 262, grown: 1)
        // The hill, from the widget's points to the card's.
        XCTAssertEqual(plan.hill.middle * plan.unit, 120, accuracy: 1e-9)
        XCTAssertEqual(plan.hill.foot * plan.unit, 137.4, accuracy: 0.05)
        XCTAssertEqual(plan.hill.crest * plan.unit, 145.4, accuracy: 0.05)
        XCTAssertEqual(plan.hill.scale * plan.unit, 0.1847, accuracy: 0.0001)
        XCTAssertEqual(plan.height, 262)
        XCTAssertEqual([plan.nameFrom, plan.nameAt, plan.nameSize], [42.7, 18, 12.3])
        XCTAssertEqual([plan.side, plan.bigAt, plan.numberSize, plan.wordSize, plan.daySize], [23.4, 214, 73, 59.9, 18.3])
        XCTAssertEqual(plan.lineAt, 239.6, accuracy: 1e-9)
        XCTAssertEqual(plan.lineSize, 17.5)
        XCTAssertFalse(plan.hasRows)
        // The light: nothing at the foot, the tip at the whole, and the tip dark at the highest chance.
        XCTAssertEqual(plan.hill.level(0), plan.hill.foot)
        XCTAssertLessThan(plan.hill.level(1), plan.hill.top)
        XCTAssertGreaterThan((plan.hill.level(mostOfAChance) - plan.hill.top) * plan.unit, 4)
    }

    /// Every text size, breadth and height: the last line ends inside the card, the name over the snowflake, and a card
    /// gets what it asks for.
    func testTheCardHoldsAllOfIt() {
        for grown in [0.8, 1, 1.13, 1.27, 1.4, 1.67, 2, 2.4, 2.8, 3.27] {
            for wide in [200, 240, 255, 280, 324.0] {
                let asked = CardPlan.height(width: wide, grown: grown)
                for high in [150, 220, 252, 262, asked.rounded(), asked, asked + 60] {
                    let plan = CardPlan(width: wide, height: high, grown: grown)
                    XCTAssertLessThanOrEqual(plan.height, high + 1.001)
                    XCTAssertGreaterThanOrEqual(plan.height, min(high, asked) - asked * 0.1 - 1)
                    // The icon the card draws itself ends before the name, on a card pressed low by a keyboard too.
                    XCTAssertLessThan(35 * plan.iconShare, plan.nameFrom)
                    XCTAssertEqual(18 * plan.iconShare, plan.nameAt, accuracy: 1e-9)
                    let end = plan.lineAt + plan.lineStep + 0.25 * plan.lineSize
                    XCTAssertLessThan(end, plan.height)
                    XCTAssertGreaterThanOrEqual(plan.hill.top * plan.unit, plan.nameRoom)
                    XCTAssertGreaterThanOrEqual(plan.nameRoom, 2.43 * plan.nameSize)
                    XCTAssertLessThan(plan.bigAt - 0.72 * plan.numberSize, plan.lineAt)
                    XCTAssertGreaterThan(plan.lineAt - plan.bigAt, 0.75 * plan.lineSize)
                }
                let own = CardPlan(width: wide, height: asked, grown: grown)
                XCTAssertEqual(own.height, asked, accuracy: 1e-6)
            }
        }
        XCTAssertEqual(CardPlan.width(grown: 0.8), 240)
        XCTAssertEqual(CardPlan.width(grown: 3), 324)
    }

    /// Asked for its size, or laid out, before there is a room, a card is the usual one: it never asks for nothing.
    func testACardWithNoRoomYetIsTheUsualOne() {
        for room in [0, -48, 20, Double.nan] {
            XCTAssertEqual(CardPlan.width(in: room, grown: 1), 240)
            XCTAssertEqual(CardPlan.width(in: room, grown: 3), 324)
        }
        XCTAssertEqual(CardPlan.width(in: Double.greatestFiniteMagnitude, grown: 1), 240)
        XCTAssertEqual(CardPlan.width(in: 200, grown: 1), 200)
        XCTAssertEqual(CardPlan.width(in: 280, grown: 3), 280)
        for (wide, high) in [(0, 0), (240, 0), (0, 262), (-1, 100), (Double.nan, Double.nan)] {
            let plan = CardPlan(width: wide, height: high, grown: 3)
            XCTAssertEqual(plan.height, CardPlan.height(width: 240, grown: 1))
            XCTAssertEqual(plan.wordSize, 59.9)
            XCTAssertEqual(plan.hill.width * plan.unit, 240, accuracy: 1e-9)
        }
    }

    /// A room too low to read the card in has its few words alone; one with no height yet is the usual card's.
    func testALowRoomHasTheFewWords() throws {
        XCTAssertEqual([-1, 0, 1, 60, 99, 100, 262, Double.nan].map { CardPlan.isLow($0) }, [false, false, true, true, true, false, false, false])
        let now = try teller("2027-01-11T22:03:00Z")
        func few(_ kind: CardWord.Kind) throws -> [String] {
            let own = now.hill(try word(kind, "2027-01-11T22:02:00Z")).few
            return (own.big + [own.small].compactMap { $0 }).map(plain)
        }
        XCTAssertEqual(try few(.chance(0.41)), ["41", "%", "Chance of no school"])
        XCTAssertEqual(try few(row(.closed)).first, "Closed")
    }

    /// The letters in the snow and in the sky can be read: at least 4.5 to 1 on what is behind them.
    func testTheWordsCanBeRead() {
        func bright(_ color: TokenColor) -> Double {
            let parts = [color.red, color.green, color.blue].map { part -> Double in
                let value = Double(part) / 255
                return value <= 0.03928 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
        }
        func ratio(_ one: TokenColor, _ other: TokenColor) -> Double {
            let pair = [bright(one), bright(other)].sorted()
            return (pair[1] + 0.05) / (pair[0] + 0.05)
        }
        let lights: [Night.Light] = [.chance(0.41), .plain, .out] + StatusKey.allCases.map { Night.Light.posted($0, isNew: true) }
        for light in lights {
            let ink = HillInk.of(light)
            XCTAssertGreaterThan(ratio(CardPlan.name(light), ink.sky[0]), light == CardPlan.closing ? 3.4 : 4.5, "\(light)")
            XCTAssertGreaterThan(ratio(ink.small, ink.snow[2]), light == CardPlan.closing ? 3.8 : 4, "\(light)")
            // The big thing: 3 to 1.
            XCTAssertGreaterThan(ratio(ink.ink, ink.snow[1]), 3, "\(light)")
            // The picture that is sent: white on its button, which stands out from the snow around it, and its lines in the sky as far
            // down as the last of them is.
            guard light != .out else {
                continue
            }
            let plan = SentPlan()
            let down = plan.linesAt[1] / plan.height / plan.skyEnd
            XCTAssertGreaterThan(ratio(TokenColor(0xFFFFFF), SentPlan.button(light)), 4.5, "\(light)")
            XCTAssertGreaterThan(ratio(SentPlan.button(light), ink.snow[2]), 3, "\(light)")
            XCTAssertGreaterThan(ratio(ink.name, ink.sky[0].turned(to: ink.sky[1], down)), light == CardPlan.closing ? 3.8 : 4.5, "\(light)")
            XCTAssertGreaterThan(ratio(ink.big, ink.sky[1]), 3, "\(light)")
        }
    }

    /// The colors on the way to a closing begin at the one and end at the other, and the figures of a number are its own.
    func testTheColorsAndTheFiguresTurn() {
        let one = HillInk.of(.chance(0.41))
        let two = HillInk.of(CardPlan.closing)
        XCTAssertEqual(one.turned(to: two, 0), one)
        XCTAssertEqual(one.turned(to: two, 1), two)
        XCTAssertEqual(TokenColor(0x0000FF).turned(to: TokenColor(0xFF0001), 0.5), TokenColor(0x800080))
        XCTAssertEqual(ShownText(">99").figures.map { $0.own.drawnString }, [">", "9", "9"])
        XCTAssertEqual(ShownText(">99").figures.map { $0.upTo.drawnString }, [">", ">9", ">99"])
    }
}
