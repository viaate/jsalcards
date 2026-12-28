// What the app's two maps are given: the Map tab's map view and the one behind My School and
// Call it, and what the live files put on both (SnowlightCore's MapLive). The root view makes
// the one feed (Shell/RootView.swift), beside the live school whose files it reads
// (Net/LiveSchool.swift).
//
// The live files are the live school's own reads: the feed asks for none of its own. What it
// reads itself is the site's: its list of files, and from it the schools' places (points.bin,
// 13 bytes a school), once a run and again when the live files come of another edition of the
// directory, for the lights and for every school's dot (Map/SchoolDots.swift); the school archive
// the map engine reads by that list's name. Neither is asked for
// before a school is shown or the country's map is, and a read that fails is tried again while the app is in front,
// each wait twice the last, from 5 seconds to 4 minutes.
//
// Beside the maps it serves what else is told of a school that is not the home school, since it holds the
// files that takes: the card of one tapped (Map/MapCards.swift), and every saved school's day and the page
// of any school (Schools/SchoolDays.swift). Their records are read by Net/SchoolRecords.swift, which it
// starts with itself. None of them says that nothing is on file before both live files have been read since
// the app was opened, or came back after long (SnowlightCore's FilesFromBefore). Where no read has brought a
// file yet, the phone's copy of it may tell them, by My School's own rules and with its age (KeptPages); the
// maps themselves draw only what was read.
//
// The work of 100,000 schools (reading their places, sorting out whose day it is, counting) is
// done off the main thread; the main thread is handed the finished model. It is made again
// when a file, the school or the phone's connection changes, and when the model itself says it
// is no longer true (a clock's 3:30 PM or midnight, the end of "Live"), or the phone's clock was set anew. The
// rows, a school's page and a card are made again at every step of the live school's, as My School is.
//
// The map behind the panels waits for nothing. It opens as the strip of map around one school, so it is
// made at once, without the archive that holds every school's dot and name for a closer look, and it stands at the
// school from the first page on: where that is, is kept with the school from the time it was picked
// (`expect`). Its lights and dots come when the files have, and the archive's own once the list says where it
// is, since a hand can move it to any place and a dot on it can be tapped: its style is then loaded again.
// On the open iPhone Duo the bundled outline of the country is what the app opens on, whatever the network
// does, and the feed starts with no school, behind Pick your school (Pick/CountryMap.swift). On every phone it
// does so too once Pick was put off: the Map tab's map is then the whole country's.
//
// The Map tab's is the whole map. It is made once the list says where the archive is, so that it loads its
// style once; after two seconds without it, and at once on the open Duo or with no school picked, it is made without it,
// and the style is loaded again when the archive's address comes. Its view is made when that tab is
// opened, and never for My School.
//
// The schools around the home school (SnowlightCore's Nearby) are counted here from the same lights, off
// the main thread, when the lights or the home school's page change.

import Combine
import Foundation
import SnowlightCore

@MainActor
final class MapFeed: ObservableObject {
    /// What the live files put on the map now.
    @Published private(set) var live: MapLive = MapLive.empty
    /// What the Map tab's map shows: the same, or tomorrow's chances over them, once those are made (`layer`).
    @Published private(set) var shown: MapLive = MapLive.empty
    /// Whether the roads and their names are drawn, on My School's map; chosen in the same menu.
    @Published var hasRoads = true
    /// Where My School's panel stands over its map.
    let stand = PanelStand()
    /// Whether the map behind the panels has been told of tomorrow's chances last.
    private var gives = MapLive.empty
    /// What a person has chosen in the menu of the Map tab's layers button; the closings at every start.
    @Published var layer = MapLayer.closings {
        didSet {
            if layer != oldValue {
                show()
            }
        }
    }
    private var overlaying: Task<Void, Never>?
    /// How long the schools' places may take, in seconds: 1.5 MB, which a phone slowed down by its plan needs more than
    /// the usual minute for. It would be cut off and begun again for ever (Pick/SchoolList.swift).
    private static let longest = 180.0
    /// The Map tab's map, and the one behind My School and Call it; nil until they can be made.
    @Published private(set) var tab: MapHost?
    @Published private(set) var panel: MapHost?
    /// The home school, whose place the map behind the panels has from the phone until the school's
    /// record brings it.
    @Published private(set) var expected: HomeSchool?
    /// The schools around the home school, for My School's card of them; nil for none to tell of.
    @Published private(set) var around: Nearby?
    /// The card a tap on either map opens.
    let cards = MapCards()
    /// The saved schools' days, and the page of any school.
    let days = SchoolDays()
    /// The records of the schools besides the home school.
    private let records = SchoolRecords()
    /// The pictures under the Home Screen's widget, and the saved schools they are of, home first.
    private let pictures = NightPictures()
    private var saved: [HomeSchool] = []
    private var dots = 3

