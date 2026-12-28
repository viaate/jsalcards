import Foundation

// A My School fixture of the picture tour (M1 5.1), read into the screen's input: one JSON
// object with these keys, as ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/ holds
// them:
//
//   now            the moment, a UtcInstant ("2027-01-12T11:55:00Z");
//   school         the school's position in the directory;
//   school_zone    the school's clock: a zone name, or null for none known;
//   viewer_zone    the phone's zone: a zone name;
//   record         { row: the details row in recordOf's order, shown: S3's shown name,
//                    district_shown: S3's district name } (either name may be null or left out);
//   closings       live/closings.json as an object (its directory stamp is the record's);
//   season         live/season.json as an object, or null for none;
//   predictions    predictions/latest.json as an object, or null or left out for none (from
//                  route step 1b; a fixture that has one gives as `school_zone` the zone the
//                  panel tells from it, `toldSchoolZone`, which MySchoolChanceTests holds);
//   weather_now    weather/now.json as an object, and
//   bus_hour       weather/bus-hour.json as an object: each left out for none, and refused with the whole
//                  fixture where the app would not take it, so no picture is without what it is to show;
//   opens          live/opens.json as an object, or left out for none;
//   past           { standing: the standing file the predictions file names, as an object }, or left out for none.
//
// How easily the school closes is made up apart, for any of them: tour-habits.json has one file of it for each of the
// scale's five places, by the place's number (`decode(_:viewerZone:habits:place:)`).
//
// Every zone is checked as every zone of the app is (`isTimeZone`): a name off the app's list
// makes the whole fixture refused, so the tour fails rather than show a guessed clock. A
// closings, season or predictions file the site would refuse is had as none, as the site has
// it.

extension OutsideWeather {
    /// The weather a fixture's keys hold; nil where one of the two does not read.
    static func made(of fields: [String: JSONValue]) -> OutsideWeather? {
        let now = fields["weather_now"].map { WeatherNow($0) }
        let bus = fields["bus_hour"].map { BusHour($0) }
        guard now.map({ $0 != nil }) ?? true, bus.map({ $0 != nil }) ?? true else {
            return nil
        }
        return OutsideWeather(now: now ?? nil, busHour: bus ?? nil)
    }

    /// The weather of a fixture that has nothing else, `{ "weather_now": ... }`, for the made-up storm's schools.
    public static func decode(_ fixture: Data) -> OutsideWeather? {
        return JSONValue.read(fixture)?.fields.flatMap { made(of: $0) }
    }
}

extension MySchoolInput {
    /// The input a fixture holds, or nil where it does not read. `viewerZone`, when given,
    /// is the UTF-8 bytes of a zone name that takes the fixture's `viewer_zone`'s place.
    public static func decode(_ fixture: Data, viewerZone: Data?) -> MySchoolInput? {
        return decode(read: JSONValue.read(fixture), viewerZone: viewerZone)
    }

    /// The input a fixture holds, with the made-up school in one of the scale's five places: the predictions file then names
    /// the files of it, as the live one does. Nil where either does not read.
    public static func decode(_ fixture: Data, viewerZone: Data?, habits: Data, place: Int) -> MySchoolInput? {
        guard let made = JSONValue.read(habits)?.fields?[String(place)], let stamp = made.fields?["stamp"],
              let part = wholeValue(made.fields?["part"], 0, 126).flatMap({ LivePart(number: $0) }),
              var fields = JSONValue.read(fixture)?.fields, var predictions = fields["predictions"]?.fields else {
            return nil
        }
        predictions["habits"] = stamp
        fields["predictions"] = .object(predictions)
        var input = decode(read: .object(fields), viewerZone: viewerZone)
        input?.past.habits[part] = HabitFile(part: part, stamp: stamp.text, json: made)
        return input
    }

    /// The input a fixture's JSON holds, as `decode(_:viewerZone:)` reads it once its bytes are
    /// read (the tests hand it the value JSONDecoder made of the same bytes too, JSONReadTests).
    static func decode(read value: JSONValue?, viewerZone: Data?) -> MySchoolInput? {
        guard let fields = value?.fields,
              let now = parseInstant(fields["now"]),
              let school = indexValue(fields["school"]),
              let record = fields["record"]?.fields,
              let shown = nameOrNone(record["shown"]),
              let districtShown = nameOrNone(record["district_shown"]),
              let closings = fields["closings"],
              let directory = parseStamp(closings.fields?["directory"]),
              let season = fields["season"],
              let schoolZone = zoneOrNone(fields["school_zone"]),
              let row = recordOf(record["row"], index: school, directory: directory, shown: shown, districtShown: districtShown) else {
            return nil
        }
        var viewer = fields["viewer_zone"]?.text
        if let bytes = viewerZone {
            viewer = String(data: bytes, encoding: .utf8)
        }
        guard let viewerName = viewer, isTimeZone(viewerName) else {
            return nil
        }
        var seasonFile: SeasonFile?
        if season != JSONValue.null {
            seasonFile = parseSeason(season)
        }
        var predictions: PredictionsFile?
        if let file = fields["predictions"], file != JSONValue.null {
            predictions = parsePredictions(file)
        }
        guard let weather = OutsideWeather.made(of: fields) else {
            return nil
        }
        var input = MySchoolInput(
            closings: parseClosings(closings),
            predictions: predictions,
            season: seasonFile,
            school: school,
            record: row,
            schoolZone: schoolZone,
            viewerZone: viewerName,
            now: now
        )
        input.opens = OpensFile(fields["opens"]).map { OpensWord(file: $0, isRenewing: false) }
        input.weather = weather
        if let standing = fields["past"]?.fields?["standing"] {
            guard let file = predictions?.standingStamp.flatMap({ StandingFile(standing, stamp: $0.text) }) else {
                return nil
            }
            input.past.standing = file
        }
        return input
    }

    /// A shown name: the text, or nil for null or no entry, wrapped; nil itself for any other
    /// kind.
    private static func nameOrNone(_ value: JSONValue?) -> String?? {
        guard let found = value, found != JSONValue.null else {
            return .some(nil)
        }
        guard let text = found.text else {
            return nil
        }
        return .some(text)
    }

    /// The school's clock: a zone name `isTimeZone` accepts, or nil for null, wrapped; nil
    /// itself for anything else.
    private static func zoneOrNone(_ value: JSONValue?) -> String?? {
        if value == JSONValue.null {
            return .some(nil)
        }
        guard let name = value?.text, isTimeZone(name) else {
            return nil
        }
        return .some(name)
    }
}
