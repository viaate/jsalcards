import Foundation
import XCTest
@testable import SnowlightCore

/// How the question about age goes on with an iOS that answers, answers late or never does (State/AgeTalk.swift).
final class AgeTalkTests: XCTestCase {
    /// Stands in for iOS: it answers after so many quarters of a second, or never, and may have its own question up meanwhile.
    private struct Tool {
        var answer: AgeAnswer = .unknown
        var after: Int?
        var isUp = false
    }

    /// The view and the clock: what a person would see and what is told.
    private struct Asking {
        var talk = AgeTalk()
        var isOpen = false
        var opened: Int?
        var told: [AgeAnswer] = []

        mutating func take(_ step: AgeTalk.Step, at quarter: Int = 0) {
            switch step {
            case .nothing:
                break
            case .opens:
                isOpen = true
                opened = quarter
            case .closes:
                isOpen = false
                take(talk.gone(), at: quarter)
            case .tells(let answer):
                told.append(answer)
            }
        }

        /// So many quarters of a second go by.
        mutating func run(_ tool: Tool, _ quarters: ClosedRange<Int>) {
            for quarter in quarters {
                if quarter == tool.after {
                    take(talk.hear(phone: tool.answer), at: quarter)
                }
                take(talk.waited(isCovered: tool.isUp && quarter < (tool.after ?? Int.max)), at: quarter)
            }
        }

        mutating func say(_ answer: AgeAnswer) {
            take(talk.hear(person: answer))
        }
    }

    private let tenSeconds = 10_000 / AgeTalk.quarterMs

    func testAPhoneThatNeverAnswersIsWaitedForSixSecondsAndThenTheAppAsks() {
        var one = Asking()
        one.run(Tool(), 1...400)
        XCTAssertEqual(one.opened.map { $0 * AgeTalk.quarterMs }, 6000)
        XCTAssertTrue(one.isOpen)
        XCTAssertEqual(one.told, [])
        one.say(.old)
        XCTAssertFalse(one.isOpen)
        XCTAssertEqual(one.told, [.old])
    }

    func testTooYoungAfterTenSecondsClosesTheAppsOwnQuestion() {
        var one = Asking()
        one.run(Tool(answer: .young, after: tenSeconds), 1...(tenSeconds - 1))
        XCTAssertTrue(one.isOpen)
        one.run(Tool(answer: .young, after: tenSeconds), tenSeconds...400)
        XCTAssertFalse(one.isOpen)
        XCTAssertEqual(one.told, [.young], "once, and it stays off")
    }

    func testTooYoungAfterTenSecondsWinsOverWhatThePersonSaid() {
        var one = Asking()
        one.run(Tool(), 1...30)
        one.say(.old)
        one.run(Tool(answer: .young, after: tenSeconds), 31...400)
        XCTAssertEqual(one.told, [.old, .young], "what was turned on goes off again")

        // Said yes, and the question is still on its way out.
        var talk = AgeTalk()
        XCTAssertEqual(talk.hear(phone: .unknown), .opens)
        XCTAssertEqual(talk.hear(person: .old), .closes)
        XCTAssertEqual(talk.hear(phone: .young), .nothing)
        XCTAssertEqual(talk.gone(), .tells(.young))
        XCTAssertEqual(talk.hear(phone: .young), .nothing, "told once")

        // Put off, and then found too young.
        var off = Asking()
        off.run(Tool(), 1...30)
        off.say(.unknown)
        off.run(Tool(answer: .young, after: tenSeconds), 31...400)
        XCTAssertEqual(off.told, [.unknown, .young])
    }

    func testOldEnoughAfterTenSecondsChangesNothing() {
        let late = Tool(answer: .old, after: tenSeconds)
        var one = Asking()
        one.run(late, 1...400)
        XCTAssertTrue(one.isOpen, "the app's question stays")
        XCTAssertEqual(one.told, [])
        one.say(.young)
        XCTAssertEqual(one.told, [.young])

        var two = Asking()
        two.run(late, 1...30)
        two.say(.young)
        two.run(late, 31...400)
        XCTAssertEqual(two.told, [.young])

        var off = Asking()
        off.run(late, 1...30)
        off.say(.unknown)
        off.run(late, 31...400)
        XCTAssertEqual(off.told, [.unknown])
    }

    func testAPhoneWithItsQuestionUpIsWaitedForAsLongAsItTakes() {
        for answer in [AgeAnswer.old, .young] {
            var one = Asking()
            one.run(Tool(answer: answer, after: 2000, isUp: true), 1...3000)
            XCTAssertNil(one.opened, "the app asks nothing itself")
            XCTAssertEqual(one.told, [answer])
        }
    }

    func testAQuestionOfThePhonesClosedWithoutAnAnswerIsFollowedByTheAppsOwn() {
        var one = Asking()
        one.run(Tool(answer: .unknown, after: 80, isUp: true), 1...400)
        XCTAssertEqual(one.opened, 80, "at once")
        XCTAssertEqual(one.told, [])
        // And that one closed too, by a swipe.
        XCTAssertEqual(one.talk.gone(), .tells(.unknown))
        XCTAssertEqual(one.talk.gone(), .nothing)
        XCTAssertEqual(one.talk.waited(isCovered: false), .nothing)
    }
}