    private var site: SiteFetcher?
    private var school: LiveSchool?
    private var hasStarted = false
    private var reading: Task<Void, Never>?
    /// Whether that task waits between two tries, with no read on its way.
    private var isResting = false
    private var making: Task<Void, Never>?
    private var counting: Task<Void, Never>?
    /// The page the schools around were last counted for.
    private var countedFor: MySchoolModel?
    /// Where the school archive is, once the site's list has said it.
    private var sources = MapSources(schools: nil, tiles: nil)
    /// The home school the map was last told of.
    private var standsFor: HomeSchool?
    /// When the model was last asked for, on the phone's two clocks.
    private var madeAt: LiveMoment?
    private var waking: Task<Void, Never>?

    private var points: SchoolPoints?
    private var closings: ClosingsFile?
    private var predictions: PredictionsFile?
    private var season: SeasonFile?
    private var record: SchoolRecord?
    private var online = true
    private var inFront = false
    /// Whether what the lights go by could not be read when it was last asked for, and whether the last try for the
    /// schools' places brought none: the map's own line says so where nothing is lit.
    private var isCut = false
    private var lacksPlaces = false
    /// What the phone's copies may say of a school, until this launch's reads have answered for them.
    private var kept: KeptPages?
    /// Whether the chances of the predictions file are over.
    private var chanceIsOver = false
    /// What the schools that said they are open have said.
    private var opens: OpensWord?
    /// What may be said of the files held.
    private var before = FilesFromBefore()
    private var said = Said(settled: false, nothing: false)
    private var saying: Task<Void, Never>?

    /// Whether the first reads of the live files have ended, and whether My School itself says that nothing
    /// is on file for the home school: then so may every other school's row, card and page.
    private struct Said: Equatable {
        let settled: Bool
        let nothing: Bool
    }

    /// The app has a school to show, or the country with none picked: from here
    /// on the maps are kept. The root view calls it on every launch but the picture tour's, and only
    /// then is anything read (rule map.host). `atOnce` makes the Map tab's map before the site's list is
    /// had, as the one behind the panels always is.
    func start(site: SiteFetcher, school: LiveSchool, atOnce: Bool) {
        guard !hasStarted else {
            return
        }
        hasStarted = true
        self.site = site
        self.school = school
        school.stepped = { [weak self] in
            // A step may be taken as a page is laid out, when nothing may be published: it is heard right after.
            Task { @MainActor [weak self] in
                self?.hear()
            }
        }
        school.had = { [weak self] one in
            self?.records.run.record(of: one)
        }
        serveCards()
        serveDays()
        records.start(site: site)
        records.front(inFront)
        pictures.front(inFront)
        if inFront {
            sayLater()
        }
        makePanel()
        if atOnce {
            makeTab()
        }
        hear()
        read()
    }

    /// The home school, and where the phone keeps that it stands: the map behind the panels goes there now,
    /// or with the next page that shows it, and does not wait for the school's record. Once for each time a
    /// school is made home, so that a place the record has told since is not taken back.
    func expect(_ school: HomeSchool?, at spot: MapPlace?) {
        guard school != standsFor else {
            return
        }
        standsFor = school
        // Another school: where a hand had moved the map is not of it.
        panel?.forgetMove()
        guard let school = school, let spot = spot, let panel = panel else {
            return
        }
        expected = school
        panel.expect(spot)
    }

    /// The saved schools, whose maps the Home Screen's widget may show, on a phone with this many dots a point.
    func saved(_ chosen: ChosenSchools, scale: CGFloat) {
        saved = chosen.listed
        dots = max(2, min(3, Int(scale.rounded())))
        picture()
    }

    /// Hands the pictures what they are drawn by.
    private func picture() {
        guard hasStarted else {
            return
        }
        pictures.see(saved.compactMap { records.run.record(of: $0) }, of: saved, points: points, scale: dots, online: online)
    }

    /// The scene is active or not; and on a screen with neither a school nor the country's map, as
    /// Pick on every phone but the open Duo, not.
    func front(_ now: Bool) {
        guard now != inFront else {
            return
        }
        inFront = now
        before.front(now, at: MapFeed.moment())
        guard hasStarted else {
            return
        }
        records.front(now)
        pictures.front(now)
        cards.front(now)
        saying?.cancel()
        saying = nil
        if now {
            days.renew()
            sayLater()
            // The clocks may have moved a day while the app was behind.
            make()
            read()
        } else {
            reading?.cancel()
            reading = nil
            waking?.cancel()
            waking = nil
            days.rest()
        }
    }

