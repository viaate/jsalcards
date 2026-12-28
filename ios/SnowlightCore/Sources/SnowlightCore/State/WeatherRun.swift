// The reads of the weather outside (Files/WeatherFiles.swift): two of the live files, which only the app reads and no
// page waits for. What My School says of the day and of the chance is the same with them, without them and before they come.
//
//   - weather/now.json is read when the app comes to the front with a school to tell of, unless the host has answered
//     for it within the last minute, and every five minutes after;
//   - weather/bus-hour.json only while a chance is shown, My School's own or that of the page open, at the same pace;
//   - each by its tag, over the same two roots and by the same time limits as every live file (State/RootedRun.swift),
//     half as often in Low Data Mode, and less often for a host that says "too many";
//   - a read that brought nothing is made again 1, 2, 4, 8 and 16 s after while none is held, then at the pace: one
//     never had, or since too old. The host's word that there is no such file is an answer. So is a file that does
//     not read. A read cut off as the app was put away is no try.
//
// Nothing of it is kept on the phone: by the next launch it would most often be too old to say. A file held longer than what it
// says may be said is let go by the clock that only moves forward too, so a wall clock set back makes none of it
// young again. No clock is read here and nothing fetched (WeatherRunTests).

struct WeatherRun {
    /// The files this run reads.
    static let files: [LiveFile] = [.weatherNow, .busHour]
    /// Back in front, a file the host answered for within this time is not asked for again before its pace.
    static let isNew: Int64 = minuteMs
    /// Its tickets count up from here, far past those of the other two runs: requests start in the tickets' order, and
    /// these come after what the pages wait for.
    private static let firstTicket = 1_000_000_000

    /// A read on its way.
    private struct OnWay {
        let ticket: Int
        let began: LiveMoment
        /// Whether the app has left the front since it began.
        var wasAway = false

        init(ticket: Int, began: LiveMoment) {
            self.ticket = ticket
            self.began = began
        }
    }

    private var held = OutsideWeather()
    /// When each file held was taken.
    private var since: [LiveFile: LiveMoment] = [:]
    /// When the host last answered for each.
    private var answered: [LiveFile: LiveMoment] = [:]
    private var wantsNow = false
    private var wantsBusHour = false
    private var isInFront = false
    /// The app has come to the front since the last look.
    private var returned = false
    private var schedule = LiveSchedule()
    private var onWay: [LiveFile: OnWay] = [:]
    /// The next quick read of a file not had, and how many reads in a row brought none.
    private var quick: [LiveFile: LiveRun.Wait] = [:]
    private var failures: [LiveFile: Int] = [:]
    private var ticket = WeatherRun.firstTicket

    init() {}

    // What is wanted --------------------------------------------------------------------------

    /// Whether there is a school whose weather is shown, and whether a chance is.
    mutating func want(now: Bool, busHour: Bool) {
        wantsNow = now
        wantsBusHour = busHour
    }

    private func isWanted(_ file: LiveFile) -> Bool {
        return file == .weatherNow ? wantsNow : wantsBusHour
    }

    /// Whether the app is in front.
    mutating func front(_ now: Bool) {
        if now && !isInFront {
            returned = true
        }
        isInFront = now
        if !now {
            for file in onWay.keys {
                onWay[file]?.wasAway = true
            }
        }
    }

    /// The phone is on a network again: a read on its way may hang on the one before.
    mutating func online() {
        for file in WeatherRun.files {
            onWay[file] = nil
            startAgain(file)
        }
    }

    /// Whether the phone is in Low Data Mode (`LiveRun.saves`).
    mutating func saves(_ isSaving: Bool) {
        schedule.isSaving = isSaving
    }

    /// A file is asked for at once; a host that said "too many" is still given its time.
    private mutating func startAgain(_ file: LiveFile) {
        quick[file] = nil
        failures[file] = 0
        if onWay[file] == nil, (schedule.refused[file] ?? 0) == 0 {
            schedule.owe(file)
        }
    }

    // What is had -----------------------------------------------------------------------------

    /// What the pages are told from at `now`. A file, or the snow in it, held past its time by the clock that only
    /// moves forward is gone here; past it by the wall clock it says nothing on any page (`OutsideWeather`).
    mutating func had(at now: LiveMoment) -> OutsideWeather {
        if let file = held.now {
            if left(.weatherNow, of: file.at, WeatherAge.temperature, at: now) == 0 {
                held.now = nil
            } else if let seen = file.snowAt, left(.weatherNow, of: seen, WeatherAge.snow, at: now) == 0 {
                held.now = file.withoutSnow
            }
        }
        if let file = held.busHour, left(.busHour, of: file.runAt, WeatherAge.busHour, at: now) == 0 {
            held.busHour = nil
        }
        return held
    }

    /// How long what is of `made` is still said by the clock that only moves forward, of a file held since `since`.
    private func left(_ file: LiveFile, of made: Int64, _ ms: Int64, at now: LiveMoment) -> Int64 {
        guard let from = since[file] else {
            return 0
        }
        return max(0, ms - max(0, from.wall - made) - (now.monotonic - from.monotonic))
    }

    private func has(_ file: LiveFile) -> Bool {
        return file == .weatherNow ? held.now != nil : held.busHour != nil
    }

