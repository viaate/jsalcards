import Foundation
import XCTest
@testable import SnowlightCore

/// The share card (Words/ShareCard.swift, Words/ShareCardLayout.swift) against the site's own: what it says for the tour's
/// schools, and the arrangement of the site's made-up samples, by one made-up face (golden family share-card).
final class ShareCardTests: XCTestCase {
    /// The face of tools/gen-golden.mjs, number for number.
    static func face(_ text: String, _ weight: CardWeight) -> CardFaceBox {
        var advance = 0
        var before = 0
        for (at, unit) in text.utf16.enumerated() {
            let code = Int(unit)
            advance += 34 + (code * 7) % 41
            if at > 0 {
                advance -= (before + code) % 3
            }
            before = code
        }
        return CardFaceBox(advance: Double(advance), left: -3, right: Double(advance - 2))
    }

    /// A golden list's own entries; nil for anything else.
    private func list(_ value: GoldenValue) -> [GoldenValue]? {
        guard case .array(let entries) = value else {
            return nil
        }
        return entries
    }

    private func input(_ key: String, now: Int64, viewer: String?, changes: [String: JSONValue] = [:]) throws -> MySchoolInput {
        var fields = try XCTUnwrap(FixtureFile.json("tour/\(key).json").fields)
        var record = try XCTUnwrap(fields["record"]?.fields)
        record["shown"] = try XCTUnwrap(element(record["row"]?.items ?? [], 1))
        fields["record"] = .object(record)
        for (name, value) in changes {
            fields[name] = value
        }
        let read = try XCTUnwrap(MySchoolInput.decode(read: .object(fields), viewerZone: viewer.map { Data($0.utf8) }))
        return MySchoolInput(
            closings: read.closings, predictions: read.predictions, season: read.season, school: read.school, record: read.record,
            schoolZone: toldSchoolZone(read.predictions, record: read.record), viewerZone: viewer, now: now
        )
    }

    private func model(_ value: GoldenValue) throws -> ShareCardModel {
        let entries = try XCTUnwrap(list(value))
        return ShareCardModel(
            name: try XCTUnwrap(entries[0].text), campus: entries[1].text, place: entries[2].text,
            lines: try XCTUnwrap(list(entries[3])).map { line in
                let parts = try XCTUnwrap(list(line))
                return ShareCardModel.Line(
                    tone: try XCTUnwrap(ShareCardModel.Tone(rawValue: try XCTUnwrap(parts[0].text))), headline: try XCTUnwrap(parts[1].text),
                    day: parts[2].text, detail: parts[3].text, reason: parts[4].text, said: parts[5].text
                )
            },
            chance: try list(entries[4]).map { parts in
                ShareCardModel.Chance(number: try XCTUnwrap(parts[0].text), meaning: try XCTUnwrap(parts[1].text), day: try XCTUnwrap(parts[2].text))
            },
            season: entries[5].text, asOf: try XCTUnwrap(entries[6].text), host: try XCTUnwrap(entries[7].text)
        )
    }

    /// Same words, same day: every line of the site's card, for every tour school the site offers one for, and none else.
    func testItSaysWhatTheSitesCardSays() throws {
        let differences = Differences()
        var offered = 0
        var posted = 0
        for value in try GoldenFile.family("share-card").cases {
            guard let found = kindOf(value), found.kind == "said" else {
                continue
            }
            differences.compared()
            let key = try XCTUnwrap(found.entries[1].text)
            let viewer = try XCTUnwrap(found.entries[3].text)
            let read = try input(key, now: try XCTUnwrap(inputInstant(found.entries[2])), viewer: viewer)
            var card = mySchoolModel(read).share?.card
            if let stamp = card?.asOfTheSite {
                posted += 1
                XCTAssertTrue(card?.asOf.hasPrefix("Posted ") == true, key)
                card?.asOf = stamp
                card?.asOfTheSite = nil
            }
            let want = list(found.entries[4]) == nil ? nil : try model(found.entries[4])
            offered += want == nil ? 0 : 1
            if card != want {
                differences.note("\(key), \(viewer): the site's card is \(String(describing: want)), the app's \(String(describing: card))")
            }
        }
        differences.report("share-card, what it says")
        XCTAssertGreaterThan(offered, 20)
        XCTAssertGreaterThan(posted, 8)
    }

