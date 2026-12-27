import XCTest
@testable import SnowlightCore

/// When this copy of the app stops opening (Files/InstallEnd.swift, Words/InstallLines.swift,
/// Screens/SettingsFoot.swift; lead R39). Every profile here is made up and holds the two keys that are
/// looked for: no team, no name and no phone is in one.
final class InstallEndTests: XCTestCase {
    private let chicago = "America/Chicago"

    /// Monday, December 28 at 11:19 PM in Chicago, the lead's own example.
    private let end: Int64 = 1_798_521_540_000

    /// The key of the list of phones, which a profile made for a phone has (here with none in it).
    private let phones = "<key>ProvisionedDevices</key><array/>"

    private func profile(_ text: String) -> InstallEnd? {
        return InstallEnd(profile: Data((phones + text).utf8))
    }

    private func known() throws -> InstallEnd {
        return try XCTUnwrap(profile("<key>ExpirationDate</key>\n\t<date>2026-12-29T05:19:00Z</date>"))
    }

    private func clock(_ before: Int64, zone: String? = nil, hours24: Bool = false) -> InstallClock {
        return InstallClock(now: end - before, zone: Data((zone ?? chicago).utf8), hours24: hours24)
    }

    func testTheEndIsReadFromTheBytesRoundIt() throws {
        XCTAssertEqual(try known().at, end)
        // As it lies in the signed envelope: other bytes, no text of them, before it and after it.
        var bytes = Data([0x30, 0x82, 0x00, 0xFF, 0x3C, 0x6B, 0x65, 0x79])
        bytes.append(Data("<plist><dict>\n\t<key>CreationDate</key>\n\t<date>2026-12-22T05:19:00Z</date>\n\t<key>ExpirationDate</key>\r\n \t<date>2026-12-29T05:19:00Z</date>\n\t\(phones)\n</dict></plist>".utf8))
        bytes.append(Data([0xFE, 0x00, 0x3C]))
        XCTAssertEqual(InstallEnd(profile: bytes)?.at, end)
        // And of a part of other data, whose places do not start at 0.
        XCTAssertEqual(InstallEnd(profile: bytes.dropFirst(8))?.at, end)
    }

    func testNoEndIsTakenFromAnythingElse() {
        let key = "<key>ExpirationDate</key>"
        let date = "<date>2026-12-29T05:19:00Z</date>"
        for text in [
            "", "<", key, date, "<key>CreationDate</key>\(date)",
            // Cut off, at every place that matters.
            "\(key)\n", "\(key)<dat", "\(key)<date>2026-12-29T05:19", "\(key)<date>2026-12-29T05:19:00Z", "\(key)<date>2026-12-29T05:19:00Z</dat",
            // Two of them: which one is the app's is not known.
            "\(key)\(date)\(key)\(date)", "\(key)\(date)\(key)<date>2027-12-29T05:19:00Z</date>",
            // Something else where the date should be, or a date that is none.
            "\(key)<string>2026-12-29T05:19:00Z</string>", "\(key)<key>Name</key>\(date)", "\(key)x\(date)",
            "\(key)<date>2026-02-30T05:19:00Z</date>", "\(key)<date>2026-12-29T05:19:00+</date>", "\(key)<date>2026-12-29 05:19:00Z</date>",
        ] {
            XCTAssertNil(profile(text), text)
        }
        // Cut off one byte at a time, it is never read as another end.
        let whole = Data("\(phones)\(key)\n\(date)".utf8)
        for count in 0..<whole.count {
            XCTAssertNil(InstallEnd(profile: whole.prefix(count)), "\(count) bytes")
        }
    }

