import XCTest
@testable import SnowlightCore

/// What VoiceOver reads in place of the short words that are drawn (Words/SpokenWords.swift).
final class SpokenWordsTests: XCTestCase {
    private func model(_ name: String) throws -> MySchoolModel {
        return mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: try FixtureFile.json("tour/\(name).json"), viewerZone: nil), name))
    }

    func testAnAmountIsReadInWholeWords() {
        let cases: [(String, String)] = [
            ("6 to 9\u{00A0}in", "6 to 9 inches"), ("6 to 9\u{00A0}in by 1\u{00A0}PM", "6 to 9 inches by 1 PM"), ("0.2\u{00A0}in", "0.2 inches"),
            ("1\u{00A0}in", "1 inch"), ("Snow 1 to 2\u{00A0}in", "Snow 1 to 2 inches"), ("Active", "Active"),
        ]
        for (drawn, said) in cases {
            XCTAssertEqual(ShownText(drawn).aloud.drawnString, said)
        }
    }

    func testATimeToComeIsReadInWholeWords() {
        let cases: [(String, String)] = [
            ("4h\u{00A0}46m", "4 hours 46 minutes"), ("1h\u{00A0}1m", "1 hour 1 minute"), ("8h", "8 hours"), ("45m", "45 minutes"),
            ("In 4h 46m", "In 4 hours 46 minutes"), ("Wednesday, in 13h", "Wednesday, in 13 hours"), ("2 to 5\u{00A0}AM", "2 to 5 AM"),
        ]
        for (drawn, said) in cases {
            XCTAssertEqual(ShownText(drawn).aloud.drawnString, said)
        }
    }

    /// The callout's chip is one word; what is read of it says the day, and is the big status's own line.
    func testTheCalloutSaysTheDayOfItsStatus() throws {
        for (name, said) in [("tour-closed", "Closed today"), ("tour-tomorrow", "Closed tomorrow"), ("tour-delayed", "Delayed start today")] {
            let shown = try model(name)
            XCTAssertEqual(shown.callout?.said?.drawnString, said, name)
            guard case .posted(let posted) = shown.lead else {
                XCTFail("\(name) leads with \(shown.lead)")
                continue
            }
            XCTAssertEqual(shown.callout?.said, posted.spoken, name)
        }
    }

    func testAChanceIsReadWithWhatItIsAChanceOf() throws {
        let shown = try model("tour-chance")
        XCTAssertEqual(shown.callout?.said?.drawnString, "62% chance of no school Tuesday")
        XCTAssertEqual(shown.chance?.said.drawnString, "62% chance of no school Tuesday")
        XCTAssertEqual(shown.callout?.chip?.drawnString, "62%")
        // Nothing of it is a word of the page: it is read and never drawn.
        XCTAssertFalse(shownTexts(in: shown).contains { $0.drawnString == "62% chance of no school Tuesday" })
    }

    func testAnUnlitSchoolIsReadByItsNameAlone() throws {
        let shown = try model("tour-nothing")
        XCTAssertNotNil(shown.callout)
        XCTAssertNil(shown.callout?.said)
    }
}
