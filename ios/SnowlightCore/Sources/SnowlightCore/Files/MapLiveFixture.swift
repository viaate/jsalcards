import Foundation

// A map fixture of the picture tour, read into the map's live input: one JSON object with these
// keys, as ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/tour-map-lights.json holds
// them, every school of it made up:
//
//   now          the moment, a UtcInstant;
//   viewer_zone  the phone's zone: a zone name;
//   places       every school's longitude and latitude in millionths of a degree, one after the
//                other, in the directory's order (none has a district);
//   record       the chosen school: { index, row }, its details row in recordOf's order;
//   closings     live/closings.json as an object, whose directory stamp is the places';
//   predictions  predictions/latest.json as an object, or null for none.
//
// A closings file the site would refuse is had as none, as the site has it.

extension MapLiveInput {
    /// The input a fixture holds, or nil where it does not read.
    public static func decode(_ fixture: Data) -> MapLiveInput? {
        return decode(read: JSONValue.read(fixture))
    }

    /// What the card of a school tapped on the fixture's map is made from.
    public var forCard: MapCardInput {
        return MapCardInput(closings: closings, predictions: predictions, viewerZone: viewerZone, now: now, settled: true)
    }

    /// The input a fixture's JSON holds, once its bytes are read.
    static func decode(read value: JSONValue?) -> MapLiveInput? {
        guard let fields = value?.fields,
              let now = parseInstant(fields["now"]),
              let zone = fields["viewer_zone"]?.text,
              let closings = fields["closings"],
              let directory = parseStamp(closings.fields?["directory"]),
              let numbers = fields["places"]?.items, numbers.count == 2 * directory.schools,
              let chosen = fields["record"]?.fields,
              let index = indexValue(chosen["index"]),
              let record = recordOf(chosen["row"], index: index, directory: directory, shown: nil, districtShown: nil) else {
            return nil
        }
        guard let points = placesOf(numbers, directory: directory, districts: Array(repeating: -1, count: directory.schools)) else {
            return nil
        }
        return MapLiveInput(
            closings: parseClosings(closings),
            predictions: parsePredictions(fields["predictions"]),
            points: points,
            record: record,
            zone: Data(zone.utf8),
            now: now,
            online: true,
            heldMs: 0
        )
    }

    /// The same map with no home school, as after "Not now" on Pick.
    public var ofTheCountry: MapLiveInput {
        return MapLiveInput(closings: closings, predictions: predictions, points: points, record: nil,
                            zone: Data((viewerZone ?? "").utf8), now: now, online: true, heldMs: 0)
    }

    /// That map with nothing on it and why: with the phone `online`, the files could not be reached; with it not, nothing
    /// was ever read, or the closings file `kept` from before was.
    public func unread(online: Bool, kept: Bool = false) -> MapLiveInput {
        return MapLiveInput(closings: kept ? closings : nil, predictions: kept ? predictions : nil, points: nil, record: nil,
                            zone: Data((viewerZone ?? "").utf8), now: now, online: online, heldMs: 0, settled: true, isCut: true)
    }

    /// Tomorrow's chances round the same storm, made up from the places alone: as high as 88% in its middle, and lower with
    /// the way from there; the evening before the storm's lights, with nothing posted yet.
    public var ofTomorrowsChances: MapLiveInput? {
        guard let held = points, let read = closings, let today = localDay(now, viewerZone ?? String()), let tomorrow = siteNextDay(today) else {
            return nil
        }
        let outlooks = (0...99).map { percent -> Forecast in
            percent == 0 ? Forecast.noThreat(raw: JSONValue.null)
                : Forecast.forecast(DayForecast(noSchool: Double(percent) / 100, delay: 0, reasons: [], busesAt: nil, raw: JSONValue.null))
        }
        let schools = (0..<held.count).compactMap { index -> SchoolForecast? in
            guard let place = held.place(of: index) else {
                return nil
            }
            // Longer from west to east, as a front lies.
            let east = (place.lon + 84.6) / 5.2
            let north = (place.lat - 42.4) / 1.9
            let percent = Int(max(0, 88 * exp(-(east * east + north * north))))
            return SchoolForecast(school: index, zone: 0, days: [0, percent])
        }
        let file = PredictionsFile(
            generatedAt: read.generatedAt, generatedAtMs: read.generatedAtMs, directory: held.directory, days: [today, tomorrow],
            districts: [], schools: schools, outlooks: outlooks, zones: [viewerZone ?? String()], raw: JSONValue.null
        )
        return MapLiveInput(closings: nil, predictions: file, points: held, record: record, zone: Data((viewerZone ?? String()).utf8),
                            now: now, online: true, heldMs: 0, settled: true)
    }

