import Foundation
import XCTest
@testable import SnowlightCore

/// Which schools a typed text finds, and in what order (Screens/SchoolFinder.swift), over the made-up
/// index of search.json and over one of these tests' own (MadeUpIndex.swift) with a town of more
/// schools than are listed. Every school, town and ZIP code here is invented.
final class SchoolFinderTests: XCTestCase {
    private func finder(most: Int = SchoolFinder.mostRows) throws -> SchoolFinder {
        return SchoolFinder(try SearchTests.engine(), most: most)
    }

    private func found(_ text: String, by finder: SchoolFinder, near place: PhonePlace? = nil) -> PickList {
        var query = SearchQuery()
        query.typed = text
        return finder.schools(for: query, near: place)
    }

    private func place(_ latitude: Double, _ longitude: Double) throws -> PhonePlace {
        return try XCTUnwrap(PhonePlace(latitude: latitude, longitude: longitude))
    }

    /// The first rows' places.
    private func places(_ list: PickList, _ first: Int) -> [String?] {
        return list.rows.prefix(first).map { $0.place?.drawnString }
    }

    private func names(_ list: PickList) -> [String] {
        return list.rows.map { $0.whole.drawnString }
    }

    /// A row's name with its marked letters in brackets.
    private func marked(_ row: PickRow?) -> String? {
        return row.map { $0.name.map { $0.strong ? "[\($0.text.drawnString)]" : $0.text.drawnString }.joined() }
    }

    /// The count drawn beside "Results" for an answer.
    private func count(_ list: PickList) -> String? {
        var state = PickState()
        state.answer(list, to: state.ask())
        guard case .found(_, let count, _) = PickResults(state) else {
            return nil
        }
        return count?.drawnString
    }

    /// Two towns named Quenby: the small one in Ohio is the only city of the name that the search's
    /// list of cities has, and the one in New York has 70 schools. No school's name has the town's.
    private static let twoTowns: Data = {
        var index = MadeUpIndex()
        index.city("Quenby", state: "OH", at: (40.0, -82.0), people: 900_000)
        index.school("Oxfell Primary", in: "Quenby, OH", at: (40.01, -82.01), pupils: 100)
        index.school("Tarrowby Middle", in: "Quenby, OH", at: (40.02, -82.02), pupils: 200)
        for number in 1...70 {
            index.school("Yarrowfen \(number)", in: "Quenby, NY", at: (42.0 + Double(number) / 1000, -77.0), pupils: 300)
        }
        index.school("Dellmarsh High", in: "Wrackby, MN", at: (45.0, -94.0), pupils: 40)
        index.school("Dellmarsh High School of Art", in: "Wrackby, MN", at: (45.01, -94.01), pupils: 900)
        index.school("Pellwick Christian Schools", in: "Wrackby, MN", at: (45.03, -94.03), pupils: 30)
        index.school("Oxfell Christian", in: "Pellwick, OH", at: (40.0, -82.0), pupils: 900)
        index.school("Corvane High", in: "Wrackby, MN", at: (45.02, -94.02), pupils: 1500)
        index.school("Corvane High School", in: "Hollinmere, MN", at: (45.9, -95.0), pupils: 30)
        return index.bytes
    }()

    private func twoTowns() throws -> SchoolFinder {
        return try XCTUnwrap(SchoolFinder(index: SchoolFinderTests.twoTowns), "the app does not read the test's own index.")
    }

    // Near the phone, or the home school -----------------------------------------------

    /// Sixty large schools of one name, "Ellisfen Elementary School", all over the country, and the
    /// two smallest: one of the very name and one the directory writes without its "School".
    private static let oneName: Data = {
        var index = MadeUpIndex()
        for number in 1...60 {
            index.school("Ellisfen Elementary School", in: "Wrackby \(number), TX", at: (30.0 + Double(number) / 10, -97.0), pupils: 2000 + 40 * number)
        }
        index.school("Ellisfen Elementary School", in: "Hollinmere, MN", at: (45.9, -95.0), pupils: 30)
        index.school("Ellisfen Elementary", in: "Oxfell, ME", at: (45.0, -69.0), pupils: 20)
        for number in 1...9 {
            index.school("Tarrowby Middle School", in: "Wrackby \(number), TX", at: (30.0 + Double(number) / 10, -97.1), pupils: 900)
        }
        index.school("Tarrowby Middle School", in: "Oxfell, ME", at: (45.1, -69.1), pupils: 40)
        return index.bytes
    }()

