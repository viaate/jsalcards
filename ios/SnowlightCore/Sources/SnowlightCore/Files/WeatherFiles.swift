import Foundation

// The weather outside a school (docs/live.md, "The weather files"), for the app alone: v1/weather/now.json, the
// temperature now and where snow is seen falling, and v1/weather/bus-hour.json, the temperature forecast for 7 AM on
// each school's own clock. Each holds a value for every school, in the order of live/closings.json, so the phone never
// says which school it asks about. The values are packed as base64 text:
//
//   temp   a byte a school: whole degrees Fahrenheit and 100 more, or 255 for none;
//   snow   a bit a school, the lowest bit first: snow is seen falling. A bit not set never means that no snow
//          falls. Empty where snow_at is null: snow was not read.
//
// What is said of a school (`OutsideWeather`) goes by the file's own times and by the school's directory:
//
//   - a file made for another directory than the school's record says nothing of it;
//   - the temperature is said for 100 minutes after `at`, and the snow for 60 after `snow_at`;
//   - a bus hour until 7 AM of its day on the school's clock, and for 6 hours after `run_at`, whichever ends first.
//
// Where nothing is said the pages are as they are without the files, and nobody is told of an error. No clock is
// read here (State/WeatherRun.swift reads the files; the tests are WeatherFilesTests).

/// How long what the files say is said.
enum WeatherAge {
    static let temperature: Int64 = 100 * minuteMs
    static let snow: Int64 = 60 * minuteMs
    static let busHour: Int64 = 6 * hourMs
}

/// A temperature for every school, as a file packs them.
struct PackedDegrees: Equatable, Sendable {
    private let bytes: Data

    /// The byte of 0 degrees, and that of a school with no temperature.
    private static let zero = 100
    private static let none: UInt8 = 255

    /// Nil for text that is not one byte for each of `schools`.
    init?(_ value: JSONValue?, schools: Int) {
        guard let text = value?.text, let packed = Data(base64Encoded: text), packed.count == schools else {
            return nil
        }
        bytes = packed
    }

    /// The degrees of the school at a place in the directory; nil for none.
    func of(_ school: Int) -> Int? {
        guard school >= 0, school < bytes.count else {
            return nil
        }
        let byte = bytes[bytes.startIndex + school]
        return byte == PackedDegrees.none ? nil : Int(byte) - PackedDegrees.zero
    }
}

/// v1/weather/now.json, checked. The type is public so that the kit can hand it from its reads to the models; what it
/// holds is SnowlightCore's alone.
public struct WeatherNow: Equatable, Sendable {
    let generatedAtMs: Int64
    let directory: DirectoryStamp
    /// The time of the temperature map.
    let at: Int64
    let degrees: PackedDegrees
    /// The time of the radar's picture; nil where snow was not read.
    let snowAt: Int64?
    private let snow: Data

    /// The same file as if snow had not been read, once its picture is too old by the clock that only moves forward.
    var withoutSnow: WeatherNow {
        return WeatherNow(generatedAtMs: generatedAtMs, directory: directory, at: at, degrees: degrees, snowAt: nil, snow: Data())
    }

    private init(generatedAtMs: Int64, directory: DirectoryStamp, at: Int64, degrees: PackedDegrees, snowAt: Int64?, snow: Data) {
        self.generatedAtMs = generatedAtMs
        self.directory = directory
        self.at = at
        self.degrees = degrees
        self.snowAt = snowAt
        self.snow = snow
    }

    /// The file in a read's bytes; nil for bytes that are not it.
    static func decode(_ data: Data) -> WeatherNow? {
        return WeatherNow(JSONValue.read(data))
    }

    init?(_ value: JSONValue?) {
        guard let file = value?.fields,
              file["schema_version"] == JSONValue.number(1),
              let made = parseInstant(file["generated_at"]),
              let directory = parseStamp(file["directory"]),
              let at = parseInstant(file["at"]),
              let degrees = PackedDegrees(file["temp"], schools: directory.schools),
              let seen = file["snow_at"],
              let bits = file["snow"]?.text.flatMap({ Data(base64Encoded: $0) }) else {
            return nil
        }
        if seen == JSONValue.null {
            snowAt = nil
        } else if let time = parseInstant(seen) {
            snowAt = time
        } else {
            return nil
        }
        guard bits.count == (snowAt == nil ? 0 : (directory.schools + 7) / 8) else {
            return nil
        }
        generatedAtMs = made
        self.directory = directory
        self.at = at
        self.degrees = degrees
        snow = bits
    }

