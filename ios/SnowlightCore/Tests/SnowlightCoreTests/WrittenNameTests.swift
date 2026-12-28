import Foundation
import XCTest
@testable import SnowlightCore

/// Names as the site shows them (web/src/text/names.ts), for every case of written-names.json:
/// the case of a name written in capitals, each shortening spelled out where the site spells it
/// out and left alone where it does not, and where a match in the written name lies in the
/// shown one.
final class WrittenNameTests: XCTestCase {
    private static func shown(_ raw: String, _ state: String?, _ district: Bool = false) -> String {
        let layout = WrittenName.layout(Array(raw.utf16), WrittenName.Hint(state: state, district: district))
        return String(decoding: layout.flatMap { $0.text }, as: UTF16.self)
    }

    private static func ranges(_ value: GoldenValue) -> [Range<Int>] {
        return (value.entries ?? []).compactMap { pair in
            let ends = (pair.entries ?? []).compactMap { $0.numeric }
            return ends.count == 2 && ends[0] <= ends[1] ? Int(ends[0])..<Int(ends[1]) : nil
        }
    }

    func testNamesAsTheSiteShowsThem() throws {
        let differences = Differences()
        var contexts: [String] = []
        for value in try GoldenFile.family("written-names").cases {
            guard let read = kindOf(value) else {
                differences.note("a case this test cannot read: \(value)")
                continue
            }
            let entries = read.entries
            switch read.kind {
            case "name":
                // ["name", state, district, written, shown, ranges in, ranges out]
                differences.compared()
                let raw = entries[3].text ?? ""
                let mine = WrittenNameTests.shown(raw, entries[1].text, entries[2].flag ?? false)
                let layout = WrittenName.layout(Array(raw.utf16), WrittenName.Hint(state: entries[1].text, district: entries[2].flag ?? false))
                let given = WrittenNameTests.ranges(entries[5]).filter { !$0.isEmpty }
                let carried = WrittenName.shownRanges(layout, Array(raw.utf16), given)
                if mine != entries[4].text || carried != WrittenNameTests.ranges(entries[6]) {
                    differences.note("\"\(raw)\": the site \(entries[4]) \(entries[6]), the app \"\(mine)\" \(carried)")
                }
            case "place":
                differences.compared()
                let mine = String(decoding: WrittenName.cased(Array((entries[1].text ?? "").utf16)), as: UTF16.self)
                if mine != entries[2].text {
                    differences.note("\(entries[1]): the site \(entries[2]), the app \"\(mine)\"")
                }
            case "words":
                contexts = (entries[1].entries ?? []).compactMap { $0.text }
            case "pairs":
                // ["pairs", word, state, [`Ox <word> <context> Yu`, `Ox <context> <word>`, ...]]
                let word = entries[1].text ?? ""
                let want = (entries[3].entries ?? []).compactMap { $0.text }
                let mine = contexts.flatMap { context in
                    [WrittenNameTests.shown("Ox \(word) \(context) Yu", entries[2].text), WrittenNameTests.shown("Ox \(context) \(word)", entries[2].text)]
                }
                XCTAssertEqual(mine.count, want.count)
                XCTAssertGreaterThan(want.count, 100)
                for (one, other) in zip(mine, want) {
                    differences.compared()
                    if one != other {
                        differences.note("\(word), \(entries[2]): the site \"\(other)\", the app \"\(one)\"")
                    }
                }
            case "state":
                differences.compared()
                if golden(WrittenName.state(ofID: entries[1].text ?? "")) != entries[2] {
                    differences.note("\(entries[1]): the site \(entries[2])")
                }
            default:
                differences.note("a case this test cannot read: \(value)")
            }
        }
        differences.report("written-names")
        XCTAssertGreaterThan(differences.checked, 5000)
    }
}
