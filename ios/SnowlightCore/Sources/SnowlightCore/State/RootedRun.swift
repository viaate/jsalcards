// The run of My School's reads over the two live roots: State/LiveRun.swift says what is read and
// when, State/LiveRoots.swift which root each live file is asked of, and this joins them. The kit's
// loop (Net/LiveSchool.swift) keeps one and does what each `step` says: makes the requests, stops
// those no longer wanted, shows the model, wakes when told, and hands every answer back, the
// beginning of each (`answered`) and its end (`ended`).
//
// To the run a read is one thing, however many requests it takes: it hears of it once, when the
// root whose answer is taken has sent the file, or neither has. So the pace, the quick tries, the
// record and the screen are as they were with one root, and a read's own time limit counts from its
// first request. A request of a read the run gave up is let go on, as before: a file it brings is
// taken if it is newer, whichever root sent it.
//
// A day's own file is asked for by the game and not by that run (State/DayRun.swift); it is read over the same
// roots by the same rules, and its end is told to the run of those reads. So is the file of the schools that said they
// are open (State/OpensRun.swift), whose word is handed to the page of the school shown, and so are the two files of the
// weather outside (State/WeatherRun.swift), for the app alone: what they say is handed to the run of the pages before each step. The files of the past
// (State/PastRun.swift) are the app's alone too, and are handed over the same way.
//
// The newest file wins, whichever root it came from: each closings and predictions file says when
// it was made, and one made earlier than the file held is not taken (`newerClosings`,
// `newerPredictions`). The second root passes the live host's tag on with the file and asks the
// live host with the one it is sent (live-proxy.ts `PASSED`, `CONDITIONAL`), so a file's tag holds at
// both, and a file unchanged since costs either a 304. A tag goes only to the pair of roots its file
// came from (`LiveRequest.sendsTag`), and none goes where the file is to come whole for the phone's copy of it
// (`LiveRun.comesWhole`).
//
// Held on fake clocks and a fake network (RootedRunTests).

import Foundation

/// A request the kit is to make.
public struct LiveRequest: Equatable, Sendable {
    /// Where it goes.
    public enum Source: Equatable, Sendable {
        /// A live file, at one of the roots.
        case live(LiveFile, LiveAddress)
        /// The site's list of its files; `again` for one read now, whatever list is kept.
        case files(again: Bool)
        /// A file of the site.
        case site(SiteFileName)
    }

    /// Which request this is: no two of a run have the same.
    public let id: Int
    public let source: Source
    /// How long it may take, in seconds.
    public let seconds: Double
    /// Whether the tag of the live file held goes with it.
    public let sendsTag: Bool
    let ask: LiveAsk
    /// The root it is made to, for a live file, and the pair that root is of.
    let place: RootPlace?
    let pair: LiveRootPair?

    /// What its bytes bring, read and checked, off the main thread; nil for bytes that are not
    /// the file.
    public func decode(_ data: Data) -> LiveBrought? {
        let brought = ask.decode(data)
        if case .live(.part(let part), _) = source {
            // Another part, or the whole file, says nothing of the school, not even that it has no chance.
            guard case .predictions(let file)? = brought?.what, part.holds(file) else {
                return nil
            }
        }
        return brought
    }

    /// How its read ended, all its bytes having come.
    public func end(of data: Data) -> LiveEnd {
        return decode(data).map { LiveEnd.brought($0) } ?? LiveEnd.wrong
    }
}

/// What there is to do at a moment.
public struct RootedStep: Equatable, Sendable {
    /// The requests to make now.
    public let requests: [LiveRequest]
    /// The requests on their way that nothing waits for any more, by their ids.
    public let stops: [Int]
    /// What My School shows; nil only with no school.
    public let model: MySchoolModel?
    /// How long until the next step, in milliseconds, always more than 0; nil for none.
    public let wake: Int64?
    /// The copies to read from the phone now, each of which `opened` is then told.
    public var opens: [KeptItem] = []
}

