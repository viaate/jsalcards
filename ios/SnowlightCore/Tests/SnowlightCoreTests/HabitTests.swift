import Foundation
import XCTest
@testable import SnowlightCore

/// "How cooked are you" against the site's own code (golden family habits): the row a file gives, when the block stands on a
/// page, its words, its drawing and the picture a student sends.
final class HabitTests: XCTestCase {
    private func cases(_ kind: String) throws -> [[GoldenValue]] {
        let found = try GoldenFile.family("habits").cases.compactMap { kindOf($0) }.filter { $0.kind == kind }.map { $0.entries }
        XCTAssertFalse(found.isEmpty, kind)
        return found
    }

    private func owner(_ value: GoldenValue) throws -> HabitOwner {
        return try XCTUnwrap(["public": HabitOwner.publicSchool, "district": .district, "private": .privateSchool][try XCTUnwrap(value.text)])
    }

    private func whole(_ value: GoldenValue) throws -> Int {
        return try XCTUnwrap(value.numeric.flatMap { Int(exactly: $0) })
    }

    private func habit(tier: Int = 3, part: Int = 0, days: Int, none: Int, home: Int, near: Int, winters: Int) -> Habit {
        return Habit(part: part, tier: tier, days: days, none: none, home: home, near: near, storms: 8, winters: winters)
    }

    /// Every row the site takes or refuses is taken or refused here.
    func testItReadsTheRowsTheSiteReads() throws {
        var taken = 0
        for one in try cases("row") {
            let place = HabitPlace(id: try XCTUnwrap(one[1].text), owner: try owner(one[2]), charter: try XCTUnwrap(one[3].flag))
            let found = habitRow(one[4].json, place).map { [$0.part, $0.tier, $0.days, $0.none, $0.home, $0.near, $0.storms, $0.winters] }
            XCTAssertEqual(found, try one[5].entries.map { try $0.map { try whole($0) } }, "\(one)")
            taken += found == nil ? 0 : 1
        }
        XCTAssertGreaterThan(taken, 10)
    }

    /// The 25 phrases, the two of a closed day, the sentences and the message are the site's, and no phrase is there twice.
    func testItSaysTheSitesWords() throws {
        let own = [
            "less": HabitWords.less, "more": HabitWords.more, "nearby": HabitWords.nearby, "button": HabitWords.button, "story": HabitWords.story,
            "chat": HabitWords.chat, "ask": HabitWords.ask, "public": HabitWords.whose(.publicSchool), "district": HabitWords.whose(.district),
            "private": HabitWords.whose(.privateSchool),
        ]
        XCTAssertEqual(Set(try cases("word").compactMap { $0[1].text }), Set(own.keys))
        for one in try cases("word") {
            XCTAssertEqual(own[try XCTUnwrap(one[1].text)], one[2].text)
        }
        for one in try cases("scale") {
            XCTAssertEqual(HabitWords.scale(try whole(one[1])), one[2].text)
        }
        XCTAssertEqual(HabitWords.counts, try cases("how")[0][2].text)
        var ladders: [String] = []
        for one in try cases("phrase") {
            let (tier, part, isClosed) = (try whole(one[1]), try whole(one[2]), try XCTUnwrap(one[3].flag))
            XCTAssertEqual(HabitWords.phrase(tier, part: part, closedToday: isClosed), one[4].text)
            if part < 5 {
                ladders.append(HabitWords.phrase(tier, part: part))
            }
        }
        XCTAssertEqual(Set(ladders).count, 25)
        for one in try cases("message") {
            XCTAssertEqual(HabitWords.message(try whole(one[1]), try owner(one[2]), try XCTUnwrap(one[3].text)), one[4].text)
        }
    }

    func testItCountsAsTheSiteCounts() throws {
        for one in try cases("proof") {
            let who = try owner(one[1])
            let row = habit(days: try whole(one[3]), none: try whole(one[2]), home: try whole(one[4]), near: try whole(one[5]), winters: try whole(one[6]))
            let said = HabitWords.proof(who, row)
            XCTAssertEqual(said.map { HabitWords.parts($0) }, try XCTUnwrap(one[7].entries).map { try XCTUnwrap($0.entries).compactMap { $0.text } })
            for sentence in said {
                XCTAssertEqual(HabitWords.parts(sentence).joined(), sentence)
                XCTAssertFalse(sentence.contains("closed"), sentence)
            }
            // Held to one line in the drawing, a count changes no letter, there or behind the why's row.
            for words in said + [try ChanceWords.historyCounts(row)] {
                let held = ShownText(words).counted
                XCTAssertEqual(held.loose.drawnString, words)
                XCTAssertNil(held.drawnString.range(of: "[0-9] of|of [0-9]|of the[ \u{00A0}]same|\u{00A0}the same|same [0-9]", options: .regularExpression), words)
            }
            let picture = HabitWords.picture(who, row)
            XCTAssertEqual(picture.title, one[8].text)
            XCTAssertEqual(picture.counts.map { [$0.count, $0.name] }, try XCTUnwrap(one[9].entries).map { try XCTUnwrap($0.entries).compactMap { $0.text } })
        }
        XCTAssertEqual(
            ShownText("No school on 12 of 14 storm days. Nearby: about 6 of the same 14.").counted.drawnString,
            "No school on 12\u{00A0}of\u{00A0}14 storm days. Nearby: about 6\u{00A0}of\u{00A0}the\u{00A0}same\u{00A0}14."
        )
        XCTAssertEqual(ShownText("School was on for all 14 storm days.").counted, ShownText("School was on for all 14 storm days."))
        XCTAssertEqual(ShownText("").counted, ShownText(""))
    }