    /// Many schools share a name, and the largest are listed: the small one near the person goes first,
    /// and without a place it is not even among the fifty the engine gives.
    func testASchoolNearGoesBeforeALargerOneOfItsName() throws {
        let finder = try XCTUnwrap(SchoolFinder(index: SchoolFinderTests.oneName), "the app does not read the test's own index.")
        for text in ["ellisfen", "ellisf", "ellisfen elementary", "Ellisfen Elementary School", "my school ellisfen elementary"] {
            let anywhere = found(text, by: finder)
            XCTAssertEqual(places(anywhere, 1), ["Wrackby 60, TX"], text)
            XCTAssertFalse(anywhere.rows.contains { $0.place?.drawnString == "Hollinmere, MN" }, text)
            // 30 km away, and then the others as they were.
            let near = found(text, by: finder, near: try place(45.63, -95.0))
            XCTAssertEqual(places(near, 3), ["Hollinmere, MN", "Wrackby 60, TX", "Wrackby 59, TX"], text)
            XCTAssertNil(count(near), "the engine found more than it gives")
        }
        // Also where only the app's own second question finds it, its name having no "School".
        XCTAssertEqual(places(found("ellisfen elementary school", by: finder, near: try place(45.0, -69.02)), 2), ["Oxfell, ME", "Wrackby 60, TX"])
        // And with a typo, for which the engine knows no near.
        for text in ["tarowby middle school", "tarrowby midle"] {
            XCTAssertEqual(places(found(text, by: finder), 1), ["Wrackby 1, TX"], text)
            XCTAssertEqual(places(found(text, by: finder, near: try place(45.0, -69.02)), 2), ["Oxfell, ME", "Wrackby 1, TX"], text)
        }
        // More than 40 km away is not near.
        XCTAssertEqual(places(found("ellisfen", by: finder, near: try place(45.5, -95.0)), 1), ["Wrackby 60, TX"])
        // Each school is one row still.
        let rows = found("tarrowby", by: finder, near: try place(45.0, -69.02)).rows
        XCTAssertEqual(rows.count, 10)
        XCTAssertEqual(Set(rows.map { $0.school }).count, 10)
    }

    /// A town's name means the one near the person, though another has more pupils.
    func testATownsNameMeansTheOneNear() throws {
        let finder = try twoTowns()
        XCTAssertEqual(Set(places(found("quenby", by: finder, near: try place(40.1, -82.1)), 2)), ["Quenby, OH"])
        XCTAssertEqual(Set(places(found("quenby", by: finder, near: try place(42.1, -77.1)), 50)), ["Quenby, NY"])
        // With another's state after it, it is that one from anywhere.
        XCTAssertEqual(Set(places(found("quenby ny", by: finder, near: try place(40.1, -82.1)), 30)), ["Quenby, NY"])
        XCTAssertEqual(Set(places(found("quenby ohio", by: finder, near: try place(42.1, -77.1)), 2)), ["Quenby, OH"])
        let towns = SchoolTowns(try SearchTests.engine().index)
        let kansas = try XCTUnwrap(towns.town(SearchText.words("tarnby kansas")))
        let near = NearView(latitude: kansas.latitude, longitude: kansas.longitude, kilometres: 1)
        XCTAssertEqual(towns.town(SearchText.words("tarnby"), near: near), kansas)
        XCTAssertEqual(towns.town(SearchText.words("tarnby"), near: NearView(latitude: 0, longitude: 0, kilometres: 40))?.state, "MO")
    }

