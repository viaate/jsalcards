import Foundation
import XCTest
@testable import SnowlightCore

/// The two files of the weather outside (Files/WeatherFiles.swift) and what is said from them on My School, on a school's
/// page and in a saved school's row (Words/OutsideLines.swift). The files were made by the pipeline's own code, of
/// made-up schools (Fixtures/README.md).
final class WeatherFilesTests: XCTestCase {
    private typealias Object = [String: Any]

    private func object(_ path: String) throws -> Object {
        return try XCTUnwrap(JSONSerialization.jsonObject(with: try FixtureFile.data(path)) as? Object)
    }

    private func bytes(_ object: Object) -> Data {
        return (try? JSONSerialization.data(withJSONObject: object)) ?? Data()
    }

    private func now(_ change: (inout Object) -> Void = { _ in }) throws -> WeatherNow? {
        var file = try object("weather/now.json")
        change(&file)
        return WeatherNow.decode(bytes(file))
    }

    private func bus(_ change: (inout Object) -> Void = { _ in }) throws -> BusHour? {
        var file = try object("weather/bus-hour.json")
        change(&file)
        return BusHour.decode(bytes(file))
    }

    private func at(_ text: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(text))
    }

    /// A tour fixture as it is, or with another moment, town or weather.
    private func input(_ name: String, now: String? = nil, city: String?? = nil, _ change: (inout Object) -> Void = { _ in }) throws -> MySchoolInput {
        var file = try object("tour/\(name).json")
        if let moment = now {
            file["now"] = moment
        }
        if let town = city, var record = file["record"] as? Object, var row = record["row"] as? [Any] {
            row[7] = town ?? NSNull()
            record["row"] = row
            file["record"] = record
        }
        change(&file)
        return try XCTUnwrap(MySchoolInput.decode(bytes(file), viewerZone: nil), name)
    }

    private func texts(_ weather: MySchoolModel.Weather?) -> [String]? {
        return weather.map { [$0.value, $0.title, $0.spoken].map { $0.drawnString } }
    }

    // The files -------------------------------------------------------------------------------------

    func testTheTemperaturesOfEverySchool() throws {
        let file = try XCTUnwrap(try now())
        XCTAssertEqual((0..<20).map { file.degrees.of($0) }, [31, 28, -12, nil, 0, nil, nil, 28, 28, 14] + (20..<30).map { $0 })
        XCTAssertNil(file.degrees.of(20))
        XCTAssertNil(file.degrees.of(-1))
        XCTAssertEqual((0..<20).filter { file.isSnowing(at: $0) }, [1, 2, 3, 8, 19])
        XCTAssertFalse(file.isSnowing(at: 24))
        XCTAssertFalse(file.isSnowing(at: -1))
        let bare = try XCTUnwrap(WeatherNow.decode(try FixtureFile.data("weather/now-no-radar.json")))
        XCTAssertNil(bare.snowAt)
        XCTAssertFalse((0..<20).contains { bare.isSnowing(at: $0) })
        XCTAssertEqual(file.withoutSnow.degrees, file.degrees)
        XCTAssertFalse((0..<20).contains { file.withoutSnow.isSnowing(at: $0) })
        let hour = try XCTUnwrap(try bus())
        XCTAssertEqual(hour.days.map { $0.day }, ["2027-01-12", "2027-01-13"])
        XCTAssertEqual(hour.days.map { $0.degrees.of(1) }, [nil, 19])
        XCTAssertEqual(hour.days.map { $0.degrees.of(18) }, [12, 29])
    }

    /// Anything the pipeline would not write is no file: the pages are then as without it.
    func testAFileThatIsNotWholeIsNone() throws {
        let short = Data(repeating: 128, count: 19).base64EncodedString()
        for (key, wrong) in [
            ("schema_version", 2), ("generated_at", "soon"), ("directory", NSNull()), ("at", NSNull()), ("temp", short), ("temp", "no base64!"), ("temp", ""),
            ("temp", NSNull()), ("snow_at", "soon"), ("snow_at", NSNull()), ("snow", ""), ("snow", "AAAA/w=="), ("snow", 7),
        ] as [(String, Any)] {
            XCTAssertNil(try now { $0[key] = wrong }, "\(key) \(wrong)")
        }
        for key in ["schema_version", "generated_at", "directory", "at", "temp", "snow_at", "snow"] {
            XCTAssertNil(try now { $0[key] = nil }, key)
        }
        let day = try XCTUnwrap((try object("weather/bus-hour.json")["days"] as? [Any])?.last as? Object)
        var other = day
        other["temp"] = short
        for days in [[], [day, day], [day, day, day], [other], [["day": "tomorrow", "temp": day["temp"] ?? ""]], [["day": "2027-01-13"]], ["none"]] as [[Any]] {
            XCTAssertNil(try bus { $0["days"] = days }, "\(days)")
        }
        for key in ["schema_version", "generated_at", "directory", "run_at", "days"] {
            XCTAssertNil(try bus { $0[key] = nil }, key)
        }
        for data in [Data(), Data("[]".utf8), Data("<html>".utf8)] {
            XCTAssertNil(WeatherNow.decode(data))
            XCTAssertNil(BusHour.decode(data))
        }
    }

    /// 100 minutes for the temperature and 60 for the snow, each from its own time, to the millisecond.
    func testHowLongEachIsSaid() throws {
        let record = try input("tour-now-closed").record
        let weather = OutsideWeather(now: try now())
        let read = try at("2027-01-12T12:45:00Z")
        let seen = try at("2027-01-12T13:06:00Z")
        let first = try XCTUnwrap(weather.outside(record, at: seen))
        XCTAssertEqual(first, OutsideWeather.Seen(degrees: 28, isSnowing: true, until: seen + 60 * minuteMs))
        XCTAssertEqual(weather.outside(record, at: first.until - 1)?.isSnowing, true)
        XCTAssertEqual(weather.outside(record, at: first.until), OutsideWeather.Seen(degrees: 28, isSnowing: false, until: read + 100 * minuteMs))
        XCTAssertNotNil(weather.outside(record, at: read + 100 * minuteMs - 1))
        XCTAssertNil(weather.outside(record, at: read + 100 * minuteMs))
        XCTAssertEqual(weather.outside(record, at: read + 90 * minuteMs)?.isSnowing, false, "the file is not too old, its snow is")
        XCTAssertNil(OutsideWeather().outside(record, at: seen))
    }

    /// The bus hour ends at 7 AM of its own day on the school's clock, or six hours after its forecast.
    func testHowLongTheBusHourIsSaid() throws {
        let record = try input("tour-now-closed").record
        let run = try at("2027-01-13T04:00:00Z")
        let weather = OutsideWeather(now: nil, busHour: try bus { $0["run_at"] = "2027-01-13T04:00:00Z" })
        for (clock, end) in [("America/New_York", run + 6 * hourMs), ("Europe/London", try at("2027-01-13T07:00:00Z"))] {
            let said = try XCTUnwrap(weather.atSeven("2027-01-13", record, clock: clock, at: run), clock)
            XCTAssertEqual(said.degrees, 19)
            XCTAssertEqual(said.until, end, clock)
            XCTAssertNotNil(weather.atSeven("2027-01-13", record, clock: clock, at: end - 1))
            XCTAssertNil(weather.atSeven("2027-01-13", record, clock: clock, at: end), clock)
        }
        XCTAssertNil(weather.atSeven("2027-01-14", record, clock: "America/New_York", at: run), "a day it does not have")
        XCTAssertNil(weather.atSeven("2027-01-12", record, clock: "America/New_York", at: run), "a morning that is over")
    }

    /// A file of another directory says nothing: the school's place in it is another school's.
    func testAFileOfAnotherDirectorySaysNothing() throws {
        let page = try input("tour-now-closed")
        for change in [{ (stamp: inout Object) in stamp["generated_on"] = "2026-09-25" }, { stamp in stamp["districts"] = 3 }] as [(inout Object) -> Void] {
            var stamp = try XCTUnwrap(try object("weather/now.json")["directory"] as? Object)
            change(&stamp)
            let other = OutsideWeather(now: try now { $0["directory"] = stamp }, busHour: try bus { $0["directory"] = stamp })
            XCTAssertNotNil(other.now)
            XCTAssertNotNil(other.busHour)
            XCTAssertNil(other.outside(page.record, at: page.now))
            XCTAssertNil(other.atSeven("2027-01-13", page.record, clock: "America/New_York", at: page.now))
        }
    }

    // A status of today -------------------------------------------------------------------------------

    private func posted(_ input: MySchoolInput) -> MySchoolModel.Posted? {
        return mySchoolModel(input).posted
    }

    func testAClosedDayWithSnowFalling() throws {
        let shown = try XCTUnwrap(posted(try input("tour-now-closed")))
        XCTAssertEqual(texts(shown.weather), ["28\u{B0}", "Snow in Sampleton", "28 degrees"])
        XCTAssertEqual(shown.weather?.kind, .snow)
        XCTAssertEqual(shown.weather?.short?.drawnString, "Snow outside")
        XCTAssertEqual(shown.weather?.said.drawnString, "28 degrees, Snow in Sampleton")
        XCTAssertEqual(shown.forecast?.drawnString, "5 to 8\u{A0}in of snow forecast today.")
        XCTAssertEqual(shown.forecast?.aloud.drawnString, "5 to 8 inches of snow forecast today.")
    }

    func testADayWithNoSnowSeenSaysNothingOfIt() throws {
        let shown = try XCTUnwrap(posted(try input("tour-now-delayed")))
        XCTAssertEqual(texts(shown.weather), ["24\u{B0}", "In Sampleton now", "24 degrees"])
        XCTAssertEqual(shown.weather?.kind, .mild)
        XCTAssertEqual(shown.weather?.short?.drawnString, "Outside now")
        // Where the radar was not read it is the same.
        let bare = try posted(input("tour-now-closed") { file in
            var weather = file["weather_now"] as? Object ?? [:]
            weather["snow_at"] = NSNull()
            weather["snow"] = ""
            file["weather_now"] = weather
        })
        XCTAssertEqual(texts(bare?.weather), ["28\u{B0}", "In Sampleton now", "28 degrees"])
    }

    /// With no town in the directory the short words stand alone.
    func testASchoolWithNoTown() throws {
        for (name, words) in [("tour-now-closed", "Snow outside"), ("tour-now-delayed", "Outside now")] {
            let shown = try XCTUnwrap(posted(try input(name, city: .some(nil))))
            XCTAssertEqual(shown.weather?.title.drawnString, words)
            XCTAssertNil(shown.weather?.short)
        }
        // A long one is whole, for VoiceOver and for a wide place; the view has the short words beside it.
        let long = try XCTUnwrap(posted(try input("tour-now-closed", city: "SAINT SAMPLETON UPON THE LONG SAMPLE RIVER")))
        XCTAssertEqual(long.weather?.title.drawnString, "Snow in Saint Sampleton Upon the Long Sample River")
        XCTAssertEqual(long.weather?.short?.drawnString, "Snow outside")
    }

    /// Every way for the file to say nothing leaves the page as it is without it: no word and no empty place.
    func testWithoutAUsableFileThePageIsAsItWas() throws {
        let without = try input("tour-now-closed") { $0["weather_now"] = nil }
        let plain = mySchoolModel(without)
        XCTAssertEqual(texts(plain.posted?.weather), ["5 to 8\u{A0}in", "Snow forecast", "5 to 8 inches"])
        XCTAssertNil(plain.posted?.forecast)
        for (key, value) in [("at", "2027-01-12T11:34:00Z"), ("temp", Data(repeating: 255, count: 20).base64EncodedString())] {
            let page = try input("tour-now-closed") { file in
                var weather = file["weather_now"] as? Object ?? [:]
                weather[key] = value
                file["weather_now"] = weather
            }
            XCTAssertNotNil(page.weather.now)
            XCTAssertEqual(mySchoolModel(page), plain, key)
        }
    }

    /// Tomorrow's status has its own day's forecast as before, never what is outside now.
    func testAStatusForTomorrowIsNeverToldNow() throws {
        let evening = try input("tour-tomorrow") { file in
            var weather = try? self.object("weather/now.json")
            let closings = file["closings"] as? Object
            weather?["directory"] = closings?["directory"]
            let schools = (closings?["directory"] as? Object)?["schools"] as? Int ?? 0
            weather?["temp"] = Data(repeating: 128, count: schools).base64EncodedString()
            weather?["snow"] = Data(repeating: 1, count: (schools + 7) / 8).base64EncodedString()
            weather?["at"] = "2027-01-12T21:00:00Z"
            weather?["snow_at"] = "2027-01-12T21:10:00Z"
            file["weather_now"] = weather
        }
        XCTAssertNotNil(evening.weather.outside(evening.record, at: evening.now))
        let model = mySchoolModel(evening)
        let shown = try XCTUnwrap(model.posted)
        XCTAssertNil(shown.weather)
        XCTAssertNil(shown.forecast)
        XCTAssertFalse(shownTexts(in: model).contains { $0.drawnString.contains("now") || $0.drawnString.contains("28") })
    }

    /// The page is made again when what it says of the weather ends.
    func testThePageTurnsWhenTheWeatherEnds() throws {
        let page = try input("tour-now-closed", now: "2027-01-12T14:05:00Z")
        let model = mySchoolModel(page)
        XCTAssertEqual(model.nextChange, try at("2027-01-12T14:06:00Z"))
        let later = mySchoolModel(try input("tour-now-closed", now: "2027-01-12T14:06:00Z"))
        XCTAssertEqual(later.posted?.weather?.kind, .mild)
        XCTAssertLessThanOrEqual(try XCTUnwrap(later.nextChange), try at("2027-01-12T14:25:00Z"))
        XCTAssertEqual(mySchoolModel(try input("tour-now-closed", now: "2027-01-12T14:24:59Z")).nextChange, try at("2027-01-12T14:25:00Z"))
        XCTAssertEqual(mySchoolModel(try input("tour-now-closed", now: "2027-01-12T14:25:00Z")).posted?.weather?.title.drawnString, "Snow forecast")
    }

    func testADayWithNothingPosted() throws {
        guard case .nothing(let shown) = mySchoolModel(try input("tour-now-nothing")).lead else {
            return XCTFail("no such lead")
        }
        XCTAssertEqual(texts(shown.weather), ["41\u{B0}", "In Sampleton now", "41 degrees"])
    }

    // The chance ----------------------------------------------------------------------------------------

    /// The bus hour's temperature beside the chance and on the Why page, with what the bus hour is said once.
    func testTheBusHourOfAChance() throws {
        let model = mySchoolModel(try input("tour-now-chance"))
        XCTAssertEqual(model.lead, .chance)
        let details = try XCTUnwrap(model.chance?.details)
        XCTAssertNil(details.cold)
        let bus = try XCTUnwrap(details.busHour)
        XCTAssertEqual([bus.value, bus.title, bus.spoken].map { $0.drawnString }, ["19\u{B0}", "Bus hour, 7\u{A0}AM", "19 degrees"])
        XCTAssertTrue(bus.snows)
        XCTAssertEqual(details.rows.first?.title.drawnString, "Heavy snow overnight")
        let why = try XCTUnwrap(details.why)
        let row = try XCTUnwrap(why.moments.first { $0.title.drawnString == "Bus hour" })
        XCTAssertEqual([row.line, row.value].map { $0?.drawnString }, ["19\u{B0} at the bus stop", "7\u{A0}AM"])
        XCTAssertEqual(row.more?.drawnString, "We use 7\u{A0}AM for every school. Your bus can come earlier or later.")
        XCTAssertEqual(why.moments.filter { $0.title.drawnString == "Bus hour" }.count, 1)
        // It comes after the snow.
        XCTAssertEqual(why.moments.map { $0.title.drawnString }, ["Now, 8:14\u{A0}PM", "Snow forecast to start", "Heaviest snow", "Bus hour"])
        XCTAssertEqual(model.nextChange.map { $0 <= (parseInstant("2027-01-12T07:00:00Z") ?? 0) }, true)
    }

    /// Where the cold is part of the chance it stays, alone: never two temperatures.
    func testTheWindChillStaysAlone() throws {
        let hour = try object("tour/tour-now-chance.json")["bus_hour"]
        let model = mySchoolModel(try input("tour-night") { $0["bus_hour"] = hour })
        let details = try XCTUnwrap(model.chance?.details)
        XCTAssertNotNil(details.cold)
        XCTAssertNil(details.busHour)
        XCTAssertEqual(details.why?.moments.contains { $0.more != nil }, false)
        XCTAssertFalse(shownTexts(in: details).contains { $0.drawnString.contains("19\u{B0}") || $0.drawnString.contains("Bus hour") })
        XCTAssertEqual(model, mySchoolModel(try input("tour-night")))
    }

    /// Where a row of the sum says how cold it will feel, though that adds less than 1%, the Why page has no bus hour; the card
    /// keeps it.
    func testTheWhyPageSaysOneTemperature() throws {
        let page = try input("tour-now-chance") { file in
            guard var predictions = file["predictions"] as? Object, var districts = predictions["districts"] as? [Object], var days = districts[0]["days"] as? [Object],
                  var why = days[1]["why"] as? Object else {
                return XCTFail("no why")
            }
            why["feels"] = 4
            days[1]["why"] = why
            districts[0]["days"] = days
            predictions["districts"] = districts
            file["predictions"] = predictions
        }
        let details = try XCTUnwrap(mySchoolModel(page).chance?.details)
        XCTAssertEqual(details.busHour?.value.drawnString, "19\u{B0}")
        let why = try XCTUnwrap(details.why)
        XCTAssertTrue(why.parts.contains { $0.line?.drawnString.contains("it will feel like 4 degrees or colder") == true })
        XCTAssertFalse(why.moments.contains { $0.more != nil })
        XCTAssertEqual(why.moments.map { $0.title.drawnString }, ["Now, 8:14\u{A0}PM", "Snow forecast to start", "Heaviest snow"])
    }

    /// "Heavy snow overnight" from 4 inches at the district's low end, "Snow" under it, with the widget's amount as before.
    func testHeavySnowFromFourInches() throws {
        for (low, title) in [(4.0, "Heavy snow overnight"), (3.0, "Snow")] {
            let page = try input("tour-now-chance") { file in
                guard var predictions = file["predictions"] as? Object, var districts = predictions["districts"] as? [Object], var days = districts[0]["days"] as? [Object] else {
                    return XCTFail("no days")
                }
                for (at, day) in days.enumerated() {
                    if var night = day["night"] as? Object {
                        night["low"] = low
                        days[at]["night"] = night
                    }
                }
                districts[0]["days"] = days
                predictions["districts"] = districts
                file["predictions"] = predictions
            }
            let details = try XCTUnwrap(mySchoolModel(page).chance?.details)
            XCTAssertEqual(details.rows.first?.title.drawnString, title)
            XCTAssertNotNil(NightLines.snow(details))
        }
    }

    // The saved schools -----------------------------------------------------------------------------------

    /// Each row has the sign and the degrees of its own school, and none where the day is not told or the school has none.
    func testTheRowsOfTheSavedSchools() throws {
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let weather = try XCTUnwrap(OutsideWeather.decode(try FixtureFile.data("tour/tour-map-weather.json")))
        let records = SchoolRecord.made(in: try FixtureFile.data("tour/tour-map-shard.json"), at: [0, 49, 10])
        XCTAssertEqual(records.count, 3)
        var schools = ChosenSchools()
        for one in records {
            schools.add(HomeSchool(id: one.record.id))
        }
        let known = Dictionary(uniqueKeysWithValues: records.map { (HomeSchool(id: $0.record.id), $0.record) })
        var files = storm.forCard
        let before = try XCTUnwrap(savedDays(schools, records: known, isOut: { _ in false }, files))
        XCTAssertTrue(before.rows.allSatisfy { $0.weather == nil })
        files.weather = weather
        let days = try XCTUnwrap(savedDays(schools, records: known, isOut: { _ in false }, files))
        XCTAssertEqual(days.rows.map { $0.weather?.value.drawnString }, ["21\u{B0}", "24\u{B0}", nil])
        XCTAssertEqual(days.rows.map { $0.weather?.kind }, [.snow, .mild, nil])
        XCTAssertEqual(days.rows.map { $0.day }, before.rows.map { $0.day })
        XCTAssertLessThanOrEqual(try XCTUnwrap(days.nextChange), try at("2027-01-12T12:55:00Z"), "the row turns when its snow is too old")
        let empty = try XCTUnwrap(savedDays(schools, records: [:], isOut: { _ in false }, files))
        XCTAssertTrue(empty.rows.allSatisfy { $0.weather == nil })
    }

    /// The page of a school that is not the home school says what My School would.
    func testAnotherSchoolsPage() throws {
        for name in ["tour-now-closed", "tour-now-delayed", "tour-now-nothing", "tour-now-chance"] {
            let input = try input(name)
            let page = schoolPage(input.shownSchool, row: nil, record: input.record, isMissing: false, isOut: false, in: ChosenSchools(), input.forPage)
            let own = mySchoolModel(input)
            XCTAssertEqual(page.model?.lead, own.lead, name)
            XCTAssertEqual(page.model?.chance?.details?.busHour, own.chance?.details?.busHour, name)
            XCTAssertEqual(page.model?.chance?.details?.why?.moments.compactMap { $0.more }, own.chance?.details?.why?.moments.compactMap { $0.more }, name)
        }
    }
}