    /// Every sample in both shapes: each line's words, place, size and letters, the ticks, the crystal and the mark.
    func testItIsLaidOutAsTheSites() throws {
        let differences = Differences()
        var models: [ShareCardModel] = []
        for value in try GoldenFile.family("share-card").cases {
            guard let found = kindOf(value) else {
                continue
            }
            let entries = found.entries
            if found.kind == "model" {
                models.append(try model(entries[2]))
            }
            guard found.kind == "card" else {
                continue
            }
            differences.compared()
            let card = models[Int(try XCTUnwrap(entries[1].numeric))]
            let shape = try XCTUnwrap(["story": ShareShape.story, "post": .post][try XCTUnwrap(entries[2].text)])
            guard let made = ShareCardLayout(model: card, shape: shape, face: ShareCardTests.face).plan() else {
                differences.note("\(card.name), \(shape): no card")
                continue
            }
            let title = "\(card.name) · \(card.lines.first?.headline ?? "chance"), \(shape)"
            func same(_ mine: Double, _ value: GoldenValue, _ what: String) {
                if abs(mine - (value.numeric ?? -.infinity)) > 0.011 {
                    differences.note("\(title): \(what) is \(mine), on the site \(value)")
                }
            }
            same(made.K, entries[3], "K")
            same(Double(made.bigSize), entries[4], "the big size")
            same(Double(made.bigLines), entries[5], "the big lines")
            XCTAssertEqual(made.dropped.map { $0.rawValue }, list(entries[6])?.compactMap { $0.text }, title)
            let runs = try XCTUnwrap(list(entries[7]))
            guard runs.count == made.runs.count else {
                differences.note("\(title): \(made.runs.count) lines, on the site \(runs.count)")
                continue
            }
            for (mine, theirs) in zip(made.runs, runs) {
                let parts = try XCTUnwrap(list(theirs))
                if mine.role.rawValue != parts[0].text || mine.text != parts[1].text || String(format: "#%06x", mine.color) != parts[6].text {
                    differences.note("\(title): '\(mine.text)' (\(mine.role)), on the site \(theirs)")
                }
                same(mine.x, parts[2], "\(mine.text): x")
                same(mine.y, parts[3], "\(mine.text): y")
                same(Double(mine.size), parts[4], "\(mine.text): size")
                same(Double(mine.weight.rawValue), parts[5], "\(mine.text): weight")
                same(mine.width, parts[7], "\(mine.text): width")
                same(mine.at[0], parts[8], "\(mine.text): first letter")
                same(mine.at.reduce(0, +), parts[9], "\(mine.text): letters")
                XCTAssertGreaterThanOrEqual(mine.size, mine.role == .sign ? 1 : 40, title)
                XCTAssertLessThanOrEqual(mine.x + mine.width, 996.01, title)
            }
            if let ticks = made.ticks, let theirs = list(entries[8]) {
                same(ticks.y, theirs[0], "the ticks' top")
                same(ticks.bar, theirs[1], "a tick's width")
                same(ticks.height, theirs[2], "a tick's height")
                same(Double(ticks.lit), theirs[3], "the ticks lit")
            } else if made.ticks != nil || list(entries[8]) != nil {
                differences.note("\(title): ticks on one side alone")
            }
            for (mine, theirs) in zip([made.art.r, made.art.cy, made.art.ceiling], try XCTUnwrap(list(entries[9]))) {
                same(mine, theirs, "the crystal")
            }
            for (mine, theirs) in zip([made.mark.x, made.mark.y, made.mark.unit], try XCTUnwrap(list(entries[10]))) {
                same(mine, theirs, "the mark")
            }
            XCTAssertEqual(made.width, 1080)
            XCTAssertEqual(made.height, shape == .story ? 1920 : 1350)
            // No letter is a space, and every other one is drawn.
            XCTAssertEqual(made.letters.count, made.runs.map { $0.text.filter { $0 != " " && $0 != "\u{00A0}" }.count }.reduce(0, +))
        }
        differences.report("share-card, the arrangement")
        XCTAssertGreaterThan(models.count, 20)
    }

