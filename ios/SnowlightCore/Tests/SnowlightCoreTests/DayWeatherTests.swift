import XCTest
@testable import SnowlightCore

/// The weather beside a posted status (Words/DayWeatherLines.swift): what the predictions file
/// forecast for the status's own day, and nothing where it says nothing of that day.
final class DayWeatherTests: XCTestCase {
    private typealias Weather = MySchoolModel.Weather

    /// A tour fixture with changes, each a path and its new value, as the golden files write them.
    private func model(_ name: String, _ changes: [([GoldenValue], GoldenValue)] = []) throws -> MySchoolModel {
        let list = GoldenValue.array(changes.map { .array([.array($0.0), $0.1]) })
        let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/\(name).json"), list), name)
        return mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), name))
    }

    private func weather(_ model: MySchoolModel) -> Weather? {
        guard case .posted(let posted) = model.lead else {
            return nil
        }
        return posted.weather
    }

    /// The path of the closed day's forecast in tour-closed-next.
    private let today: [GoldenValue] = [.string("predictions"), .string("districts"), .number(0), .string("days"), .number(0)]

    private func reasons(_ list: [GoldenValue]) -> ([GoldenValue], GoldenValue) {
        return (today + [.string("why"), .string("reasons")], .array(list))
    }

    private func snow(_ low: GoldenValue, _ high: GoldenValue) throws -> GoldenValue {
        return try golden(json: """
        {"kind": "snow_total", "points": 16, "low": \(text(low)), "high": \(text(high)), "overnight": false, "against": "here", "at": "2027-01-12T03:00:00Z"}
        """)
    }

    private func golden(json: String) throws -> GoldenValue {
        return try JSONDecoder().decode(GoldenValue.self, from: Data(json.utf8))
    }

    private func text(_ value: GoldenValue) -> String {
        return value.numeric.map { String($0) } ?? "null"
    }

    func testTheClosedDaysOwnSnow() throws {
        let shown = try XCTUnwrap(weather(try model("tour-closed-next")))
        XCTAssertEqual(shown.kind, .snow)
        XCTAssertEqual([shown.value, shown.title, shown.spoken].map { $0.drawnString }, ["5 to 8\u{00A0}in", "Snow forecast", "5 to 8 inches"].map { $0 })
    }

    /// The low end goes down and the high end up, so the amount in the file is always inside what is said.
    func testTheRangeStaysTrue() throws {
        let cases: [(Double, Double, String?)] = [
            (5, 8, "5 to 8\u{00A0}in"), (2.4, 3.1, "2 to 4\u{00A0}in"), (0.4, 1.2, "0 to 2\u{00A0}in"), (3, 3, "3\u{00A0}in"), (0.9, 1, "0 to 1\u{00A0}in"),
            (0.2, 0.9, nil), (0, 0, nil),
        ]
        for (low, high, said) in cases {
            let made = weather(try model("tour-closed-next", [reasons([try snow(.number(low), .number(high))])]))
            XCTAssertEqual(made?.value.drawnString, said, "\(low) to \(high)")
            XCTAssertEqual(made?.kind, said == nil ? nil : .snow, "\(low) to \(high)")
        }
    }

    /// Ice where no snow is to be said, then the feel at the bus stop, then nothing.
    func testIceThenColdThenNothing() throws {
        let ice = try XCTUnwrap(weather(try model("tour-closed-friday")))
        XCTAssertEqual(ice, Weather(kind: .ice, value: ShownText("0.3\u{00A0}in"), title: ShownText("Ice forecast"), spoken: ShownText("0.3 inches")))
        let wind = try chill()
        let cold = try XCTUnwrap(weather(try model("tour-closed-next", [reasons([wind])])))
        XCTAssertEqual(cold, Weather(kind: .cold, value: ShownText("\u{2212}4\u{00B0}"), title: ShownText("Wind chill at the bus stop"), spoken: ShownText("4 degrees below zero")))
        // Snow with no amount, or too little to say, leaves the place to the feel.
        XCTAssertEqual(weather(try model("tour-closed-next", [reasons([try snow(.number(0.1), .number(0.6)), wind])])), cold)
        XCTAssertNil(weather(try model("tour-closed-next", [reasons([])])))
    }

    /// The forecast's feel at 7 AM, `feels_7am`, of the day at `index` in tour-closed-next.
    private func feels(_ value: GoldenValue, day index: Double = 0) -> ([GoldenValue], GoldenValue) {
        return (Array(today.dropLast()) + [.number(index), .string("feels_7am")], value)
    }

    private func chill() throws -> GoldenValue {
        return try golden(json: "{\"kind\": \"wind_chill\", \"points\": 3, \"feels_like\": -4, \"at\": \"2027-01-12T03:00:00Z\"}")
    }

    /// How cold it feels at 7 AM, where no snow and no ice is to be said, with what VoiceOver reads. It comes
    /// before the wind chill the chance counted, and holds with no reason in the file at all.
    func testHowColdItFeelsAtSeven() throws {
        let said: [(Double, String, String)] = [
            (19, "19\u{00B0}", "19 degrees"), (32, "32\u{00B0}", "32 degrees"), (0, "0\u{00B0}", "0 degrees"),
            (-8, "\u{2212}8\u{00B0}", "8 degrees below zero"), (-80, "\u{2212}80\u{00B0}", "80 degrees below zero"),
        ]
        for (value, shown, spoken) in said {
            let wanted = Weather(kind: .cold, value: ShownText(shown), title: ShownText("Feels like at 7\u{00A0}AM"), spoken: ShownText(spoken))
            XCTAssertEqual(weather(try model("tour-closed-next", [reasons([]), feels(.number(value))])), wanted, shown)
            XCTAssertEqual(weather(try model("tour-closed-next", [reasons([try chill()]), feels(.number(value))])), wanted, shown)
            XCTAssertEqual(weather(try model("tour-closed-next", [reasons([try snow(.number(0.1), .number(0.6))]), feels(.number(value))])), wanted, shown)
        }
        // A day whose why the file does not give has it too.
        let bare = weather(try model("tour-closed-next", [(today + [.string("why")], .null), feels(.number(19))]))
        XCTAssertEqual(bare?.value.drawnString, "19\u{00B0}")
    }

    /// The day's snow and its ice are said first.
    func testSnowAndIceComeBeforeTheFeel() throws {
        for name in ["tour-closed-next", "tour-closed-friday"] {
            let without = try model(name)
            XCTAssertNotNil(weather(without), name)
            XCTAssertEqual(try model(name, [feels(.number(-8))]), without, name)
        }
    }

    /// Above 32 degrees it is as if the file did not give it: the wind chill has the place, or nothing.
    func testAWarmerFeelIsNotSaid() throws {
        for value in [33.0, 72, 130] {
            XCTAssertNil(weather(try model("tour-closed-next", [reasons([]), feels(.number(value))])), "\(value)")
            let cold = weather(try model("tour-closed-next", [reasons([try chill()]), feels(.number(value))]))
            XCTAssertEqual(cold?.title.drawnString, "Wind chill at the bus stop", "\(value)")
        }
    }

    /// A value that is no whole number from -80 to 130 is no value, and harms nothing: the page is the very
    /// one a file without it makes, its chance and its why with it.
    func testAWrongFeelSaysNothingAndHarmsNothing() throws {
        let wrong: [GoldenValue] = [
            .string("19"), .string(""), .number(19.5), .number(-81), .number(131), .number(1e300), .null, .bool(true), .array([.number(19)]),
        ]
        for value in wrong {
            for list in [[], [try chill()]] {
                let made = try model("tour-closed-next", [reasons(list), feels(value), feels(value, day: 1)])
                XCTAssertEqual(made, try model("tour-closed-next", [reasons(list)]), "\(value)")
                XCTAssertNotNil(made.chanceCard, "\(value)")
            }
        }
    }

    /// The next day's value is never said for the closed day, and stands in no card, no reason and no why:
    /// the whole page is the same with it and without. Nor does the closed day's own touch the next day's.
    func testTheFeelIsTheStatusDaysAlone() throws {
        let without = try model("tour-closed-next", [reasons([])])
        XCTAssertNil(weather(without))
        XCTAssertNotNil(without.chanceCard)
        XCTAssertEqual(try model("tour-closed-next", [reasons([]), feels(.number(-8), day: 1)]), without)
        let with = try model("tour-closed-next", [reasons([]), feels(.number(-8))])
        XCTAssertNotNil(weather(with))
        XCTAssertEqual(with.chanceCard, without.chanceCard)
        XCTAssertEqual(with.chance, without.chance)
        // A chance that leads has it nowhere either.
        let leads = try model("tour-chance")
        XCTAssertEqual(leads.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(try model("tour-chance", [feels(.number(-8)), feels(.number(-8), day: 1)]), leads)
    }

    /// What is not known of the day is not said: no file, one too old, a day with no forecast, and a
    /// status whose day is another than the one the file has the snow for.
    func testNothingWhereTheFileSaysNothing() throws {
        XCTAssertNil(weather(try model("tour-closed")))
        XCTAssertNil(weather(try model("tour-closed-next", [([.string("predictions"), .string("generated_at")], .string("2027-01-12T11:43:00Z"))])))
        XCTAssertNil(weather(try model("tour-closed-next", [(today, try golden(json: "{\"state\": \"no_threat\"}"))])))
        XCTAssertNil(weather(try model("tour-closed-next", [([.string("predictions"), .string("directory"), .string("schools")], .number(21))])))
    }

    /// Every posted status has it, a late start too, and nothing else on the page does.
    func testBesideEveryStatus() throws {
        let posted: [(Int, StatusKey)] = [(0, .closed), (1, .delayed), (2, .remote), (3, .earlyDismissal)]
        for (code, key) in posted {
            let list = (0..<17).map { GoldenValue.number($0 == 1 ? Double(code) : 0) }
            let shifted = code == 1 || code == 3
            let made = try model("tour-closed-next", [
                ([.string("closings"), .string("days"), .number(0), .string("statuses")], .array(list)),
                ([.string("closings"), .string("days"), .number(0), .string("shifts")], .array(shifted ? [.number(120)] : [])),
                ([.string("closings"), .string("days"), .number(0), .string("clocks")], .array(shifted ? [.null] : [])),
            ])
            guard case .posted(let lead) = made.lead else {
                XCTFail("\(key): no status leads")
                continue
            }
            XCTAssertEqual(lead.status, key)
            XCTAssertEqual(lead.weather?.value.drawnString, "5 to 8\u{00A0}in", "\(key)")
        }
    }
}