/// The run of the reads, over the two roots.
public struct RootedRun {
    /// A read of a live file on its way.
    private struct Rooted {
        let ask: LiveAsk
        let file: LiveFile
        let began: LiveMoment
        /// Its requests on their way, by the root each was made to.
        var requests: [RootPlace: Int] = [:]
        /// Whether the root whose answer is taken said that there is no such file.
        var isAbsent = false
    }

    private var run: LiveRun
    /// Who it reads for: for a widget and a card the school's own part of the predictions file stands in that file's
    /// place, which is too large for a widget's memory and more than a card needs, and there is no season file.
    private let reader: LiveReader
    /// That part; nil with no school. The app reads the whole file.
    private var part: LivePart?
    /// Whether a card goes by the whole file from here on: the host has answered that it has no such part, or has sent
    /// something else in its place (the pipeline's word that none could be cut).
    private var hasNoPart = false
    private var days = DayRun()
    private var open = OpensRun()
    private var weather = WeatherRun()
    private var pastRun = PastRun()
    /// What it had at the last step, and what the school's page open over My School or a map has a use for of it.
    public private(set) var past: PastFiles = PastFiles()
    private var pagePast = PastWants()
    /// What it had at the last step, and whether a school's page over My School or a map shows a chance.
    public private(set) var outside: OutsideWeather = OutsideWeather()
    private var pageHasChance = false
    private var roots: LiveRoots
    private var inFront = false
    /// Whether a school is shown: with none, nothing is asked for (LR-17).
    private var hasSchool = false
    /// Whether the whole country's map is seen, which has its two files with no school (LiveRun).
    private var seesCountry = false
    private var opensPage = false
    private var made = 0
    /// The reads on their way, by the run's own number for each.
    private var reads: [Int: Rooted] = [:]
    /// The requests to stop with the next step.
    private var stops: [Int] = []
    /// The roots each file held came from.
    private var heldFrom: [LiveFile: LiveRootPair] = [:]
    /// The root each copy of the phone's came from, until a read of this launch brings the file: its tag goes to
    /// that root and to no other (`KeptRules`, rule 11).
    private var copyFrom: [LiveFile: LiveRoot] = [:]

    public init(for reader: LiveReader = LiveReader.app) {
        self.reader = reader
        run = LiveRun(for: reader)
        roots = LiveRoots()
    }

    /// A run over other roots, for the tests.
    init(pair: LiveRootPair, for reader: LiveReader = LiveReader.app) {
        self.reader = reader
        run = LiveRun(for: reader)
        roots = LiveRoots(pair: pair)
    }

    /// A file as it is asked for: for a widget and a card, the school's part in the place of the predictions file; nil
    /// where a widget's school has none.
    private func asked(_ file: LiveFile) -> LiveFile? {
        guard reader != LiveReader.app, file == .predictions, !hasNoPart else {
            return file
        }
        return part.map { LiveFile.part($0) } ?? (reader == LiveReader.card ? file : nil)
    }

    /// A file as the run of the reads knows it.
    private static func own(_ file: LiveFile) -> LiveFile {
        if case .part = file {
            return .predictions
        }
        return file
    }

    /// The phone's copies to read as the first school is shown.
    public var copies: [KeptItem] {
        return reader == LiveReader.app ? KeptItem.files : [asked(.closings), asked(.predictions)].compactMap { $0.map { KeptItem.live($0) } }
    }

    /// The newest closings file taken, for the map and the game; nil before one comes.
    public var closings: ClosingsFile? {
        return run.closings
    }

    /// The newest predictions file taken.
    public var predictions: PredictionsFile? {
        return run.predictions
    }

    /// The newest season file taken.
    public var season: SeasonFile? {
        return run.season
    }

    /// What is known of the days the game asked for (`want`).
    public var dayWords: DayWords {
        return days.words
    }