    /// A copy from TestFlight or the App Store does not stop with its profile, which lists no phones.
    func testACopyFromTheStoreHasNoEnd() throws {
        let end = "<key>ExpirationDate</key><date>2026-12-29T05:19:00Z</date>"
        XCTAssertNotNil(profile(end))
        for text in [end, "<key>ProvisionedDevice</key><array/>" + end, "<key>Platform</key><array/>" + end] {
            XCTAssertNil(InstallEnd(profile: Data(text.utf8)), text)
        }
        // The list may stand before the date or after it.
        XCTAssertEqual(InstallEnd(profile: Data((end + phones).utf8)), profile(end))
        let foot = SettingsFoot(end: InstallEnd(profile: Data(end.utf8)), clock: clock(dayMs), reminder: .none)
        XCTAssertNil(foot.install)
    }

    func testTheLineIsTheLeadsOwn() throws {
        let known = try known()
        XCTAssertEqual(known.line(clock(dayMs))?.drawnString, "This copy works until Monday, December\u{00A0}28\u{00A0}at\u{00A0}11:19\u{00A0}PM.")
        XCTAssertEqual(known.line(clock(dayMs, hours24: true))?.drawnString, "This copy works until Monday, December\u{00A0}28\u{00A0}at\u{00A0}23:19.")
        // The same moment on other phones' clocks: another day, and minutes under ten.
        XCTAssertEqual(known.line(clock(dayMs, zone: "America/New_York"))?.drawnString, "This copy works until Tuesday, December\u{00A0}29\u{00A0}at\u{00A0}12:19\u{00A0}AM.")
        XCTAssertEqual(known.line(clock(dayMs, zone: "America/New_York", hours24: true))?.drawnString, "This copy works until Tuesday, December\u{00A0}29\u{00A0}at\u{00A0}00:19.")
        let early = try XCTUnwrap(profile("<key>ExpirationDate</key><date>2027-01-04T15:05:09Z</date>"))
        XCTAssertEqual(early.line(clock(0, hours24: true))?.drawnString, "This copy works until Monday, January\u{00A0}4\u{00A0}at\u{00A0}09:05.")
        // At the largest text sizes, where those words fill more than a line, each of them may start one.
        XCTAssertEqual(known.line(clock(dayMs))?.loose.drawnString, "This copy works until Monday, December 28 at 11:19 PM.")
        XCTAssertEqual(ShownText("Closed today").loose, ShownText("Closed today"))
    }

    func testNothingIsSaidOnceItIsPastOrWithNoClock() throws {
        let known = try known()
        XCTAssertNotNil(known.line(clock(1)))
        XCTAssertNil(known.line(clock(0)))
        XCTAssertNil(known.line(clock(-dayMs)))
        XCTAssertNil(known.line(clock(dayMs, zone: "Mars/Olympus")))
        XCTAssertNil(known.remindsIn(clock(3 * dayMs, zone: "Mars/Olympus")))
        XCTAssertNil(InstallClock(now: 0, zone: Data([0xFF, 0xFE]), hours24: false).zone)
        for past in [clock(0), clock(-1), clock(dayMs, zone: "Mars/Olympus")] {
            XCTAssertNil(SettingsFoot(end: known, clock: past, reminder: .none).install)
            XCTAssertNil(known.lastDaysLine(past))
        }
    }

    func testMySchoolSaysItInTheLastTwoDays() throws {
        let known = try known()
        XCTAssertNil(known.lastDaysLine(clock(7 * dayMs)))
        XCTAssertNil(known.lastDaysLine(clock(2 * dayMs + 1)))
        XCTAssertEqual(known.lastDaysLine(clock(2 * dayMs)), known.line(clock(2 * dayMs)))
        XCTAssertEqual(known.lastDaysLine(clock(1)), known.line(clock(1)))
    }

