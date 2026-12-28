import Foundation
import XCTest
@testable import SnowlightCore

/// The app's own formats for My School (Words/AppFormat.swift, M1 4.2a, as the lead ruled):
/// each held to answers written out here, and the season card held to the site's own season
/// line over every case of season-line.json, so its numbers and its day are always the site's.
final class AppFormatTests: XCTestCase {
    /// The day line for the first day of each month of 2027 and for the tour's two days: all
    /// 12 month names drawn, each after the site's own weekday.
    func testTheDayLineForEveryMonth() throws {
        let written: [(String, String)] = [
            ("2027-01-01", "Friday, January 1"),
            ("2027-02-01", "Monday, February 1"),
            ("2027-03-01", "Monday, March 1"),
            ("2027-04-01", "Thursday, April 1"),
            ("2027-05-01", "Saturday, May 1"),
            ("2027-06-01", "Tuesday, June 1"),
            ("2027-07-01", "Thursday, July 1"),
            ("2027-08-01", "Sunday, August 1"),
            ("2027-09-01", "Wednesday, September 1"),
            ("2027-10-01", "Friday, October 1"),
            ("2027-11-01", "Monday, November 1"),
            ("2027-12-01", "Wednesday, December 1"),
            ("2027-01-12", "Tuesday, January 12"),
            ("2027-01-13", "Wednesday, January 13"),
        ]
        for (day, line) in written {
            XCTAssertEqual(try AppFormat.dayLine(day).drawnString, line, day)
        }
        XCTAssertEqual(AppWords.months.count, 12)
        // A text that is not a calendar day is refused, as the site's weekday refuses it.
        XCTAssertThrowsError(try AppFormat.dayLine("2027-02-30"))
        XCTAssertThrowsError(try AppFormat.dayLine("2027-1-12"))
    }

    /// The district line of a public school, with the site's own grades: a line of it breaks at the dot and
    /// not before the grades, but at the accessibility text sizes, where the view takes its loose form.
    func testTheDistrictLine() throws {
        let district = ShownText("Synthetic District One")
        let written: [(String, String, String)] = [
            ("06", "08", "Synthetic District One · Grades\u{00A0}6–8"),
            ("KG", "05", "Synthetic District One · Grades\u{00A0}K–5"),
            ("PK", "12", "Synthetic District One · Grades\u{00A0}PK–12"),
            ("KG", "KG", "Synthetic District One · Grades\u{00A0}K"),
        ]
        for (low, high, line) in written {
            let grades = try SiteFormat.grades(low, high)
            XCTAssertEqual(AppFormat.districtLine(district: district, grades: grades).drawnString, line, "\(low) to \(high)")
            let loose = line.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
            XCTAssertEqual(AppFormat.districtLine(district: district, grades: grades).loose.drawnString, loose, "\(low) to \(high)")
        }
    }

    /// For every case of season-line.json: the card says the site line's numbers, words and day, in the
    /// site's order, each number before its word; where the site throws there is no card.
    func testTheSeasonCardAsTheSitesLine() throws {
        let file = try GoldenFile.family("season-line")
        let differences = Differences()
        var none = 0
        var dated = 0
        var alone = 0
        for value in file.cases {
            // [closed, delayed, remote, earlyDismissal, since, seasonFormat.line(days, since)]
            guard let entries = value.entries, entries.count == 6 else {
                differences.note("a case this test cannot read: \(value)")
                continue
            }
            var counts: [Int] = []
            for entry in entries[0..<4] {
                if let number = entry.numeric, let whole = Int(exactly: number) {
                    counts.append(whole)
                }
            }
            let since = entries[4].text
            guard counts.count == 4, since != nil || entries[4] == .null else {
                differences.note("a case this test cannot read: \(value)")
                continue
            }
            differences.compared()
            let days = SeasonDays(closed: counts[0], delayed: counts[1], remote: counts[2], earlyDismissal: counts[3])
            let card = SchoolLines.seasonCard(days, since: since)
            guard let line = entries[5].text else {
                none += 1
                if entries[5] != GoldenValue.throwsMark || card != nil {
                    differences.note("\(counts): the site gives no line, the app \(String(describing: card))")
                }
                continue
            }
            let key = "This school year"
            let joiner = since == nil ? ": " : ", "
            guard line.hasPrefix(key + joiner) else {
                differences.note("\(counts): the site's line does not start with its key: \(line)")
                continue
            }
            guard let shown = card else {
                differences.note("\(counts): the site has a line, the app no card: \(line)")
                continue
            }
            // Read the site's own line back: "This school year, since Oct 27: closed 2 days, delayed 1."
            let after = String(line.dropFirst((key + joiner).count))
            let halves = after.components(separatedBy: ": ")
            guard halves.count == (since == nil ? 1 : 2), let list = halves.last, list.hasSuffix(".") else {
                differences.note("\(counts): the site's line does not read back: \(line)")
                continue
            }
            var parts: [String] = []
            for (index, part) in list.dropLast().components(separatedBy: ", ").enumerated() {
                // "closed 2 days" or "dismissed early 1": the words, then the number, and the first's unit.
                var words = part.components(separatedBy: " ")
                if index == 0 {
                    words = Array(words.dropLast())
                }
                guard words.count > 1, let number = words.last else {
                    differences.note("\(counts): a part of the site's line does not read back: \(part)")
                    continue
                }
                parts.append(number + " " + words.dropLast().joined(separator: " "))
            }
            var said: String = parts.joined(separator: " · ")
            var from: String?
            if since == nil {
                alone += 1
            } else {
                dated += 1
                said += " "
                from = halves[0]
            }
            if shown.key.drawnString != key || shown.counts.drawnString != said || shown.since?.drawnString != from {
                differences.note("\(counts): the site \(line), the app \(shown)")
            }
        }
        differences.report("season-line, the season card")
        XCTAssertEqual([none, dated, alone], [1, 765, 255], "season-line.json: no line, a since, no since")
    }