    /// What the schools that said they are open have said, for every page, card and row (State/OpensRun.swift).
    public var opens: OpensWord? {
        return open.word
    }

    /// The record of the school shown; nil until it is read.
    public var record: SchoolRecord? {
        return run.record
    }

    /// Whether this launch's first reads of the closings and predictions files have ended, for every school but the
    /// one shown (`LiveRun.filesSettled`).
    public var filesSettled: Bool {
        return run.filesSettled
    }

    /// Whether they have and the school shown waits for nothing else, whatever the phone's copies say meanwhile, for
    /// the game (`LiveRun.settled`).
    public var settled: Bool {
        return run.settled
    }

    /// Whether the closings file could not be read when it was last asked for (`LiveRun.isCut`).
    public var isCut: Bool {
        return run.isCut
    }

    /// What the phone's copies may say of any school (`LiveRun.keptPages`).
    public var keptPages: KeptPages? {
        return run.keptPages
    }

    /// Whether the chances of the predictions file held are over (`LiveRun.chanceIsOver`).
    public var chanceIsOver: Bool {
        return run.chanceIsOver
    }

    /// Whether a try asked for by hand is on its way (`LiveRun.isTrying`).
    public var isTrying: Bool {
        return run.isTrying
    }

    /// Whether a file held is of before a long time away, its first read since not ended (`LiveRun.isFromBefore`).
    public var isFromBefore: Bool {
        return run.isFromBefore
    }

    /// How long the closings file held has been held (`LiveRun.closingsHeld`).
    public func closingsHeld(at now: LiveMoment) -> Int64 {
        return run.closingsHeld(at: now)
    }

    /// What a widget shows now and until it is asked again (Screens/Glance.swift), by what is had: `online` is the
    /// system's word of the network, and `school` the home school; nil for none.
    public func glances(of school: HomeSchool?, on ground: NightGround? = nil, online: Bool, at now: LiveMoment, zone: Data) -> GlancePlan {
        let told = run.told(at: now, zone: zone)
        return glancePlan(GlanceInput(
            school: school, isGone: run.schoolGone, page: told?.page, postedAlone: told?.postedAlone ?? false, online: online, ground: ground
        ), now: now.wall)
    }

    /// What it would show now alone: the app has the widgets drawn anew where this changes.
    public func glance(of school: HomeSchool?, on ground: NightGround? = nil, online: Bool, at now: LiveMoment, zone: Data) -> Glance {
        let told = run.told(at: now, zone: zone)
        return glanceFace(GlanceInput(
            school: school, isGone: run.schoolGone, page: told?.page, postedAlone: told?.postedAlone ?? false, online: online, ground: ground
        ), now: now.wall)
    }

    /// Whether the site's directory, read whole, has no school with the id shown.
    public var schoolGone: Bool {
        return run.schoolGone
    }

    /// What the site's directory says of the saved schools asked for: nothing until it is read.
    public var directory: DirectoryWord {
        return run.directory
    }

    // What happens ----------------------------------------------------------------------------

    /// The school My School shows; nil for none, and then nothing is read.
    public mutating func show(_ next: HomeSchool?) {
        run.show(next)
        part = next.flatMap { LivePart(of: $0) }
        hasSchool = next != nil
        days.read(inFront && hasSchool)
        open.read(inFront && hasSchool && reader == LiveReader.app)
    }

    /// Whether the page of a school that is open shows a chance: the temperature at the bus hour is then read for it, as for
    /// My School's own. True where a step is due at once.
    @discardableResult
    public mutating func chance(onPage now: Bool) -> Bool {
        defer {
            pageHasChance = now
        }
        return now && !pageHasChance
    }

    /// What the page of a school that is open has a use for of the past (`MySchoolModel.past`); nothing for none open. True
    /// where a step is due at once.
    @discardableResult
    public mutating func past(onPage wants: PastWants) -> Bool {
        defer {
            pagePast = wants
        }
        return wants != pagePast && wants != PastWants()
    }

