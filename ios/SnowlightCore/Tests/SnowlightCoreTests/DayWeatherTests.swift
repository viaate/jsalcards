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
        let chill = try golden(json: "{\"kind\": \"wind_chill\", \"points\": 3, \"feels_like\": -4, \"at\": \"2027-01-12T03:00:00Z\"}")
        let cold = try XCTUnwrap(weather(try model("tour-closed-next", [reasons([chill])])))
        XCTAssertEqual(cold, Weather(kind: .cold, value: ShownText("\u{2212}4\u{00B0}"), title: ShownText("Wind chill at the bus stop"), spoken: ShownText("4 degrees below zero")))
        // Snow with no amount, or too little to say, leaves the place to the feel.
        XCTAssertEqual(weather(try model("tour-closed-next", [reasons([try snow(.number(0.1), .number(0.6)), chill])])), cold)
        XCTAssertNil(weather(try model("tour-closed-next", [reasons([])])))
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