    /// Whether snow is seen falling at the school at a place in the directory. False says nothing.
    func isSnowing(at school: Int) -> Bool {
        guard school >= 0, school / 8 < snow.count else {
            return false
        }
        return snow[snow.startIndex + school / 8] >> UInt8(school % 8) & 1 == 1
    }
}

/// v1/weather/bus-hour.json, checked.
public struct BusHour: Equatable, Sendable {
    let generatedAtMs: Int64
    let directory: DirectoryStamp
    /// When the forecast was issued.
    let runAt: Int64
    let days: [Day]

    /// One day's degrees at 7 AM on each school's own clock.
    struct Day: Equatable, Sendable {
        /// YYYY-MM-DD.
        let day: String
        let degrees: PackedDegrees
    }

    /// The most days a file has.
    private static let most = 2

    /// The file in a read's bytes; nil for bytes that are not it.
    static func decode(_ data: Data) -> BusHour? {
        return BusHour(JSONValue.read(data))
    }

    init?(_ value: JSONValue?) {
        guard let file = value?.fields,
              file["schema_version"] == JSONValue.number(1),
              let made = parseInstant(file["generated_at"]),
              let directory = parseStamp(file["directory"]),
              let run = parseInstant(file["run_at"]),
              let listed = file["days"]?.items, listed.count >= 1, listed.count <= BusHour.most else {
            return nil
        }
        var days: [Day] = []
        for one in listed {
            guard let day = one.fields?["day"]?.text, isLocalDateText(day), day > (days.last?.day ?? ""),
                  let degrees = PackedDegrees(one.fields?["temp"], schools: directory.schools) else {
                return nil
            }
            days.append(Day(day: day, degrees: degrees))
        }
        generatedAtMs = made
        self.directory = directory
        runAt = run
        self.days = days
    }
}

/// The two files as they are held, each nil while it is not had or no longer speaks: what a page is told the weather
/// outside from. Widgets, cards, the game and the alerts are handed none, so none of them says it.
public struct OutsideWeather: Equatable, Sendable {
    var now: WeatherNow?
    var busHour: BusHour?

    public init() {}

    init(now: WeatherNow?, busHour: BusHour? = nil) {
        self.now = now
        self.busHour = busHour
    }

    /// What is seen outside a school.
    struct Seen: Equatable, Sendable {
        let degrees: Int
        /// Snow is seen falling there. False says nothing.
        let isSnowing: Bool
        /// The first moment at which this is no longer said so.
        let until: Int64
    }

    /// What is outside the school of a record at `now`; nil where nothing may be said of it.
    func outside(_ record: SchoolRecord, at now: Int64) -> Seen? {
        guard let file = self.now, sameStamp(file.directory, record.directory), let degrees = file.degrees.of(record.index) else {
            return nil
        }
        let end = file.at + WeatherAge.temperature
        guard now < end else {
            return nil
        }
        if let seen = file.snowAt, now < seen + WeatherAge.snow, file.isSnowing(at: record.index) {
            return Seen(degrees: degrees, isSnowing: true, until: min(end, seen + WeatherAge.snow))
        }
        return Seen(degrees: degrees, isSnowing: false, until: end)
    }

    /// The degrees forecast for 7 AM of `day` at the school of a record, with the first moment they are no longer said;
    /// `clock` is the school's. Nil where nothing may be said of it.
    func atSeven(_ day: String, _ record: SchoolRecord, clock: String, at now: Int64) -> (degrees: Int, until: Int64)? {
        guard let file = busHour, sameStamp(file.directory, record.directory),
              let degrees = file.days.first(where: { $0.day == day })?.degrees.of(record.index),
              let seven = atWall(day, 7 * 60, clock) else {
            return nil
        }
        let end = min(seven, file.runAt + WeatherAge.busHour)
        return now < end ? (degrees: degrees, until: end) : nil
    }
}