    /// Which school is whose, as the map has read it: the pages need it to say nothing funny beside a flood next door. True
    /// where a step is due at once.
    @discardableResult
    public mutating func know(_ points: SchoolPoints) -> Bool {
        guard reader == LiveReader.app, pastRun.had.points?.directory != points.directory else {
            return false
        }
        pastRun.know(points)
        return true
    }

    /// The days a pick of the game waits for, whose files alone are read (State/DayRun.swift): a read of any other
    /// is stopped, and its file and tag are let go. True where a step is due at once.
    @discardableResult
    public mutating func want(_ wanted: [LiveDay], at now: LiveMoment) -> Bool {
        for day in days.want(wanted) {
            heldFrom[.day(day)] = nil
            for (id, read) in reads where read.file == .day(day) {
                stop(id, .first)
                stop(id, .second)
                drop(id, isWhole: false)
            }
        }
        return !stops.isEmpty || days.untilNext(at: now) == 0
    }

    /// The record of the school just shown, had from elsewhere (`LiveRun.handed`).
    public mutating func handed(_ record: SchoolRecord) {
        run.handed(record)
    }

    /// The saved schools an earlier directory had lost, to look for in the next one read.
    public mutating func look(for lost: [HomeSchool]) {
        run.look(for: lost)
    }

    /// Whether a map of the whole country is seen, which has its lights with no school picked; `page` while a
    /// school's page is open over it.
    public mutating func country(_ now: Bool, page: Bool = false) {
        run.country(now, page: page)
        seesCountry = now
        opensPage = now && page
    }

    /// The phone's copies the kit is about to read.
    public mutating func opens(_ items: [KeptItem], at now: LiveMoment) {
        run.opens(items.map { RootedRun.own($0) }, at: now)
    }

    /// A copy the phone kept came, or none that reads (nil). False where it is not taken.
    @discardableResult
    public mutating func opened(_ item: KeptItem, _ brought: KeptBrought?, at now: LiveMoment) -> Bool {
        if case .live(.habits(let part)) = item {
            let isTaken = pastRun.opened(part, brought)
            if isTaken {
                copyFrom[.habits(part)] = brought?.copy.tag?.root
            }
            return isTaken
        }
        let own = RootedRun.own(item)
        let isAsked = own == item || part.map { KeptItem.live(.part($0)) } == item
        let named = isAsked ? brought.map { KeptBrought(copy: $0.copy.named(own), what: $0.what) } : nil
        let isTaken = run.opened(own, named, at: now)
        if isTaken, case .live(let file) = own {
            copyFrom[file] = brought?.copy.tag?.root
        }
        return isTaken
    }

    private static func own(_ item: KeptItem) -> KeptItem {
        if case .live(let file) = item {
            return KeptItem.live(own(file))
        }
        return item
    }

    /// The copy to keep of what a request brought, with the tag its host gave it, once `ended` has heard of
    /// it; nil for nothing to keep.
    public func copy(of body: Data, tag: Data?, from request: LiveRequest, at now: LiveMoment) -> KeptCopy? {
        let root = request.place == .second ? request.pair?.second : request.pair?.first
        let given = root.flatMap { from in tag.flatMap { KeptTag($0, from: from) } }
        if case .live(.habits, _) = request.source {
            return pastRun.copy(of: body, tag: given, from: request.ask, at: now)
        }
        let copy = run.copy(of: body, tag: given, from: request.ask, at: now)
        guard case .live(let file, _) = request.source else {
            return copy
        }
        // The country's whole file is the app's to keep: a card that had to read it asks for its part again next time.
        guard reader == LiveReader.app || file != .predictions else {
            return nil
        }
        return copy?.named(KeptItem.live(file))
    }