    /// In the person's own town its schools and the nearest others come before the schools that have the
    /// town's name elsewhere; those are still listed.
    func testThePersonsOwnTownGoesBeforeItsNamesakes() throws {
        let anywhere = found("wrenwood", by: try finder())
        let own = found("wrenwood", by: try finder(), near: try place(40.5, -76.5))
        XCTAssertEqual(places(anywhere, 5), ["Wrenwood, PA", "Wrenwood, PA", "Wrenwood, PA", "Wrenwood, OH", "Wrenwood Falls, MN"])
        XCTAssertEqual(places(own, 4), ["Wrenwood, PA", "Wrenwood, PA", "Wrenwood, PA", "Penn Tarn, PA"])
        XCTAssertEqual(own.rows.prefix(3), anywhere.rows.prefix(3))
        XCTAssertTrue(own.rows.contains { $0.place?.drawnString == "Wrenwood, OH" })
        XCTAssertEqual(Set(own.rows.map { $0.school }), Set(anywhere.rows.map { $0.school }))
    }

    /// A place with nothing near it that matches changes no row, no mark and no count.
    func testAPlaceFarFromEveryMatchChangesNothing() throws {
        let sea = try place(10, -150)
        let texts = [
            "wrenwood", "wrenwood sd", "tarnby school district 12", "00001", "hollin", "s", "foxmere", "tarnby central high school",
            "brackenfell", "brackenfell junior high", "brackenfell zzzz", "quillmarsh hollin", "ps121", "the school", "zzzz", "", "tarnby kansas",
        ]
        for text in texts {
            XCTAssertEqual(found(text, by: try finder(), near: sea), found(text, by: try finder()), text)
        }
        for text in ["quenby", "yarrowfen", "corvane high school", "dellmarsh high school", "wrackby"] {
            XCTAssertEqual(found(text, by: try twoTowns(), near: sea), found(text, by: try twoTowns()), text)
        }
    }

    /// The home school's place is the list's own, found by its id.
    func testTheHomeSchoolsPlaceIsFoundInTheList() throws {
        let finder = try finder()
        for row in found("brackenfell", by: finder).rows + found("hollin", by: finder).rows {
            let spot = try XCTUnwrap(row.spot)
            XCTAssertEqual(finder.place(of: row.school), PhonePlace(latitude: spot.lat, longitude: spot.lon), row.whole.drawnString)
        }
        // A school the list does not have, before, among and after its own, and a district's number.
        for id in ["000000000001", "290000000499", "999999999999", "Z9999999"] {
            XCTAssertNil(finder.place(of: HomeSchool(id: id)), id)
        }
        let district = try XCTUnwrap(try SearchTests.engine().search("wrenwood sd", limit: 5).schools.first { $0.record.kind == .district })
        XCTAssertNil(finder.place(of: HomeSchool(id: district.record.id)))
        // Around the home school, the smaller of two of one name goes first.
        let two = found("wrenwood high", by: finder).rows
        XCTAssertEqual(two.prefix(2).map { $0.place?.drawnString }, ["Wrenwood, PA", "Wrenwood, OH"])
        let near = found("wrenwood high", by: finder, near: finder.place(of: two[1].school)).rows
        XCTAssertEqual(near.prefix(2), [two[1], two[0]])
    }

    // A place --------------------------------------------------------------------------

    /// A town's name: the schools there of that name, then the others of it, then the nearest. They
    /// used to be under the ten schools nearest the town.
    func testATownsNameGoesBeforeItsNeighbours() throws {
        let rows = found("wrenwood", by: try finder()).rows
        XCTAssertEqual(rows.prefix(6).map { "\($0.whole.drawnString), \($0.place?.drawnString ?? "")" }, [
            "Wrenwood High School, Wrenwood, PA", "Wrenwood Elementary School, Wrenwood, PA",
            "The Wrenwood Hill School - Foxmere Campus, Wrenwood, PA", "Wrenwood High School, Wrenwood, OH",
            "Wrenwood Falls Area Learning Center, Wrenwood Falls, MN", "Franklin Academy Wrenwood Pines, Penn Tarn, PA",
        ])
        XCTAssertTrue(rows.dropFirst(6).allSatisfy { !$0.whole.drawnString.contains("Wrenwood") })
        XCTAssertEqual(rows.dropFirst(6).first?.whole.drawnString, "Penn Tarn Junior/Senior High School", "then the nearest")
        // A ZIP code's rows are the schools around it, nearest first.
        XCTAssertEqual(names(found("00001", by: try finder())).prefix(3), ["St Ann School", "St. Anne Catholic School", "Tarnby Central High"])
    }

