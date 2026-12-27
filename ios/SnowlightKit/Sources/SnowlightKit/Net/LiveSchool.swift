// My School, live (route-to-phone step 11, R36): the loop that does what SnowlightCore's run of
// the reads says (State/RootedRun.swift: State/LiveRun.swift over the two live roots of
// State/LiveRoots.swift), and nothing of its own. At each step it makes the requests the run asks
// for, stops those it no longer wants, shows the model it gives and sleeps until it says to look
// again; the beginning and the end of each answer, each change of school, each time the app comes
// to the front or leaves it and each change of the phone's network is handed to the run and is the
// next step.
//
// The files are read by Net/LiveFetcher.swift (the four live ones) and Net/SiteFetcher.swift
// (the site's own), and turned from bytes into checked files off the main thread; the screens
// get only what SnowlightCore made of them. The tag of each live file held is kept here, and goes
// back with the next read of that file. What the reads bring is kept on the phone too, with its tag, and
// read from it as the first school is shown (Net/KeptFiles.swift, lead ruling R39).
//
// A widget has one of its own too, for as long as it takes to read (ios/Widget/WidgetReads.swift), and so has each
// school a card in Messages is of, for as long as the card is on the screen (ios/Card/CardReads.swift).
//
// This is the one caller of the live fetcher (tools/check-ios.mjs, rule net.caller), and the
// root view makes the one LiveSchool: with no school chosen, and on every launch of the picture
// tour or a UI test, it is shown none and makes no request (LR-17); but for the map of the country, which
// has its lights before a school is picked, behind Pick on the open iPhone Duo and once Pick was put off
// (`country`, R36f).

import Combine
import Foundation
import SnowlightCore

@MainActor
final class LiveSchool: ObservableObject {
    /// What My School shows; nil only with no school.
    @Published private(set) var model: MySchoolModel?
    /// The newest live files taken, for the map and the game; nil before each is first read.
    @Published private(set) var closings: ClosingsFile?
    @Published private(set) var predictions: PredictionsFile?
    @Published private(set) var season: SeasonFile?
    /// What is known of the days the game asked for (`want`).
    @Published private(set) var days = DayWords()
    /// What the schools that said they are open have said, for the rows, cards and pages of the other schools.
    @Published private(set) var opens: OpensWord?
    /// The weather outside every school, for the other schools' rows and pages.
    @Published private(set) var outside = OutsideWeather()
    /// What is known of the past, for the pages of the other schools.
    @Published private(set) var past = PastFiles()
    /// The record of the school shown; nil until it is read.
    @Published private(set) var record: SchoolRecord?
    /// What the site's directory says of the saved schools: that it does not have the one shown, or
    /// that it has one it had lost. The root view hands it to the saved schools
    /// (Shell/SchoolStore.swift).
    @Published private(set) var directory = DirectoryWord()

    /// Whether this launch's first reads of the closings and predictions files have ended: what the other schools'
    /// rows, cards and pages go by. What leads `model` does not say so, since a page may be told from the
    /// phone's copies before they have.
    @Published private(set) var filesSettled: Bool = false
    /// Whether they have and the school shown waits for nothing else: what the game goes by.
    @Published private(set) var settled: Bool = false

    /// What the phone's copies may say of any school (SnowlightCore's KeptPages), for the other schools' rows,
    /// cards and pages; nil where this launch's reads have answered for them.
    @Published private(set) var keptPages: KeptPages?

    /// Whether the chances of `predictions` are over, by the run's own count.
    @Published private(set) var chanceIsOver: Bool = false

    /// Whether what the map lights by could not be read when it was last asked for, for the map's own line.
    @Published private(set) var isCut: Bool = false

    /// Whether the phone is online, for the map's own update line.
    @Published private(set) var online: Bool = true

    /// What a widget would say of the school shown, by what has been read; nil before the first reads have ended.
    /// Told only where somebody is to hear it (`tellsWidgets`).
    @Published private(set) var glance: Glance?
    var tellsWidgets = false

