import Foundation
import XCTest
@testable import SnowlightCore

/// What the share button hands over and the school's phone and address (lead R39), against the site's own
/// share card, panel facts, phone form and link (golden family school-share): for every case the message is
/// the card's text, character for character, or none where the site offers none, and the link follows it.
final class SchoolShareTests: XCTestCase {
    /// The input of a case: a tour fixture with its changes, at another moment and on another phone, its
    /// zone the one the panel tells from its predictions file. The shown name is the row's own.
    private func input(_ fixture: JSONValue, now: Int64, viewer: String) throws -> MySchoolInput {
        var fields = try XCTUnwrap(fixture.fields)
        var record = try XCTUnwrap(fields["record"]?.fields)
        record["shown"] = try XCTUnwrap(element(record["row"]?.items ?? [], 1))
        fields["record"] = .object(record)
        let read = try XCTUnwrap(MySchoolInput.decode(read: .object(fields), viewerZone: Data(viewer.utf8)), "a variant does not decode")
        return MySchoolInput(
            closings: read.closings, predictions: read.predictions, season: read.season, school: read.school, record: read.record,
            schoolZone: toldSchoolZone(read.predictions, record: read.record), viewerZone: viewer, now: now
        )
    }

    func testEveryMessageIsTheSitesCard() throws {
        let golden = try GoldenFile.family("school-share")
        XCTAssertEqual(SchoolShare.button, SiteWords.share)
        let differences = Differences()
        var variants: [String: JSONValue] = [:]
        var answers: [Int: GoldenValue] = [:]
        // The site's own links, which the family gives last.
        var links: [String: String] = [:]
        for value in golden.cases {
            if let found = kindOf(value), found.kind == "link", let id = found.entries[1].text {
                links[id] = found.entries[2].text
            }
        }
        XCTAssertGreaterThanOrEqual(links.count, 3)
        var messages = 0
        var alone = 0
        for value in golden.cases {
            let found = try XCTUnwrap(kindOf(value))
            let entries = found.entries
            switch found.kind {
            case "variant":
                let base = try FixtureFile.json(try XCTUnwrap(entries[2].text))
                variants[try XCTUnwrap(entries[1].text)] = try XCTUnwrap(withChanges(base, entries[3]))
            case "answer":
                answers[try XCTUnwrap(entries[1].numeric.flatMap { Int(exactly: $0) })] = entries[2]
            case "case":
                differences.compared()
                let key = try XCTUnwrap(entries[1].text)
                let now = try XCTUnwrap(inputInstant(entries[2]))
                let viewer = try XCTUnwrap(entries[3].text)
                let want = try XCTUnwrap(answers[try XCTUnwrap(entries[4].numeric.flatMap { Int(exactly: $0) })])
                let model = mySchoolModel(try input(try XCTUnwrap(variants[key]), now: now, viewer: viewer))
                let link = try XCTUnwrap(links[key == "private" ? "0000000A" : "000000000002"])
                guard let share = model.share else {
                    differences.note("\(key) at \(now): nothing to share")
                    continue
                }
                let wanted = want.text.map { "\($0) \(link)" } ?? link
                if share.text.drawnString != wanted {
                    differences.note("\(key) at \(now), \(viewer): the site shares '\(wanted)', the app '\(share.text.drawnString)'")
                }
                if share.title != model.header?.name || shownTexts(in: share) != [] {
                    differences.note("\(key) at \(now): \(share)")
                }
                messages += want.text == nil ? 0 : 1
                alone += want.text == nil ? 1 : 0
            default:
                continue
            }
        }
        differences.report("school-share, the message")
        XCTAssertGreaterThan(messages, 60)
        XCTAssertGreaterThan(alone, 20)
    }