    /// The block is on a page exactly where the site's panel has it, for the same school and the same day.
    func testItStandsWhereTheSiteHasIt() throws {
        var variants: [String: JSONValue] = [:]
        for one in try cases("variant") {
            variants[try XCTUnwrap(one[1].text)] = try XCTUnwrap(withChanges(try FixtureFile.json(try XCTUnwrap(one[2].text)), one[3]))
        }
        var said: Set<String> = []
        for one in try cases("fits") {
            let key = try XCTUnwrap(one[1].text)
            let file = try XCTUnwrap(variants[key])
            let input = try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), key)
            let districts = try one[3].entries.map { try $0.map { try whole($0) } }
            let now = try XCTUnwrap(inputInstant(one[2]))
            let zone = toldSchoolZone(input.predictions, record: input.record)
            let day = HabitDay(
                status: schoolStatus(school: input.school, directory: input.record.directory, closings: input.closings, now: now, zone: zone),
                outlook: schoolOutlook(
                    district: input.record.district?.index, school: input.record.district == nil ? input.record.index : nil, directory: input.record.directory,
                    shipped: true, predictions: input.predictions, now: now
                ),
                closings: input.closings, predictions: input.predictions, record: input.record, zone: zone, now: now
            )
            let known = districts == nil ? nil : DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
            let ask = day.ask(day.fits(directory: known) { element(districts ?? [], $0) ?? -1 })
            let expected = one[4].entries
            XCTAssertEqual(ask?.id, expected?[0].text, "\(key) \(districts ?? [])")
            XCTAssertEqual(ask?.owner, try expected.map { try owner($0[1]) }, key)
            XCTAssertEqual(ask?.charter, expected?[2].flag, key)
            XCTAssertEqual(ask.map { _ in day.isClosedToday }, expected?[3].flag, key)
            said.insert(ask.map { _ in String(day.isClosedToday) } ?? "none")
        }
        XCTAssertEqual(said.count, 3)
    }

    func testItIsDrawnAsTheSiteDrawsIt() throws {
        func color(_ value: GoldenValue) throws -> TokenColor {
            return try XCTUnwrap(TokenColor(hex: try XCTUnwrap(value.text)))
        }
        for one in try cases("look") {
            let look = HabitLook.of(try whole(one[1]))
            XCTAssertEqual([look.at, look.size, Double(look.falling)], one[2...4].compactMap { $0.numeric })
            XCTAssertEqual(look.night, try XCTUnwrap(one[5].entries).map { try color($0) })
            XCTAssertEqual(look.sky, try XCTUnwrap(one[6].entries).map { try color($0) })
            XCTAssertEqual([look.flake, look.glow], try one[7...8].map { try color($0) })
        }
        for one in try cases("ink") {
            let own = ["snow": HabitLook.snow, "big": [HabitLook.big], "small": [HabitLook.small], "own": [HabitLook.own], "rest": [HabitLook.rest]]
            XCTAssertEqual(own[try XCTUnwrap(one[1].text)], try one.dropFirst(2).map { try color($0) })
        }
        for one in try cases("scene") {
            let scene = HabitScenePlan(tier: try whole(one[1]))
            for (mine, site) in zip([scene.arm, scene.x, scene.crest, scene.height, scene.y], one[2...6]) {
                XCTAssertEqual(mine, try XCTUnwrap(site.numeric), accuracy: 0.011)
            }
            let snow = try XCTUnwrap(one[7].entries)
            XCTAssertEqual(scene.snow.count, snow.count)
            for (mine, site) in zip(scene.snow, snow) {
                for (number, wanted) in zip([mine.x, mine.y, mine.r, mine.opacity], try XCTUnwrap(site.entries)) {
                    XCTAssertEqual(number, try XCTUnwrap(wanted.numeric), accuracy: 0.011)
                }
            }
            XCTAssertEqual(scene.marks.filter { $0.isOwn }.map { $0.x }, [scene.x])
        }
    }

    /// The picture is the site's own, line for line and flake for flake, and keeps the rules for a story's bars and small words.
    func testItsPictureIsTheSites() throws {
        for one in try cases("picture") {
            let row = habit(tier: try whole(one[1]), part: try whole(one[2]), days: try whole(one[6]), none: try whole(one[5]), home: try whole(one[7]),
                            near: try whole(one[8]), winters: try whole(one[9]))
            let isStory = one[10].text == "story"
            let picture = HabitPictureLayout(
                name: try XCTUnwrap(one[4].text), owner: try owner(one[3]), habit: row, host: CardWords.host, kind: isStory ? HabitKind.story : .chat, face: ShareCardTests.face
            ).picture()
            let key = "\(one[1]) \(one[2]) \(one[10])"
            let runs = try XCTUnwrap(one[11].entries)
            XCTAssertEqual(picture.runs.count, runs.count, key)
            for (mine, site) in zip(picture.runs, runs) {
                let wanted = try XCTUnwrap(site.entries)
                XCTAssertEqual(mine.text, wanted[0].text, key)
                XCTAssertEqual([mine.size, mine.weight.rawValue], [try whole(wanted[1]), try whole(wanted[2])], key)
                XCTAssertEqual("#" + String(mine.color + 0x1000000, radix: 16).dropFirst(), wanted[3].text, key)
                XCTAssertEqual(try XCTUnwrap(mine.at.first), try XCTUnwrap(wanted[4].numeric), accuracy: 0.011, key)
                XCTAssertEqual(mine.y, try XCTUnwrap(wanted[5].numeric), accuracy: 0.011, key)
                XCTAssertEqual(mine.at.reduce(0, +), try XCTUnwrap(wanted[6].numeric), accuracy: 0.011, key)
                XCTAssertGreaterThanOrEqual(mine.size, 42, key)
                XCTAssertLessThanOrEqual(mine.y, isStory ? 1660 : 1290, key)
                XCTAssertGreaterThanOrEqual(mine.y - 0.71 * Double(mine.size), isStory ? 250 : 60, key)
            }
            let dots = try XCTUnwrap(one[12].entries).map { try XCTUnwrap($0.entries) }
            let own = picture.falling.map { ($0.x, $0.y, $0.r) } + picture.marks.map { ($0.x, $0.y, $0.r) }
            XCTAssertEqual(own.count, dots.count, key)
            for (mine, site) in zip(own, dots) {
                for (number, wanted) in zip([mine.0, mine.1, mine.2], site) {
                    XCTAssertEqual(number, try XCTUnwrap(wanted.numeric), accuracy: 0.011, key)
                }
            }
            for (flake, site) in zip(picture.falling, dots) {
                let said = try XCTUnwrap(site[3].text?.dropLast().split(separator: " ").last.flatMap { Double($0) })
                XCTAssertEqual(flake.opacity, said, accuracy: 0.0001, key)
            }
            for (number, wanted) in zip([picture.crest, picture.drop, picture.gap, picture.x, picture.y, picture.arm], try XCTUnwrap(one[13].entries)) {
                XCTAssertEqual(number, try XCTUnwrap(wanted.numeric), accuracy: 0.011, key)
            }
        }
    }

    /// The picture tour's made-up school stands on each of the scale's five places, on every fixture the pictures are of; and
    /// on none where nothing is said of it.
    func testTheTourHasASchoolAtEveryPlace() throws {
        let habits = try FixtureFile.data("tour/tour-habits.json")
        for name in ["tour-night", "tour-closed-next", "tour-before"] {
            let bytes = try FixtureFile.data("tour/\(name).json")
            XCTAssertNil(mySchoolModel(try XCTUnwrap(MySchoolInput.decode(bytes, viewerZone: nil), name)).habit, name)
            for tier in 1...5 {
                let input = try XCTUnwrap(MySchoolInput.decode(bytes, viewerZone: nil, habits: habits, place: tier), "\(name) \(tier)")
                let block = try XCTUnwrap(mySchoolModel(input).habit, "\(name) \(tier)")
                XCTAssertEqual(block.phrase.drawnString, HabitWords.phrase(tier, part: 1, closedToday: name == "tour-closed-next"), name)
                let page = schoolPage(input.shownSchool, row: nil, record: input.shownRecord, isMissing: false, isOut: false, in: ChosenSchools(), input.forPage)
                XCTAssertEqual(page.model?.habit, block, name)
            }
        }
        // The why's own row: the counts are said on the page or behind the row, never in both.
        let before = try FixtureFile.data("tour/tour-before.json")
        for (tier, line) in [(nil, "Next to districts nearby, storm by storm, that raises this chance. "), (5, "")] as [(Int?, String)] {
            let input = try tier.map { MySchoolInput.decode(before, viewerZone: nil, habits: habits, place: $0) } ?? MySchoolInput.decode(before, viewerZone: nil)
            let parts = try XCTUnwrap(mySchoolModel(try XCTUnwrap(input)).chance?.details?.why?.parts)
            let row = try XCTUnwrap(parts.first { $0.title.drawnString == "What Synthetic District One did before" })
            XCTAssertEqual(row.value.drawnString, "+5")
            XCTAssertEqual(row.line?.drawnString, line + HabitWords.counts)
        }
    }
}