    /// The app's dot is the site's dot (`DOT`), character for character.
    func testTheDotIsTheSites() {
        XCTAssertEqual(AppWords.dot.drawnString, SiteFormat.dot)
        XCTAssertEqual(Array(AppWords.dot.drawnString.unicodeScalars).map { $0.value }, [0x20, 0xB7, 0x20])
    }

    /// Each count above 0 is a part, in the site's order, with a dot between two; a since after them has its space.
    func testTheSeasonCountsParts() throws {
        let written: [(SeasonDays, String)] = [
            (SeasonDays(closed: 2, delayed: 0, remote: 0, earlyDismissal: 0), "2 closed"),
            (SeasonDays(closed: 0, delayed: 1, remote: 0, earlyDismissal: 0), "1 delayed"),
            (SeasonDays(closed: 2, delayed: 1, remote: 0, earlyDismissal: 0), "2 closed · 1 delayed"),
            (SeasonDays(closed: 0, delayed: 0, remote: 3, earlyDismissal: 0), "3 remote"),
            (SeasonDays(closed: 12, delayed: 10, remote: 3, earlyDismissal: 2), "12 closed · 10 delayed · 3 remote · 2 dismissed early"),
            (SeasonDays(closed: 1284, delayed: 0, remote: 0, earlyDismissal: 0), "1,284 closed"),
        ]
        for (days, line) in written {
            XCTAssertEqual(try AppFormat.seasonCounts(days, beforeSince: true).drawnString, line + " ")
            XCTAssertEqual(try AppFormat.seasonCounts(days, beforeSince: false).drawnString, line)
        }
        XCTAssertThrowsError(try AppFormat.seasonCounts(SeasonDays(closed: 0, delayed: 0, remote: 0, earlyDismissal: 0), beforeSince: true))
        XCTAssertThrowsError(try AppFormat.seasonCounts(SeasonDays(closed: -1, delayed: 2, remote: 0, earlyDismissal: 0), beforeSince: true))
        XCTAssertEqual(try AppFormat.seasonSince("2026-10-27").drawnString, "since Oct 27")
    }

    /// The form the card draws under the accessibility text sizes: a line breaks after a dot or before "since".
    func testTheSeasonLineBreaksBetweenItsParts() {
        XCTAssertEqual(
            ShownText("12 closed · 2 dismissed early ").tight.drawnString,
            "12\u{00A0}closed\u{00A0}· 2\u{00A0}dismissed\u{00A0}early "
        )
        XCTAssertEqual(ShownText("since Oct 27").tight.drawnString, "since\u{00A0}Oct\u{00A0}27")
        XCTAssertEqual(ShownText("2 closed").tight.loose, ShownText("2 closed"))
        XCTAssertEqual(ShownText("").tight, ShownText(""))
        XCTAssertEqual(ShownText("Remote").whole.drawnString, "Remote\u{00A0}")
    }
}