    /// Whether the app is in front.
    public mutating func front(_ now: Bool) {
        run.front(now)
        if now != inFront {
            roots.front(now)
        }
        inFront = now
        days.read(inFront && hasSchool)
        open.read(inFront && hasSchool && reader == LiveReader.app)
        weather.front(now)
        pastRun.front(now)
    }

    /// Whether the phone is online, as the system says: each word of it is of a network that came,
    /// went or changed.
    public mutating func online(_ now: Bool) {
        run.online(now)
        if now {
            days.online()
            open.online()
            weather.online()
            pastRun.online()
            roots.online()
        }
    }

    /// Whether the phone is in Low Data Mode, as the system says: the live files are then read half as often
    /// (`LiveRun.saves`).
    public mutating func saves(_ isSaving: Bool) {
        run.saves(isSaving)
        days.saves(isSaving)
        open.saves(isSaving)
        weather.saves(isSaving)
    }

    /// A person asks for what is not had (`LiveRun.again`), of a second root left alone too. False where that
    /// asks for nothing.
    @discardableResult
    public mutating func again(at now: LiveMoment) -> Bool {
        guard run.again(at: now) else {
            return false
        }
        roots.again()
        return true
    }

    /// A host has begun to answer a request for a live file. True where a step is due at once: the
    /// other root is to be asked, a request stopped, or the read is over.
    @discardableResult
    public mutating func answered(_ request: LiveRequest, _ head: LiveHead, at now: LiveMoment) -> Bool {
        let id = request.ask.ticket
        guard let place = request.place, reads[id] != nil else {
            return false
        }
        let said = head.said(at: place)
        heard(request, place, said, at: now)
        if said == .own, head.status == 404 || head.status == 410, roots.verdict(of: id) == .took(place) {
            reads[id]?.isAbsent = true
        }
        finish(at: now)
        return !stops.isEmpty || reads[id] == nil || roots.untilNext(at: now) == 0
    }

    /// A request ended. True where the tag its host gave the file now stands for the file held
    /// (LiveRun.ended).
    @discardableResult
    public mutating func ended(_ request: LiveRequest, _ end: LiveEnd, at now: LiveMoment) -> Bool {
        if case .brought(let brought) = end, case .list(let files) = brought.what {
            roots.serve(files.live)
        }
        guard case .live(let asked, _) = request.source, let place = request.place else {
            return run.ended(request.ask, end, at: now)
        }
        let file = RootedRun.own(asked)
        let id = request.ask.ticket
        guard reads[id] != nil else {
            // The run gave this read up: a file is still a file, and taken if it is newer.
            return told(ended(request.ask, end, at: now), request, file)
        }
        let isAbsent = reads[id]?.isAbsent ?? false
        reads[id]?.requests[place] = nil
        // An end with no beginning heard is a request that no host answered, or the kit's word of
        // both at once.
        heard(request, place, RootedRun.said(by: end, at: place), at: now)
        guard case .took(place)? = roots.verdict(of: id) else {
            finish(at: now)
            return false
        }
        if reader == LiveReader.card, case .part = asked, isAbsent || end == .wrong {
            // The same read goes on with the whole file, which the next step asks for.
            hasNoPart = true
            heldFrom[file] = nil
            copyFrom[file] = nil
            roots.forget(id, isWhole: false)
            reads[id]?.isAbsent = false
            if roots.begin(id, file, at: now) == nil {
                return false
            }
        }
        drop(id, isWhole: RootedRun.isWhole(end))
        return told(ended(request.ask, end, isAbsent: isAbsent, at: now), request, file)
    }

