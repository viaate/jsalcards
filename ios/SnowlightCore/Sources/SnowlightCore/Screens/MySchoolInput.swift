// What the My School screen is made from (M1 4.1): the live files, the school, its record,
// the two clocks and the moment. Nothing of it is public: the kit makes one only
// through `MySchoolInput.decode` (Files/MySchoolFixture.swift), bytes in, never text, and
// hands it to `mySchoolModel` (Screens/MySchoolModel.swift).
//
// Rule of every screen model that shows a time or a day (Screens/ShellModel.swift): days are
// told on the school's clock (`schoolZone`), times a person reads on the viewer's
// (`viewerZone`). The moment is always a parameter (README rule 4).

/// The input of the My School model.
public struct MySchoolInput {
    /// live/closings.json, checked; nil while no file the site accepts is had.
    let closings: ClosingsFile?
    /// predictions/latest.json, checked; nil while no file the site accepts is had. The
    /// chance is read from it (`schoolOutlook`, Words/ChanceLines.swift), and in the app the
    /// school's clock too (`toldSchoolZone`, Days/PanelTurns.swift).
    let predictions: PredictionsFile?
    /// live/season.json, checked; nil for none.
    let season: SeasonFile?
    /// The school's position in the directory.
    let school: Int
    /// The school's record and S3's two shown names (Files/SchoolRecord.swift).
    let record: SchoolRecord
    /// The school's clock: a name `isTimeZone` accepts, `unreadZone`, `unknownZone`, or nil
    /// for none known (Days/MapDay.swift). From M5 the one the panel tells from the
    /// predictions file (`toldSchoolZone`); in M1 the fixture's.
    let schoolZone: String?
    /// The phone's zone, a name `isTimeZone` accepts: from M5 the device clock's; in M1 the
    /// fixture's, or the tour's `tour.zone`. Nil where the phone's zone is not on the app's
    /// list (`viewerClock(phone:)`): then no time is told on the viewer's clock, no Posted
    /// time, rather than the site's fallback to UTC (route step 1c).
    let viewerZone: String?

    /// The moment, as whole milliseconds since 1970 UTC.
    let now: Int64
    /// Where the screen's reads of the live files stand (route step 8, State/LiveHold.swift):
    /// whether its first reads have ended, whether the phone is online and how long it has
    /// held the closings file. Nil for an input that is not the screen's own reads (a tour
    /// fixture as it is): its files are all it has, as if every first read had ended, and no
    /// update line is told, since nothing was read.
    var reads: LiveReads? = nil
    /// What is known of the days a pick of the game waits for (State/DayRun.swift). Nil for an input that is not
    /// the app's own reads: its files are all there is, as if the host had no file for any day.
    var days: DayWords? = nil
    /// What the schools that said they are open have said (State/OpensRun.swift); nil for nothing read.
    var opens: OpensWord? = nil
    /// The weather outside (State/WeatherRun.swift); nothing for an input that is not one of the app's own pages.
    var weather = OutsideWeather()
    /// What has been read of the past (State/PastRun.swift); nothing for an input that is not one of the app's own pages.
    var past = PastFiles()

    /// The viewer's zone for the phone's own zone name (route step 1c): the name where the
    /// app's zone check accepts it (`isTimeZone`, on the app's list and known to this
    /// machine), else none. The site falls back to "UTC" (school.ts `viewerTimeZone`); the app
    /// tells no viewer time instead.
    static func viewerClock(phone name: String) -> String? {
        return isTimeZone(name) ? name : nil
    }
}

extension MySchoolInput {
    /// The same input as the screen has it at a point of its reads (route step 8): `reads`
    /// says whether the first reads have ended, whether the phone is online and how long the
    /// closings file has been held.
    public func reading(_ reads: LiveReads) -> MySchoolInput {
        var read = self
        read.reads = reads
        return read
    }

    /// The same input with no live file: what the screen has when no read of the closings,
    /// predictions or season file brought one, each failed or ran past its timeout, and
    /// the phone keeps no copy that may speak. Its record, zones and
    /// moment are kept; the school's zone is the one the panel tells with no predictions file
    /// read (`toldSchoolZone`).
    public func withNoLiveFile() -> MySchoolInput {
        var none = MySchoolInput(
            closings: nil,
            predictions: nil,
            season: nil,
            school: school,
            record: record,
            schoolZone: toldSchoolZone(nil, record: record),
            viewerZone: viewerZone,
            now: now
        )
        none.reads = reads
        none.weather = weather
        none.past = past
        return none
    }
}