    /// A person taps "Try again" on a page whose data cannot be reached, which the live school has taken: the records
    /// of the other schools and the schools' places that are not had are asked for with its files.
    func again() {
        guard hasStarted, inFront else {
            return
        }
        records.again()
        readAgain()
    }

    /// The places are read now where they wait for their next try; a read on its way goes on.
    private func readAgain() {
        if isResting {
            reading?.cancel()
            reading = nil
        }
        read(again: true)
    }

    // What is heard -----------------------------------------------------------------------

    private func hear() {
        guard let school = school else {
            return
        }
        var changed = false
        // The site answers again after a while in which it did not.
        let isBack = (closings == nil && school.closings != nil) || (isCut && !school.isCut)
        if closings != school.closings {
            closings = school.closings
            changed = true
        }
        if predictions != school.predictions {
            predictions = school.predictions
            changed = true
        }
        if record != school.record {
            record = school.record
            changed = true
        }
        if online != school.online {
            online = school.online
            changed = true
            if online {
                records.online()
                cards.online()
                lacksPlaces = false
                // Back online: what was not had is read now, not at the next try.
                reading?.cancel()
                reading = nil
                read()
            }
        }
        if isCut != school.isCut {
            isCut = school.isCut
            changed = true
        }
        let said = self.toSay()
        if said.settled != self.said.settled || kept != school.keptPages {
            // The line over a map with nothing on it goes by them.
            changed = true
        }
        let isNew: Bool = changed || said != self.said || season != school.season || kept != school.keptPages || chanceIsOver != school.chanceIsOver
            || opens != school.opens
        if isNew {
            self.said = said
            chanceIsOver = school.chanceIsOver
            opens = school.opens
            kept = school.keptPages
            season = school.season
            before.hold(closings: closings, predictions: predictions)
            records.hear(closings: closings, predictions: predictions, home: record)
            picture()
        }
        if isNew || inFront {
            // At every step, as My School is made at every one: a wait for a time of day counts on the clock
            // that only moves forward, and with the phone's clock set anew it would end too late.
            cards.renew(over: live)
            days.renew()
        }
        if school.model != countedFor {
            count()
        }
        guard changed else {
            if inFront, let then = madeAt, MapFeed.moment().isSetAnew(since: then) {
                // The same for the lights, which cost too much to make at every step.
                make()
            }
            return
        }
        make()
        if points == nil, isBack, isResting {
            // The places are not left to a try that may be minutes away.
            readAgain()
        }
        if points != nil && wantsPlaces {
            // The live files are of another edition of the directory: its places are read. Those
            // held light nothing for these files (mapLive) until then.
            read(again: true)
        }
    }

    /// Whether the schools' places are still to be read: none are had, or the live files are of
    /// another edition of the directory than theirs.
    private var wantsPlaces: Bool {
        guard let held = points else {
            return true
        }
        guard let file = closings else {
            return false
        }
        return !held.areFor(file)
    }

    // The site's files --------------------------------------------------------------------