    /// Of two towns of one name the text means the one with the most pupils, by the schools' own
    /// addresses, though the list of cities has only the other; with its state, the one it says.
    func testATownIsWhereItsSchoolsAre() throws {
        let finder = try twoTowns()
        for text in ["quenby", "Quenby ", "quenby ny", "Quenby, New York"] {
            let rows = found(text, by: finder).rows
            XCTAssertGreaterThanOrEqual(rows.count, 50, text)
            XCTAssertEqual(Set(rows.map { $0.place?.drawnString }), ["Quenby, NY"], text)
        }
        for text in ["quenby oh", "Quenby, Ohio"] {
            XCTAssertEqual(Set(found(text, by: finder).rows.prefix(2).map { $0.place?.drawnString }), ["Quenby, OH"], text)
        }
        let towns = SchoolTowns(try SearchTests.engine().index)
        XCTAssertEqual(towns.town(SearchText.words("tarnby"))?.state, "MO")
        XCTAssertEqual(towns.town(SearchText.words("tarnby kansas"))?.state, "KS")
        let foxmere = try XCTUnwrap(towns.town(SearchText.words("foxmere new york")))
        XCTAssertEqual(foxmere.latitude, 42.929, accuracy: 0.001, "the middle of its schools, by their pupils")
        XCTAssertEqual(foxmere.pupils, 4565, accuracy: 30)
        for text in ["", "tarnby central", "tarnby pa", "missouri", "central"] {
            XCTAssertNil(towns.town(SearchText.words(text)), text)
        }
    }

    // The words people write -----------------------------------------------------------

    /// The directory's name has no "School", and most people write it.
    func testAWrittenSchoolIsForgiven() throws {
        let finder = try finder()
        for text in ["tarnby central high school", "the tarnby central high", "my school tarnby central high", "Tarnby Central HS", "schools tarnby central"] {
            let list = found(text, by: finder)
            XCTAssertEqual(names(list).first, "Tarnby Central High", text)
            XCTAssertEqual(marked(list.rows.first)?.hasPrefix("[Tarnby] [Central]"), true, text)
        }
        XCTAssertEqual(marked(found("tarnby central hs", by: finder).rows.first), "[Tarnby] [Central] [High]")
        XCTAssertEqual(names(found("brackenfell ms", by: finder)).first, "Brackenfell Middle")
        XCTAssertEqual(names(found("quillmarsh es", by: finder)).first, "Quillmarsh Elementary")
        // A number written onto its letters.
        XCTAssertEqual(marked(found("ps121", by: finder).rows.first), "[P.S]. [121]")
        XCTAssertEqual(marked(found("ps12", by: finder).rows.first), "[PS] [12] Tarn and Hollin")
        // Words that say no more than that a school is meant are asked as they are.
        XCTAssertEqual(names(found("the school", by: finder)), [
            "Citizens of the Tarn Charter - Elementary School", "The Wrenwood Hill School - Foxmere Campus",
        ])
    }

    /// What was typed is marked in the names shown, however a school was found, and nothing else is.
    func testTheMarkedLettersAreTheOnesTyped() throws {
        let finder = try finder()
        XCTAssertEqual(found("brackenfell high school", by: finder).rows.map { marked($0) }, [
            "[Brackenfell] Middle", "[Brackenfell] Elementary", "[Brackenfell] East Elementary", "[Brackenfell] Elementary",
        ])
        // "school" is what made the plain search miss it, and it stands in this name.
        XCTAssertEqual(marked(found("hollin junior school", by: finder).rows.first), "[Hollin] Middle [School]")
        XCTAssertEqual(marked(found("brackenfel midle school", by: finder).rows.first), "[Brackenfel]l [Middle]", "with a typo in each word")
    }