    // The reads -------------------------------------------------------------------------------

    /// How long until a file is read, with none on its way.
    private func untilRead(_ file: LiveFile, at now: LiveMoment) -> Int64 {
        let paced = schedule.untilDue(file, at: now)
        return quick[file].map { min($0.left(at: now), paced) } ?? paced
    }

    private func untilGivenUp(_ read: OnWay, _ file: LiveFile, at now: LiveMoment) -> Int64 {
        return LiveRun.Wait(since: read.began, ms: LiveSchedule.timeout(file)).left(at: now)
    }

    /// The reads to start at `now`.
    mutating func asks(at now: LiveMoment) -> [LiveAsk] {
        for file in WeatherRun.files {
            if let read = onWay[file], untilGivenUp(read, file, at: now) == 0 {
                close(file, ReadEnd.failed, at: now)
            }
        }
        guard isInFront else {
            return []
        }
        if returned {
            returned = false
            for file in WeatherRun.files where answered[file].map({ LiveRun.Wait(since: $0, ms: WeatherRun.isNew).left(at: now) == 0 }) ?? true {
                startAgain(file)
            }
        }
        var asks: [LiveAsk] = []
        for file in WeatherRun.files where isWanted(file) && onWay[file] == nil && untilRead(file, at: now) == 0 {
            ticket += 1
            asks.append(LiveAsk(
                source: .live(file), seconds: Double(LiveSchedule.timeout(file)) / 1000, ticket: ticket, part: .live(file),
                isQuick: quick[file] != nil
            ))
            quick[file] = nil
            schedule.begin(file, at: now)
            onWay[file] = OnWay(ticket: ticket, began: now)
        }
        return asks
    }

    /// How long until there is something to do: a read, the end of one, or a file held to let go; nil for nothing.
    func untilNext(at now: LiveMoment) -> Int64? {
        guard isInFront else {
            return nil
        }
        var waits: [Int64] = []
        for file in WeatherRun.files {
            if let read = onWay[file] {
                waits.append(untilGivenUp(read, file, at: now))
            } else if isWanted(file) {
                waits.append(untilRead(file, at: now))
            }
        }
        if let file = held.now {
            waits.append(left(.weatherNow, of: file.at, WeatherAge.temperature, at: now))
            if let seen = file.snowAt {
                waits.append(left(.weatherNow, of: seen, WeatherAge.snow, at: now))
            }
        }
        if let file = held.busHour {
            waits.append(left(.busHour, of: file.runAt, WeatherAge.busHour, at: now))
        }
        return waits.min()
    }

    /// A read of one of the files ended; `isAbsent` where the host said itself that it has none. True where the tag its
    /// host gave the file now stands for the file held (as `LiveRun.ended`).
    mutating func ended(_ file: LiveFile, _ ask: LiveAsk, _ end: LiveEnd, isAbsent: Bool, at now: LiveMoment) -> Bool {
        var stands = false
        if case .brought(let brought) = end {
            stands = take(brought.what, at: now)
        }
        guard let read = onWay[file], read.ticket == ask.ticket else {
            return stands
        }
        let how: ReadEnd
        switch end {
        case .brought:
            how = ReadEnd.newer
        case .unchanged:
            how = ReadEnd.unchanged
        case .tooMany:
            how = ReadEnd.tooMany
        case .wrong:
            // The bytes are what the host has: they are not asked for again before the pace.
            how = ReadEnd.unchanged
        case .failed:
            how = isAbsent ? ReadEnd.unchanged : ReadEnd.failed
        }
        close(file, how, at: now)
        return stands
    }

    /// Holds a file where none newer is held; true where it is the one held then.
    private mutating func take(_ what: LiveBrought.What, at now: LiveMoment) -> Bool {
        switch what {
        case .weatherNow(let next):
            guard held.now.map({ $0.generatedAtMs < next.generatedAtMs }) ?? true else {
                return held.now?.generatedAtMs == next.generatedAtMs
            }
            held.now = next
            since[.weatherNow] = now
            return true
        case .busHour(let next):
            guard held.busHour.map({ $0.generatedAtMs < next.generatedAtMs }) ?? true else {
                return held.busHour?.generatedAtMs == next.generatedAtMs
            }
            held.busHour = next
            since[.busHour] = now
            return true
        case .closings, .predictions, .season, .day, .opens, .habits, .standing, .list, .index, .shard:
            return false
        }
    }

    /// The read on its way is over.
    private mutating func close(_ file: LiveFile, _ how: ReadEnd, at now: LiveMoment) {
        guard let read = onWay.removeValue(forKey: file) else {
            return
        }
        schedule.end(file, how)
        guard how == ReadEnd.failed else {
            if how != ReadEnd.tooMany {
                answered[file] = now
            }
            quick[file] = nil
            failures[file] = 0
            return
        }
        if read.wasAway {
            schedule.owe(file)
            return
        }
        guard !has(file) else {
            return
        }
        let failed = failures[file] ?? 0
        failures[file] = failed + 1
        if let ms = element(LiveRun.quickWaits, failed) {
            quick[file] = LiveRun.Wait(since: now, ms: ms)
        }
    }
}