    /// The map behind a My School fixture: what the files of `input` put on it, with the schools at the
    /// places of `town`, the bytes of a fixture such as tour-map-town.json. That is one JSON object with these
    /// keys, every school of it made up:
    ///
    ///   directory   the stamp of the My School fixture's files;
    ///   places      every school's longitude and latitude, as above;
    ///   districts   every school's district, by its position, or -1 for none.
    ///
    /// nil where the town does not read, or is of another directory than the page's school.
    public static func around(_ input: MySchoolInput, town: Data) -> MapLiveInput? {
        guard let fields = JSONValue.read(town)?.fields,
              let directory = parseStamp(fields["directory"]), sameStamp(directory, input.record.directory),
              let numbers = fields["places"]?.items, numbers.count == 2 * directory.schools,
              let listed = fields["districts"]?.items, listed.count == directory.schools else {
            return nil
        }
        let districts = listed.compactMap { $0.numeric.flatMap { Int32(exactly: $0) } }
        guard districts.count == listed.count, let points = placesOf(numbers, directory: directory, districts: districts) else {
            return nil
        }
        return MapLiveInput(
            closings: input.closings,
            predictions: input.predictions,
            points: points,
            record: input.record,
            zone: Data((input.viewerZone ?? "").utf8),
            now: input.now,
            online: true,
            heldMs: 0
        )
    }

    /// The schools' places from their longitudes and latitudes in turn, whole millionths of a degree.
    static func placesOf(_ numbers: [JSONValue], directory: DirectoryStamp, districts: [Int32]) -> SchoolPoints? {
        var longitudes: [Int32] = []
        var latitudes: [Int32] = []
        for (at, number) in numbers.enumerated() {
            guard let value = number.numeric, let whole = Int32(exactly: value) else {
                return nil
            }
            if at % 2 == 0 {
                longitudes.append(whole)
            } else {
                latitudes.append(whole)
            }
        }
        return SchoolPoints(directory: directory, longitudes: longitudes, latitudes: latitudes, districts: districts)
    }
}

/// The places of a made-up country's schools, for the picture tour's dots (ios/tools/make-tour-schools.mjs): four bytes a
/// school, its longitude and its latitude each as a 65,535th part of the way across a box round the lower 48 states,
/// little-endian. A place is right to about a hundred meters.
extension SchoolPoints {
    /// The box, in millionths of a degree.
    static let madeUpWest = -125_000_000
    static let madeUpEast = -66_000_000
    static let madeUpSouth = 24_000_000
    static let madeUpNorth = 50_000_000

    /// The schools the bytes hold, or nil for bytes that hold none.
    public static func decode(madeUp data: Data) -> SchoolPoints? {
        let bytes = [UInt8](data)
        guard !bytes.isEmpty, bytes.count % 4 == 0 else {
            return nil
        }
        func across(_ at: Int, _ from: Int, _ to: Int) -> Int32 {
            let part = Int(bytes[at]) | Int(bytes[at + 1]) << 8
            return Int32(from + (to - from) * part / 65_535)
        }
        let starts = stride(from: 0, to: bytes.count, by: 4)
        return SchoolPoints(
            directory: DirectoryStamp(generatedOn: "2027-01-10", schools: bytes.count / 4, districts: 0),
            longitudes: starts.map { across($0, madeUpWest, madeUpEast) },
            latitudes: starts.map { across($0 + 2, madeUpSouth, madeUpNorth) },
            districts: Array(repeating: -1, count: bytes.count / 4)
        )
    }
}