    /// The end of a read, told to the run it is of.
    @discardableResult
    private mutating func ended(_ ask: LiveAsk, _ end: LiveEnd, isAbsent: Bool = false, at now: LiveMoment) -> Bool {
        if case .live(.day(let day)) = ask.source {
            return days.ended(day, ask, end, isAbsent: isAbsent, at: now)
        }
        if case .live(.opens) = ask.source {
            let stands = open.ended(ask, end, at: now)
            run.opens = open.word
            return stands
        }
        if case .live(let file) = ask.source, WeatherRun.files.contains(file) {
            return weather.ended(file, ask, end, isAbsent: isAbsent, at: now)
        }
        switch ask.source {
        case .live(.habits), .live(.standing):
            return pastRun.ended(ask, end, at: now)
        default:
            break
        }
        return run.ended(ask, end, at: now)
    }

    /// What a request's end says of its root, where its beginning was not heard.
    private static func said(by end: LiveEnd, at place: RootPlace) -> RootSaid {
        switch end {
        case .brought, .unchanged:
            return .file
        case .tooMany:
            return place == .first ? .own : .nothing
        case .failed, .wrong:
            return .nothing
        }
    }

    private static func isWhole(_ end: LiveEnd) -> Bool {
        switch end {
        case .brought, .unchanged:
            return true
        case .tooMany, .failed, .wrong:
            return false
        }
    }

    private mutating func told(_ stands: Bool, _ request: LiveRequest, _ file: LiveFile) -> Bool {
        if stands {
            heldFrom[file] = request.pair
            copyFrom[file] = nil
        }
        return stands
    }

    /// A root's answer to a read, and what is no longer wanted once it is known: the answer that
    /// is not the file, and the other root's.
    private mutating func heard(_ request: LiveRequest, _ place: RootPlace, _ said: RootSaid, at now: LiveMoment) {
        let id = request.ask.ticket
        roots.heard(id, place, said, at: now)
        switch roots.verdict(of: id) {
        case .took(let taken)?:
            stop(id, taken.other)
        case .neither?:
            stop(id, .first)
            stop(id, .second)
        case nil:
            if said == .nothing {
                stop(id, place)
            }
        }
    }

    private mutating func stop(_ id: Int, _ place: RootPlace) {
        if let request = reads[id]?.requests.removeValue(forKey: place) {
            stops.append(request)
        }
    }

    /// The reads neither root answered are over: the run hears that they failed.
    private mutating func finish(at now: LiveMoment) {
        for id in roots.ended where roots.verdict(of: id) == .neither {
            roots.forget(id, isWhole: false)
            guard let read = reads.removeValue(forKey: id) else {
                continue
            }
            stops += read.requests.values.sorted()
            ended(read.ask, LiveEnd.failed, at: now)
        }
    }

    // The step ----------------------------------------------------------------------------------

    /// What to do at `now`: the requests to make and to stop, what My School shows (its times on
    /// the phone's own clock, `zone`, the UTF-8 bytes of its zone's name), and when to look again.
    public mutating func step(at now: LiveMoment, zone: Data) -> RootedStep {
        letGo(at: now)
        var requests: [LiveRequest] = []
        if isReading {
            requests = asked(at: now)
            finish(at: now)
        }
        open.beside(run.closings)
        run.opens = open.word
        outside = weather.had(at: now)
        run.weather = outside
        past = pastRun.had
        run.past = past
        var step = run.step(at: now, zone: zone)
        if reader == LiveReader.app {
            weather.want(now: hasSchool || (seesCountry && opensPage), busHour: (hasSchool && step.model?.chance != nil) || pageHasChance)
            pastRun.want([(hasSchool ? step.model?.past : nil) ?? PastWants(), pagePast], at: now)
        }
        // A file the second root gave a moment ago is not asked for again: the read is over as it
        // begins, and the run looks once more.
        var plain: [LiveRequest] = []
        while !begin(step.asks + days.asks(at: now) + open.asks(at: now) + weather.asks(at: now) + pastRun.asks(at: now), &plain, at: now) {
            step = run.step(at: now, zone: zone)
        }
        requests += asked(at: now) + plain
        let stopped = stops
        stops = []
        // One stopped before it was ever made is not made.
        requests.removeAll { request in stopped.contains(request.id) }
        return RootedStep(requests: requests, stops: stopped, model: step.model, wake: wake(step.wake, at: now), opens: pastRun.opens())
    }