    /// The notice says "tomorrow", so it is due on the day before the end, whatever hour the end has.
    func testTheReminderIsDueTheEveningBefore() throws {
        let known = try known()
        let now = clock(6 * dayMs)
        // Sunday, December 27 at 6 PM in Chicago.
        let seconds = try XCTUnwrap(known.remindsIn(now))
        XCTAssertEqual(now.now + Int64(seconds * 1000), try XCTUnwrap(atWall("2026-12-27", 18 * 60, chicago)))
        for zone in ["America/New_York", "Pacific/Honolulu", "America/St_Johns", "Pacific/Kiritimati"] {
            for text in ["2026-12-29T05:19:00Z", "2026-12-29T00:00:00Z", "2026-12-28T10:30:00Z", "2027-03-15T06:59:59Z", "2027-01-01T05:00:00Z"] {
                let one = try XCTUnwrap(profile("<key>ExpirationDate</key><date>\(text)</date>"))
                let phone = InstallClock(now: one.at - 6 * dayMs, zone: Data(zone.utf8), hours24: false)
                let seconds = try XCTUnwrap(one.remindsIn(phone))
                let due = phone.now + Int64(seconds * 1000)
                XCTAssertLessThan(due, one.at)
                let wall = try XCTUnwrap(wallTime(due, zone))
                XCTAssertEqual(wall.minute, 18 * 60)
                XCTAssertEqual(siteNextDay(wall.day), localDay(one.at, zone), "\(text) in \(zone)")
            }
        }
    }

    func testNoReminderForATimePast() throws {
        let known = try known()
        let due = try XCTUnwrap(atWall("2026-12-27", 18 * 60, chicago))
        XCTAssertEqual(known.remindsIn(clock(end - due + 1)), 0.001)
        XCTAssertNil(known.remindsIn(clock(end - due)))
        XCTAssertNil(known.remindsIn(clock(1)))
        for reminder in [InstallReminder.none, .set, .refused] {
            let foot = SettingsFoot(end: known, clock: clock(end - due), reminder: reminder)
            let install = try XCTUnwrap(foot.install)
            XCTAssertNil(install.remind)
            XCTAssertNil(install.openSettings)
            XCTAssertFalse(install.isSet)
        }
    }

    func testTheButton() throws {
        let known = try known()
        let at = clock(6 * dayMs)
        let none = try XCTUnwrap(SettingsFoot(end: known, clock: at, reminder: .none).install)
        XCTAssertEqual(none.remind?.drawnString, "Remind me the day before")
        XCTAssertFalse(none.isSet)
        XCTAssertNil(none.openSettings)
        let set = try XCTUnwrap(SettingsFoot(end: known, clock: at, reminder: .set).install)
        XCTAssertEqual(set.remind, none.remind)
        XCTAssertTrue(set.isSet)
        let refused = try XCTUnwrap(SettingsFoot(end: known, clock: at, reminder: .refused).install)
        XCTAssertNil(refused.remind)
        XCTAssertEqual(refused.openSettings?.drawnString, "Open Settings")
        XCTAssertEqual(InstallEnd.notice.drawnString, "Snowlight stops opening tomorrow. Install it again to keep it.")
    }

    /// Whose app it is, Support and the last row, on every phone, the links in the words and to the pages of the site.
    func testTheLinksAreTheSitesOwn() throws {
        let foot = SettingsFoot(end: nil, clock: clock(0), reminder: .none)
        XCTAssertNil(foot.install)
        let cases = try GoldenFile.family("pages").cases
        let links = foot.links + [foot.support]
        XCTAssertEqual(links.count, cases.count)
        XCTAssertEqual(SitePage.allCases, links.map { $0.page })
        for (link, one) in zip(links, cases) {
            XCTAssertEqual(link.title.drawnString, one.at(["title"])?.text)
            // Whole and in its one form: check-ios holds the site's address, rule core.address.
            let address = try XCTUnwrap(link.page.address)
            XCTAssertEqual(address.scheme, "https")
            XCTAssertEqual(address.host, "snowlightmap.com")
            XCTAssertEqual(address.path, "/")
            XCTAssertEqual(address.query, one.at(["page"])?.text)
        }
        XCTAssertEqual(shownTexts(in: foot).map { $0.drawnString }, [
            "Not made by a school or government. It can be late or wrong, so check with your school.",
            "Support", "Map data", "OpenMapTiles", "OpenStreetMap", "Snowlight",
            "The temperature outside comes from a National Weather Service map, worked out from readings around your school. It can be off by a few degrees.",
            "How Snowlight guesses", "Privacy policy",
        ])
    }
}