    /// The colors and the mark's shapes are the site's.
    func testTheColorsAndTheMark() throws {
        func hex(_ number: Int) -> String {
            String(format: "#%06x", number)
        }
        let mark = CardMarkShapes.figures(CardMark(x: 0, y: 0, unit: 1), CardColor(0))
        var tones = 0
        var shapes = 0
        for value in try GoldenFile.family("share-card").cases {
            guard let found = kindOf(value) else {
                continue
            }
            let texts = found.entries.map { $0.text }
            switch found.kind {
            case "tone":
                let colors = ShareCardLayout.colors(try XCTUnwrap(ShareCardModel.Tone(rawValue: try XCTUnwrap(texts[1]))))
                XCTAssertEqual([colors.field, colors.type, colors.big, colors.small, colors.flake, colors.hill].map(hex), texts.dropFirst(2).map { $0 ?? "" })
                tones += 1
            case "ticks":
                XCTAssertEqual([hex(ShareCardLayout.litTick), hex(ShareCardLayout.unlitTick)], [texts[1], texts[2]])
            case "shape":
                let steps = mark[shapes].steps
                let theirs = try XCTUnwrap(list(found.entries[2]))
                XCTAssertEqual(steps.count, theirs.count)
                for (step, their) in zip(steps, theirs) {
                    let want = try XCTUnwrap(list(their)).dropFirst().compactMap { $0.numeric }
                    let mine: [Double]
                    switch step {
                    case .move(let x, let y), .line(let x, let y):
                        mine = [x, y]
                    case .curve(let a, let b, let c, let d):
                        mine = [a, b, c, d]
                    }
                    XCTAssertEqual(mine.count, want.count)
                    for (one, other) in zip(mine, want) {
                        XCTAssertEqual(one, other, accuracy: 0.00001)
                    }
                }
                shapes += 1
            default:
                continue
            }
        }
        XCTAssertEqual(tones, 6)
        XCTAssertEqual(shapes, mark.count)
    }

    /// Where the list gave a time, the card says it on the school's clock, and names that where the phone's reads otherwise.
    func testPostedWhereTheListGaveATime() throws {
        let now = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        let at = try XCTUnwrap(parseInstant("2027-01-12T10:42:00Z"))
        XCTAssertEqual(try CardWords.posted(at, school: "America/New_York", viewer: "America/New_York", now: now), "Posted 5:42\u{00A0}AM")
        XCTAssertEqual(try CardWords.posted(at, school: "America/New_York", viewer: "America/Chicago", now: now), "Posted 5:42\u{00A0}AM\u{00A0}ET")
        let evening = try XCTUnwrap(parseInstant("2027-01-12T02:10:00Z"))
        XCTAssertEqual(try CardWords.posted(evening, school: "America/New_York", viewer: "America/New_York", now: now), "Posted Mon, Jan 11, 9:10\u{00A0}PM")
    }

    /// With no file, or a school whose page says nothing of its day, there is a link and no picture.
    func testNothingToSayIsNoCard() throws {
        let now = try XCTUnwrap(parseInstant(try XCTUnwrap(FixtureFile.json("tour/tour-nothing.json").fields?["now"]?.text)))
        let share = try XCTUnwrap(mySchoolModel(try input("tour-nothing", now: now, viewer: "America/New_York")).share)
        XCTAssertFalse(share.hasCard)
        XCTAssertNil(share.plan(.post) { ShareCardTests.face($0.drawnString, $1) })
        XCTAssertNotEqual(share.text.drawnString, "")
    }

    /// Words that stand on no card make none: never a line over another.
    func testWordsThatDoNotFit() {
        let endless = Array(repeating: "Storm", count: 60).joined(separator: " ")
        let line = ShareCardModel.Line(tone: .closed, headline: endless, day: nil, detail: nil, reason: nil, said: nil)
        let card = ShareCardModel(name: "Synthetic School", campus: nil, place: nil, lines: [line], chance: nil, season: nil, asOf: "As of 6:55 AM", host: CardWords.host)
        XCTAssertNil(ShareCardLayout(model: card, shape: .post, face: ShareCardTests.face).plan())
    }
}