    /// Called at the end of each step, also one that changed nothing the screens are handed: whatever is told by
    /// the clock is then told anew, as `model` was in it (Map/MapFeed.swift).
    var stepped: (() -> Void)?
    /// The record the app has of a school from elsewhere this launch, for one just made the home school.
    var had: ((HomeSchool) -> SchoolRecord?)?

    private let site: SiteFetcher
    private let live = LiveFetcher()
    private var run: RootedRun
    /// The tag of each live file held, and of each the phone has a copy of.
    private var tags: [LiveFile: LiveFetcher.Tag] = [:]
    /// The requests on their way, by the run's number for each.
    private var onWay: [Int: Task<Void, Never>] = [:]
    /// The sleep until the next step.
    private var sleeping: Task<Void, Never>?
    /// The copies the phone keeps: read for a school chosen or the country's map with none, and written of what the
    /// reads bring, and the other saved schools' records.
    private let phone: KeptFiles
    /// The school last shown, and whether the live files kept have been read from the phone, once a run.
    private var shown: HomeSchool?
    private var hasOpened = false
    /// The watch of the phone's network, from the first school on.
    private var watching: Task<Void, Never>?

    /// A widget makes one of these for each of its readings: the look at the network ends with it.
    deinit {
        watching?.cancel()
    }

    /// A widget (ios/Widget) and a card in Messages (ios/Card) read the small files alone, the school's own part of the
    /// chances in the place of the country's. A widget keeps its copies in the folder shared with the app.
    init(site: SiteFetcher, for reader: LiveReader = LiveReader.app) {
        self.site = site
        run = RootedRun(for: reader)
        phone = KeptFiles(in: reader == LiveReader.widget ? KeptFiles.Place.shared : KeptFiles.Place.own)
    }

    /// A widget's faces from now on, by what is had, over the schools around it.
    func glances(on ground: NightGround?) -> GlancePlan {
        run.glances(of: shown, on: ground, online: online, at: LiveSchool.moment(), zone: DeviceClock.zone())
    }

    /// Waits until the copies of what was read are kept.
    func finished() async {
        await phone.finished()
    }

    /// The school to show; nil for none, and then nothing is read.
    func show(_ school: HomeSchool?) {
        run.show(school)
        if let next = school {
            watchNetwork()
            if next != shown {
                if let record = had?(next) {
                    run.handed(record)
                }
                open([KeptItem.record(next)])
                openFiles()
            }
        }
        shown = school
        look()
    }

    /// The schools now saved: the copy of any other's record is deleted.
    func saved(_ schools: [HomeSchool]) {
        phone.keepOnly(schools)
    }

    // The other saved schools' records, for the one reader of them (Net/SchoolRecords.swift), which the map
    // feed hands these three.

    func keptRecord(of school: HomeSchool) -> Task<KeptBrought?, Never> {
        phone.read(KeptItem.record(school))
    }

    func keep(_ copy: KeptCopy) {
        phone.write(copy)
    }

    func erase(_ school: HomeSchool) {
        phone.erase(KeptItem.record(school))
    }

    /// Whether what is held is still of before a long time away, as at the last step.
    var isFromBefore: Bool {
        run.isFromBefore
    }

    /// How long the closings file held has been held, in milliseconds, as My School's update line counts it.
    var closingsHeldMs: Int64 {
        run.closingsHeld(at: LiveSchool.moment())
    }

    /// Whether a try a person asked for is on its way, as at the last step.
    var isTrying: Bool {
        run.isTrying
    }

    /// A person asks for what is not had: it is read at once. False where that asks for nothing, as while the last
    /// such try goes on.
    @discardableResult
    func again() -> Bool {
        guard run.again(at: LiveSchool.moment()) else {
            return false
        }
        look()
        return true
    }

    /// Reads the live files the phone kept, once a run.
    private func openFiles() {
        if !hasOpened {
            hasOpened = true
            open(run.copies)
        }
    }

    /// Reads copies the phone kept; what each brings is a step of its own.
    private func open(_ items: [KeptItem]) {
        run.opens(items, at: LiveSchool.moment())
        read(items)
    }

