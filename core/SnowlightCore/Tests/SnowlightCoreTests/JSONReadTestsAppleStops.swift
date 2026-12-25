import Foundation
import Testing
@testable import SnowlightCore

/// Whether this machine's JSONDecoder, the judge of the reader's tests, reads numbers with Apple's
/// own strtod: on Apple's platforms, and nowhere else. The one thing a test here may ask of the
/// platform (ios/README.md, rule 6), and all it may turn on is which process a row is judged in.
#if canImport(Darwin)
let judgeReadsNumbersWithApplesStrtod = true
#else
let judgeReadsNumbersWithApplesStrtod = false
#endif

/// The rows of the edge table (`EdgeCases.stopApplesStrtod`) that stop Apple's own strtod, and so
/// the process that hands them to Apple's JSONDecoder (LEAD-RULINGS R34). XCTest runs every test in
/// one process, so there such a row would end the run. Each is handed to JSONDecoder here, in a
/// child process of its own, which on Apple's platforms must stop, by the signal and in the file
/// the assertion is in; a child that reads the row there instead fails this test, and then Apple
/// has mended it (ios/README.md says what to do). Elsewhere the child must read the row as the
/// table says, as JSONDecoder does in the tests' own process too. Swift Testing starts the child
/// (an exit test); XCTest has no such thing. The one test here that starts a process
/// (ios/README.md, rule 4). The app's reader reads each of these rows on every machine, in
/// `testTheEdgeCasesReadAsTheTableSays`.
struct JSONReadTestsAppleStops {
    @Test func testJSONDecoderStopsOnTheRowsThatStopApplesStrtod() async {
        // On every machine a child process reads a number that stops no parser: so a child below
        // that stops was stopped by its row.
        await #expect(processExitsWith: .success) {
            try #require(sameRead(JSONDecoderRead.read(Data("[0.1]".utf8)), .array([.number(0.1)])))
        }
        let rows = EdgeCases.stopApplesStrtod()
        #expect(rows.count == 7)
        for row in rows.indices {
            let name = rows[row].0
            let ends: ExitTest.Condition = judgeReadsNumbersWithApplesStrtod ? .signal(SIGABRT) : .success
            let child = await #expect(processExitsWith: ends, observing: [\.standardErrorContent], "row \(row), \(name)") { [row = row as Int] in
                let (name, bytes, expected) = EdgeCases.stopApplesStrtod()[row]
                try #require(sameRead(JSONDecoderRead.read(Data(bytes)), expected), "JSONDecoder: \(name)")
            }
            if judgeReadsNumbersWithApplesStrtod {
                // "Assertion failed: (...), function divideMPByMP, file strtofp.c, line 1390."
                let said = String(decoding: child?.standardErrorContent ?? [], as: UTF8.self)
                #expect(said.contains("strtofp.c"), "row \(row) stopped elsewhere than in Apple's strtod: \(said)")
            }
        }
    }
}