    /// The facts are the site's own, its phone first here; the call is the site's phone link.
    func testThePhoneAndTheAddressAreTheSites() throws {
        let golden = try GoldenFile.family("school-share")
        var rows = 0
        var phones = 0
        for value in golden.cases {
            let found = try XCTUnwrap(kindOf(value))
            let entries = found.entries
            switch found.kind {
            case "facts":
                rows += 1
                let record = try XCTUnwrap(recordOf(entries[1].json, index: 1, directory: DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2), shown: nil, districtShown: nil))
                let mine = ShareLines.facts(record)
                var site = try XCTUnwrap(entries[2].entries)
                if let phone = site.firstIndex(where: { $0.entries?.first?.text == "Phone" }) {
                    site.insert(site.remove(at: phone), at: 0)
                }
                XCTAssertEqual(mine.count, site.count, "\(entries[1])")
                for (fact, wanted) in zip(mine, site) {
                    let parts = try XCTUnwrap(wanted.entries)
                    XCTAssertEqual(fact.title.drawnString, parts[0].text)
                    XCTAssertEqual(fact.lines.map { $0.drawnString }, parts[1].entries?.compactMap { $0.text })
                    switch fact.kind {
                    case .phone(let call):
                        XCTAssertEqual(call.address.absoluteString, parts[2].text)
                    case .address:
                        XCTAssertEqual(parts[2], .null)
                    }
                }
            case "phone":
                phones += 1
                let digits = try XCTUnwrap(entries[1].text)
                XCTAssertEqual((try? SiteFormat.phone(digits))?.drawnString, entries[2].text, "'\(digits)'")
                XCTAssertEqual(SchoolCall(phone: digits) == nil, entries[2].text == nil, "'\(digits)'")
            case "link":
                XCTAssertEqual(SchoolLink(school: try XCTUnwrap(entries[1].text))?.text, entries[2].text)
            default:
                continue
            }
        }
        XCTAssertGreaterThanOrEqual(rows, 8)
        XCTAssertGreaterThanOrEqual(phones, 12)
    }

    /// The tour's fixture of the facts' picture, its files just read: tour-closed with an address and a
    /// phone, word for word.
    func testTheTourFixturesWords() throws {
        let live = LiveReads(settled: true, online: true, closingsHeldMs: 0)
        let words: (String) throws -> [String] = { name in
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
            return shownTexts(in: mySchoolModel(input.reading(live))).map { $0.drawnString }
        }
        let closed = try words("tour-closed")
        XCTAssertEqual(try words("tour-facts"), closed.dropLast() + ["Phone", "(404)\u{00A0}555-0100", "Address", "12 Sample St", "Sampleton, GA 00000"] + closed.suffix(1))
    }

    /// An id that is none gives no link, and a number that is none no call and no row.
    func testWhatDoesNotPassGivesNoAddress() throws {
        for id in ["", "00000000000", "0000000000022", "000000000002 ", "00000000000２", "0000000a", "000000000002&at=1", "../", "000000000002\n"] {
            XCTAssertNil(SchoolLink(school: id), "'\(id)'")
        }
        for digits in ["", "911", "404555010", "4045550100;ext=1", "404555０100", "4045550100,1", "*674045550"] {
            XCTAssertNil(SchoolCall(phone: digits), "'\(digits)'")
        }
        let row = try XCTUnwrap(FixtureFile.json("tour/tour-closed.json").fields?["record"]?.fields?["row"]?.items)
        var broken = row
        broken[14] = .string("555-0100")
        let record = try XCTUnwrap(recordOf(.array(broken), index: 1, directory: DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2), shown: nil, districtShown: nil))
        XCTAssertEqual(ShareLines.facts(record), [])
    }

    /// The pages with no school on them have nothing to share; one whose phone has no clock of ours still
    /// names the school's; and where neither clock is known the link goes alone.
    func testWhenThereIsNothingToSay() throws {
        let closed = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let loading = mySchoolModel(closed.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)))
        XCTAssertNil(loading.share)
        XCTAssertEqual(loading.facts, [])
        let unreached = mySchoolModel(closed.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertNil(unreached.share)
        let shared: (String?, String?) -> String? = { school, viewer in
            let input = MySchoolInput(closings: closed.closings, predictions: nil, season: nil, school: closed.school, record: closed.record, schoolZone: school, viewerZone: viewer, now: closed.now)
            return mySchoolModel(input).share?.text.drawnString
        }
        let link = try XCTUnwrap(SchoolLink(school: "000000000002")).text
        let said = "Synthetic Middle School B: Closed today · Tuesday, Jan 12. As of "
        XCTAssertEqual(shared("America/New_York", nil), said + "6:50\u{00A0}AM\u{00A0}ET. " + link)
        XCTAssertEqual(shared(unreadZone, "America/Chicago"), said + "5:50\u{00A0}AM\u{00A0}CT. " + link)
        XCTAssertEqual(shared(unreadZone, nil), link)
        XCTAssertEqual(shared(unreadZone, "Europe/London"), link, "a clock with no name of ours")
    }
}