    private func read(_ items: [KeptItem]) {
        for item in items {
            let reading: Task<KeptBrought?, Never> = phone.read(item)
            Task { [weak self] in
                let brought: KeptBrought? = await reading.value
                self?.opened(item, brought)
            }
        }
    }

    private func opened(_ item: KeptItem, _ brought: KeptBrought?) {
        let isTaken: Bool = run.opened(item, brought, at: LiveSchool.moment())
        if isTaken, case .live(let file) = item {
            tags[file] = brought.flatMap { LiveFetcher.Tag(copy: $0) }
        }
        look()
    }

    /// The saved schools the directory had lost: each is looked for once in the next one read. Said
    /// before the school to show, which takes the next step.
    func seek(_ lost: [HomeSchool]) {
        run.look(for: lost)
    }

    /// Whether the map of the whole country is seen with no school to show, behind Pick on the open
    /// iPhone Duo or once Pick was put off: the two live files it draws are then read, and nothing of a school;
    /// with a school's page open over it (`page`), the season file too.
    func country(_ seen: Bool, page: Bool) {
        run.country(seen, page: page)
        if seen {
            watchNetwork()
            openFiles()
        }
        look()
    }

    /// The days a pick of the game waits for: the file of each is read, and of no other.
    func want(_ wanted: [LiveDay]) {
        if run.want(wanted, at: LiveSchool.moment()) {
            look()
        }
    }

    /// Whether the open page of a school shows a chance: the temperature at its bus hour is then read.
    func chance(onPage now: Bool) {
        if run.chance(onPage: now) {
            look()
        }
    }

    /// What the open page of a school has a use for of what is known of the past: its files are then read.
    func past(onPage wants: PastWants) {
        if run.past(onPage: wants) {
            look()
        }
    }

    /// Which school is whose, as the map has read it: a day of floods next door has no joke beside it.
    func know(_ points: SchoolPoints) {
        if run.know(points) {
            look()
        }
    }

    /// The scene is active or not: files are read only while it is.
    func front(_ inFront: Bool) {
        run.front(inFront)
        look()
    }