    /// A school whose whole name was typed, but for "school", goes before those with more words, and
    /// stays under one that has every word.
    func testTheNameThatWasTypedGoesFirst() throws {
        let finder = try twoTowns()
        XCTAssertEqual(names(found("dellmarsh high school", by: finder)), ["Dellmarsh High", "Dellmarsh High School of Art"])
        XCTAssertEqual(names(found("corvane high school", by: finder)), ["Corvane High School", "Corvane High"])
        // "Schools" in a name is no worse a match for the "school" typed: the name goes before a school
        // that only stands in a town of the name (web/src/search/tests/school-word.test.ts).
        XCTAssertEqual(names(found("pellwick christian school", by: finder)), ["Pellwick Christian Schools", "Oxfell Christian"])
    }

    /// Another word for the level: while there are few rows, the text is asked without it.
    func testAnotherLevelIsForgiven() throws {
        let list = found("brackenfell junior high", by: try finder())
        XCTAssertEqual(names(list), ["Brackenfell Middle", "Brackenfell Elementary", "Brackenfell East Elementary", "Brackenfell Elementary"])
        XCTAssertEqual(count(list), "4 schools")
        // Under what has the level: the one school that is a high school first.
        let high = names(found("wrenwood high", by: try finder()))
        XCTAssertEqual(high.prefix(2), ["Wrenwood High School", "Wrenwood High School"])
        XCTAssertTrue(high.contains("Wrenwood Elementary School"))
        // A level alone is asked as it is.
        XCTAssertEqual(names(found("montessori primary", by: try finder())), ["O'Hollin Montessori"])
    }

    /// One wrong word: every other reading of the text, the one that says the most first.
    func testOneWrongWordIsLeftOut() throws {
        let finder = try finder()
        XCTAssertEqual(names(found("brackenfell zzzz", by: finder)), [
            "Brackenfell Middle", "Brackenfell Elementary", "Brackenfell East Elementary", "Brackenfell Elementary",
        ])
        // "quillmarsh" alone finds two, "hollin" more.
        let two = names(found("quillmarsh hollin", by: finder))
        XCTAssertEqual(two.prefix(2), ["Quillmarsh Middle School", "Quillmarsh Elementary"])
        XCTAssertTrue(two.dropFirst(2).contains("Hollin Middle School"))
        // The level is never the word left standing, and nothing is found for nothing.
        for text in ["elementary zzzz", "zzzz", "zzzz yyyy", "high school zzzz", "the school zzzz", "!?", ""] {
            XCTAssertEqual(found(text, by: finder), PickList(rows: [], isWhole: true), text)
        }
        // Only the first words are read, however long the text.
        XCTAssertEqual(found(String(repeating: "zzzz ", count: 200) + "hollin", by: finder).rows, [])
    }

    // How many -------------------------------------------------------------------------

    /// Sixty rows at most, and no count where there are more, or where the nearest fill the list.
    func testTheCountIsSaidOfAWholeListAlone() throws {
        XCTAssertEqual(SchoolFinder.mostRows, 60)
        let finder = try finder()
        XCTAssertEqual(count(found("brackenfell", by: finder)), "4 schools")
        XCTAssertEqual(count(found("tarnby central high school", by: finder)), "1 school")
        for text in ["tarnby", "00001", "tarnby school district 12", "foxmere"] {
            let list = found(text, by: finder)
            XCTAssertFalse(list.rows.isEmpty, text)
            XCTAssertNil(count(list), "\(text): the nearest fill the list")
        }
        let here = try XCTUnwrap(PhonePlace(latitude: 42.89, longitude: -77.2))
        XCTAssertNil(count(finder.schools(near: here)), "the nearest the phone")
        // The town's 70: 60 rows are drawn, and the engine answers with 50 at most.
        let many = try twoTowns()
        XCTAssertEqual(many.schools(near: try XCTUnwrap(PhonePlace(latitude: 42, longitude: -77))).rows.count, 60)
        let cut = found("yarrowfen", by: many)
        XCTAssertEqual(cut.rows.count, 50)
        XCTAssertNil(count(cut), "the engine found more than it gives")
        // The last row that has room is still the last there is.
        XCTAssertEqual(count(found("brackenfell", by: try self.finder(most: 4))), "4 schools")
        let three = found("brackenfell", by: try self.finder(most: 3))
        XCTAssertEqual(three.rows.count, 3)
        XCTAssertNil(count(three))
    }
}