    /// Reads past their time limit, on either clock: the run gives each up at the same moment.
    private mutating func letGo(at now: LiveMoment) {
        for (id, read) in reads {
            let past = max(now.monotonic - read.began.monotonic, now.wall - read.began.wall)
            if past >= Int64(read.ask.seconds * 1000) {
                stops += read.requests.values.sorted()
                drop(id, isWhole: false)
            }
        }
    }

    /// A read is over, or the run gave it up.
    private mutating func drop(_ id: Int, isWhole: Bool) {
        reads[id] = nil
        roots.forget(id, isWhole: isWhole)
    }

    /// Starts the reads the run asks for: the live files', and `others`, the site's own files'. False
    /// where one was over at once.
    private mutating func begin(_ asks: [LiveAsk], _ others: inout [LiveRequest], at now: LiveMoment) -> Bool {
        var allOnWay = true
        for ask in asks {
            let file: LiveFile
            switch ask.source {
            case .live(let wanted):
                file = wanted
            case .files(let again):
                others.append(plain(ask, .files(again: again)))
                continue
            case .site(let name):
                others.append(plain(ask, .site(name)))
                continue
            }
            // The run gave up the read of this file it had on its way: there are never two of one file.
            for (id, read) in reads where read.file == file {
                stops += read.requests.values.sorted()
                drop(id, isWhole: false)
            }
            if let said = roots.begin(ask.ticket, file, isQuick: ask.isQuick, at: now) {
                ended(ask, said == .file ? LiveEnd.unchanged : LiveEnd.failed, at: now)
                allOnWay = false
            } else {
                reads[ask.ticket] = Rooted(ask: ask, file: file, began: now)
            }
        }
        return allOnWay
    }

    /// Whether anything is to be asked for: a school is shown, or the country's map, and the app is
    /// in front.
    private var isReading: Bool {
        return inFront && (hasSchool || seesCountry)
    }

    /// The requests the roots ask for now.
    private mutating func asked(at now: LiveMoment) -> [LiveRequest] {
        guard isReading else {
            return []
        }
        var requests: [LiveRequest] = []
        for one in roots.asks(at: now) {
            guard let read = reads[one.read] else {
                continue
            }
            guard let file = asked(one.file), let address = LiveAddress(file, at: one.root) else {
                roots.heard(one.read, one.place, .nothing, at: now)
                continue
            }
            made += 1
            let past = max(now.monotonic - read.began.monotonic, now.wall - read.began.wall, 0)
            requests.append(LiveRequest(
                id: made, source: .live(file, address), seconds: read.ask.seconds - Double(past) / 1000,
                sendsTag: !run.comesWhole(one.file) && (heldFrom[one.file] == one.pair || KeptRules.tagGoes(copyFrom[one.file], to: one.root)),
                ask: read.ask, place: one.place, pair: one.pair
            ))
            reads[one.read]?.requests[one.place] = made
        }
        return requests
    }

    /// A request for a file of the site itself, which has one address.
    private mutating func plain(_ ask: LiveAsk, _ source: LiveRequest.Source) -> LiveRequest {
        made += 1
        return LiveRequest(id: made, source: source, seconds: ask.seconds, sendsTag: false, ask: ask, place: nil, pair: nil)
    }

    /// How long until the next step: the run's, or the end of a root's wait where that is sooner.
    private func wake(_ own: Int64?, at now: LiveMoment) -> Int64? {
        guard let first = own else {
            return nil
        }
        let beside: [Int64?] = [roots.untilNext(at: now), days.untilNext(at: now), open.untilNext(at: now), weather.untilNext(at: now), pastRun.untilNext(at: now)]
        return max(1, beside.compactMap { $0 }.reduce(first, min))
    }
}