    /// One step of the run.
    private func look() {
        defer {
            stepped?()
        }
        let step: RootedStep = run.step(at: LiveSchool.moment(), zone: DeviceClock.zone())
        hand(step.model)
        for number in step.stops {
            onWay.removeValue(forKey: number)?.cancel()
        }
        for request in step.requests {
            start(request)
        }
        read(step.opens)
        sleeping?.cancel()
        sleeping = nil
        guard let wake = step.wake else {
            return
        }
        sleeping = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(wake))
            } catch {
                return
            }
            self?.look()
        }
    }

    /// Hands the screens what changed, and only that.
    private func hand(_ next: MySchoolModel?) {
        if model != next {
            model = next
        }
        if closings != run.closings {
            closings = run.closings
        }
        if predictions != run.predictions {
            predictions = run.predictions
        }
        if season != run.season {
            season = run.season
        }
        if days != run.dayWords {
            days = run.dayWords
        }
        if opens != run.opens {
            opens = run.opens
        }
        if outside != run.outside {
            outside = run.outside
        }
        if past != run.past {
            past = run.past
        }
        if record != run.record {
            record = run.record
        }
        if filesSettled != run.filesSettled {
            filesSettled = run.filesSettled
        }
        if settled != run.settled {
            settled = run.settled
        }
        if chanceIsOver != run.chanceIsOver {
            chanceIsOver = run.chanceIsOver
        }
        if isCut != run.isCut {
            isCut = run.isCut
        }
        if keptPages != run.keptPages {
            keptPages = run.keptPages
        }
        let told: Glance? = tellsWidgets && run.filesSettled && shown != nil
            ? run.glance(of: shown, online: online, at: LiveSchool.moment(), zone: DeviceClock.zone()) : nil
        if glance != told {
            glance = told
        }
        if directory != run.directory {
            directory = run.directory
            if let lost = directory.lost {
                phone.erase(KeptItem.record(lost))
            }
        }
    }

    /// Makes a request: the beginning of its answer, where that decides something, and its end are
    /// each the next step.
    private func start(_ request: LiveRequest) {
        let site: SiteFetcher = self.site
        let live: LiveFetcher = self.live
        var held: LiveFetcher.Tag?
        if request.sendsTag, case .live(let file, _) = request.source {
            held = tags[file]
        }
        let tag = held
        onWay[request.id] = Task { [weak self] in
            guard case .live(_, let address) = request.source else {
                let answer: Answer = await LiveSchool.answer(to: request, site: site)
                self?.ended(request, answer)
                return
            }
            for await part in await live.read(address, within: request.seconds, tag: tag) {
                switch part {
                case .begun(let head):
                    self?.begun(request, head)
                case .ended(let read):
                    let answer: Answer = await LiveSchool.answer(read, to: request)
                    self?.ended(request, answer)
                }
            }
        }
    }

    private func begun(_ request: LiveRequest, _ head: LiveHead) {
        guard onWay[request.id] != nil else {
            return
        }
        if run.answered(request, head, at: LiveSchool.moment()) {
            look()
        }
    }

    private func ended(_ request: LiveRequest, _ answer: Answer) {
        // One that was stopped meanwhile is no answer.
        guard onWay.removeValue(forKey: request.id) != nil else {
            return
        }
        let stands: Bool = run.ended(request, answer.end, at: LiveSchool.moment())
        if stands, case .live(let file, _) = request.source {
            tags[file] = answer.tag
        }
        if let body = answer.body,
           let copy = LiveFetcher.copy(of: body, tag: answer.tag, from: request, by: run, at: LiveSchool.moment()) {
            phone.write(copy)
        }
        look()
    }

    private func watchNetwork() {
        guard watching == nil else {
            return
        }
        watching = Task { [weak self] in
            for await word in PhoneOnline.changes() {
                self?.heard(word)
            }
        }
    }

    private func heard(_ word: PhoneOnline.Word) {
        run.saves(word.isSaving)
        run.online(word.isOnline)
        if online != word.isOnline {
            online = word.isOnline
        }
        look()
    }

    // The reads, off the main thread ------------------------------------------------------------

    /// How a read ended, and the tag the host gave the file it sent.
    private struct Answer: Sendable {
        let end: LiveEnd
        let tag: LiveFetcher.Tag?
        /// The bytes the host sent, to keep where they are taken.
        var body: Data?
    }

    /// What a read of a live file came to, its bytes read and checked.
    private nonisolated static func answer(_ read: LiveFetcher.Answer, to request: LiveRequest) async -> Answer {
        switch read {
        case .file(let data, let given):
            return Answer(end: await LiveSchool.decoded(data, for: request), tag: given, body: data)
        case .unchanged:
            return Answer(end: LiveEnd.unchanged, tag: nil)
        case .tooMany:
            return Answer(end: LiveEnd.tooMany, tag: nil)
        case .failed:
            return Answer(end: LiveEnd.failed, tag: nil)
        }
    }

    /// A read of the site's own files (a live file's is the fetcher's, above).
    private nonisolated static func answer(to request: LiveRequest, site: SiteFetcher) async -> Answer {
        switch request.source {
        case .live:
            return Answer(end: LiveEnd.failed, tag: nil)
        case .files(let again):
            guard let files = await site.files(again: again) else {
                return Answer(end: LiveEnd.failed, tag: nil)
            }
            return Answer(end: LiveEnd.brought(LiveBrought(files)), tag: nil)
        case .site(let name):
            guard let data = await site.read(name, within: request.seconds) else {
                return Answer(end: LiveEnd.failed, tag: nil)
            }
            return Answer(end: await LiveSchool.decoded(data, for: request), tag: nil, body: data)
        }
    }

    /// A read's bytes read and checked, in a task of its own, never on the main thread.
    private nonisolated static func decoded(_ data: Data, for request: LiveRequest) async -> LiveEnd {
        let task = Task<LiveEnd, Never>.detached(priority: .userInitiated) {
            request.end(of: data)
        }
        return await task.value
    }

    /// The moment, on the phone's two clocks.
    private static func moment() -> LiveMoment {
        LiveMoment(wall: DeviceClock.wall(), monotonic: DeviceClock.forward())
    }
}