    /// Reads what is not had yet, in tries that grow apart, while the app is in front; `again`
    /// for the list as the site serves it now, whatever list is kept.
    private func read(again: Bool = false) {
        guard site != nil, inFront, wantsPlaces || tab == nil, reading == nil else {
            return
        }
        reading = Task { [weak self] in
            await self?.readOn(again: again)
            if !Task.isCancelled {
                self?.reading = nil
            }
        }
        if tab == nil {
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(2))
                self?.makeTab()
            }
        }
    }

    private func readOn(again first: Bool) async {
        var wait: Double = 5
        var again = first
        isResting = false
        while !Task.isCancelled {
            if await readOnce(again: again) || Task.isCancelled {
                return
            }
            if wantsPlaces && !lacksPlaces {
                lacksPlaces = true
                make()
            }
            again = true
            isResting = true
            try? await Task.sleep(for: .seconds(wait))
            guard !Task.isCancelled else {
                return
            }
            isResting = false
            wait = min(wait * 2, 240)
        }
    }

    /// One try: true when the places are had, and are the live files' own. While the list still
    /// names those held, only the list is read again, not the places.
    private func readOnce(again: Bool) async -> Bool {
        guard let site = site, let files = await site.files(again: again) else {
            return false
        }
        give(MapSources(schools: files.schoolTiles?.address.absoluteString, tiles: nil))
        if let held = points, held.areFor(files) {
            return !wantsPlaces
        }
        guard let name = files.points, let data = await site.read(name, within: MapFeed.longest) else {
            return false
        }
        let task = Task<SchoolPoints?, Never>.detached(priority: .userInitiated) {
            SchoolPoints.decode(data, of: files)
        }
        guard let read = await task.value else {
            return false
        }
        points = read
        tab?.know(read)
        panel?.know(read)
        school?.know(read)
        lacksPlaces = false
        picture()
        make()
        return !wantsPlaces
    }

    /// The archive's address: the Map tab's map is made with it, or is given it, and so is the one behind
    /// the panels.
    private func give(_ found: MapSources) {
        sources = found
        makeTab()
        tab?.use(found)
        panel?.use(found)
    }

    /// Makes the Map tab's map, once.
    private func makeTab() {
        guard tab == nil else {
            return
        }
        let host = MapHost(sources: sources, place: MapHost.Place.tab)
        host.show(shown)
        if let points = points {
            host.know(points)
        }
        host.tapped = { [weak self] spot, zoom, model in
            self?.tap(at: spot, zoom: zoom, model: model, on: MapHost.Place.tab)
        }
        tab = host
    }

    /// Makes the one behind the panels, once.
    private func makePanel() {
        guard panel == nil else {
            return
        }
        let host = MapHost(sources: sources, place: MapHost.Place.panel)
        host.show(live)
        gives = live
        if let points = points {
            host.know(points)
        }
        host.tapped = { [weak self] spot, zoom, model in
            self?.tap(at: spot, zoom: zoom, model: model, on: MapHost.Place.panel)
        }
        stand.changed = { [weak self] in
            self?.handOver()
        }
        cards.watch(host)
        panel = host
    }

    // A tap -------------------------------------------------------------------------------

    /// A tap on one of the maps: the one school it means opens its card, and one that could mean several
    /// zooms the map in. Where the map stands at the home school, behind a panel, that one opens none:
    /// its marker is drawn there, over its page's own map. On the whole country, behind Search, its light
    /// opens its card as any other's.
    private func tap(at spot: MapPlace, zoom: Double, model: MapModel, on page: MapHost.Place) {
        guard let map = page == MapHost.Place.tab ? tab : panel else {
            return
        }
        let atSchool: Bool = page == MapHost.Place.panel && map.skipsHome
        let tapped = page == MapHost.Place.tab ? shown : gives
        cards.take(tapped.tap(at: spot, zoom: zoom, among: points, on: model, skipsHome: atSchool), on: page, of: map)
    }

    /// What the open card asks for: the files now had, a school's record, and its ring on the map.
    private func serveCards() {
        cards.input = { [weak self] in
            self?.files().forRows
        }
        cards.read = { [weak self] school, again in
            await self?.records.record(of: school, again: again)
        }
        cards.ring = { [weak self] page, place in
            (page == MapHost.Place.tab ? self?.tab : self?.panel)?.ring(place)
        }
    }

    /// What the saved schools' rows and a school's page ask for: the same files, the records, and their
    /// reads.
    private func serveDays() {
        days.files = { [weak self] in
            self?.files()
        }
        days.known = { [weak self] in
            self?.records.run ?? RecordRun()
        }
        days.want = { [weak self] schools, saved in
            self?.records.want(schools, saved: saved)
        }
        days.lookAgain = { [weak self] school in
            self?.records.lookAgain(for: school)
        }
        days.hasChance = { [weak self] now in
            self?.school?.chance(onPage: now)
        }
        days.wantsPast = { [weak self] wants in
            self?.school?.past(onPage: wants)
        }
        days.told = { [weak self] school in
            self?.records.told(school)
        }
        records.changed = { [weak self] in
            self?.days.renew()
            self?.picture()
        }
        // The saved schools' records are kept on the phone by the live school's one keeper.
        records.openCopy = { [weak self] one in
            self?.school?.keptRecord(of: one) ?? Task<KeptBrought?, Never> { nil }
        }
        records.keepCopy = { [weak self] copy in
            self?.school?.keep(copy)
        }
        records.eraseCopy = { [weak self] one in
            self?.school?.erase(one)
        }
        // What was asked for before there was anyone to ask.
        days.ask()
    }

    /// Whether the first reads have ended is the live school's own word, since My School may be told from the
    /// phone's copies before they have. With no school picked, none says that nothing is on file.
    private func toSay() -> Said {
        guard let reads = school else {
            return Said(settled: false, nothing: false)
        }
        guard case .nothing? = reads.model?.lead else {
            return Said(settled: reads.filesSettled, nothing: false)
        }
        return Said(settled: reads.filesSettled, nothing: true)
    }

    private func files() -> SchoolPageInput {
        let said: Said = toSay()
        var files = MapCardInput(
            closings: closings,
            predictions: predictions,
            zone: DeviceClock.zone(),
            now: DeviceClock.wall(),
            settled: said.settled,
            saysNothing: said.nothing || before.saysNothing(isFromBefore: school?.isFromBefore ?? false, at: MapFeed.moment()),
            kept: kept,
            forward: DeviceClock.forward(),
            chanceIsOver: chanceIsOver
        )
        files.opens = opens
        files.weather = school?.outside ?? OutsideWeather()
        files.past = school?.past ?? PastFiles()
        return SchoolPageInput(
            files: files,
            season: season,
            online: online,
            heldMs: school?.closingsHeldMs ?? 0,
            isTrying: records.run.isTrying || (school?.isTrying ?? false)
        )
    }

    /// Opened, or back after long: the moment what is held may say that nothing is on file, should no newer
    /// file come.
    private func sayLater() {
        let left: Int64 = before.untilSaid(at: MapFeed.moment())
        guard left > 0 else {
            return
        }
        saying = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(left))
            } catch {
                return
            }
            if let live = self?.live {
                self?.cards.renew(over: live)
            }
            self?.days.renew()
        }
    }

    /// The moment, on the phone's two clocks.
    private static func moment() -> LiveMoment {
        LiveMoment(wall: DeviceClock.wall(), monotonic: DeviceClock.forward())
    }

    // The model ---------------------------------------------------------------------------

    /// Makes the model again, off the main thread; a newer asking takes the older one's place.
    private func make() {
        madeAt = MapFeed.moment()
        let input = self.input(predictions)
        making?.cancel()
        making = Task { [weak self] in
            let task = Task<MapLive, Never>.detached(priority: .userInitiated) {
                mapLive(input)
            }
            let made = await task.value
            if !Task.isCancelled {
                self?.take(made)
            }
        }
    }

    /// What the maps are made of now.
    private func input(_ predictions: PredictionsFile?) -> MapLiveInput {
        MapLiveInput(
            closings: closings,
            predictions: predictions,
            points: points,
            record: record,
            zone: DeviceClock.zone(),
            now: DeviceClock.wall(),
            online: online,
            heldMs: school?.closingsHeldMs ?? 0,
            settled: toSay().settled,
            isCut: isCut || lacksPlaces
        )
    }

    /// The Map tab's map: the closings' at once, tomorrow's chances once they are made of the same files, off the main
    /// thread. The map behind the panels always has the closings.
    private func show() {
        overlaying?.cancel()
        guard layer == MapLayer.chance else {
            put(live)
            return
        }
        let input = self.input(chanceIsOver ? nil : predictions)
        let live = self.live
        overlaying = Task { [weak self] in
            let task = Task<MapLive, Never>.detached(priority: .userInitiated) {
                mapChance(input, over: live)
            }
            let made = await task.value
            if !Task.isCancelled {
                self?.put(made)
            }
        }
    }

    private func put(_ made: MapLive) {
        if made != shown {
            shown = made
            tab?.show(made)
        }
        handOver()
    }

    /// What the map behind the panels shows: what the menu of its layers says where My School has more of it in sight than the
    /// strip over the page, and the closings everywhere else.
    private func handOver() {
        let next: MapLive = stand.showsMap && layer == MapLayer.chance ? shown : live
        if next != gives {
            gives = next
            panel?.show(next)
        }
    }

    /// Counts the schools around the home school, for its page as it is now.
    private func count() {
        let model: MySchoolModel? = school?.model
        countedFor = model
        counting?.cancel()
        guard let page = model else {
            around = nil
            return
        }
        let lights = live
        counting = Task { [weak self] in
            let task = Task<Nearby?, Never>.detached(priority: .userInitiated) {
                nearby(lights, under: page)
            }
            let found = await task.value
            if !Task.isCancelled, let feed = self, found != feed.around {
                feed.around = found
            }
        }
    }

    private func take(_ made: MapLive) {
        if made != live {
            live = made
            count()
        }
        show()
        cards.renew(over: made)
        if expected != nil && made.school != nil && school?.record != nil {
            // Its record is here: the place is the record's from now on. Left standing, it would say
            // the map is at this school when it is made the home school again after another.
            expected = nil
        }
        waking?.cancel()
        waking = nil
        guard inFront, let next = made.nextChange else {
            return
        }
        let wait = max(next - DeviceClock.wall(), 1)
        waking = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(wait))
            } catch {
                return
            }
            self?.make()
        }
    }
}
