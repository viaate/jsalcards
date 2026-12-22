// What the app's two maps are given: the Map tab's map view and the one behind My School and
// Call it, and what the live files put on both (SnowlightCore's MapLive). The root view makes
// the one feed (Shell/RootView.swift), beside the live school whose files it reads
// (Net/LiveSchool.swift).
//
// The live files are the live school's own reads: the feed asks for none of its own. What it
// reads itself is the site's: its list of files, and from it the schools' places (points.bin,
// 13 bytes a school), once a run and again when the live files come of another edition of the
// directory; the school archive the map engine reads by that list's name. Neither is asked for
// before a school is shown, and a read that fails is tried again while the app is in front,
// each wait twice the last, from 5 seconds to 4 minutes.
//
// The work of 100,000 schools (reading their places, sorting out whose day it is, counting) is
// done off the main thread; the main thread is handed the finished model. It is made again
// when a file, the school or the phone's connection changes, and when the model itself says it
// is no longer true (a clock's 3:30 PM or midnight, the end of "Live").
//
// The two map views are made once the list says where the school archive is, so that the map
// loads its style once; after two seconds without it they are made with no school dots, and
// the style is loaded again when it comes. On the open iPhone Duo, where the map is most of what is
// seen, they are made at once, so the bundled outline of the country is what the app opens on there,
// whatever the network does; and the feed starts with no school, behind Pick your school
// (Pick/CountryMap.swift). Only the view behind the panels is then shown; the Map tab's is made when
// that tab is.

import Combine
import Foundation
import SnowlightCore

@MainActor
final class MapFeed: ObservableObject {
    /// What the live files put on the map now.
    @Published private(set) var live: MapLive = MapLive.empty
    /// The Map tab's map, and the one behind My School and Call it; nil until they can be made.
    @Published private(set) var tab: MapHost?
    @Published private(set) var panel: MapHost?
    /// The school just picked over the country's map, whose place the map behind the panels has
    /// from its row until the school's record brings it.
    @Published private(set) var expected: HomeSchool?
    /// The card a tap on either map opens.
    let cards = MapCards()

    private var site: SiteFetcher?
    private var school: LiveSchool?
    private var hears: AnyCancellable?
    private var reading: Task<Void, Never>?
    private var making: Task<Void, Never>?
    private var waking: Task<Void, Never>?

    private var points: SchoolPoints?
    /// The details' index, by which the school tapped is found; read at the first tap.
    private var shards: SchoolShards?
    private var closings: ClosingsFile?
    private var predictions: PredictionsFile?
    private var record: SchoolRecord?
    private var online = true
    private var inFront = false
    /// When the app took the closings file it holds, on the clock that only moves forward.
    private var heldSince: Int64 = 0

    /// The app has a school to show, or on the open iPhone Duo the country behind Pick: from here
    /// on the maps are kept. The root view calls it on every launch but the picture tour's, and only
    /// then is anything read (rule map.host). `atOnce` makes the maps before the site's list is had.
    func start(site: SiteFetcher, school: LiveSchool, atOnce: Bool) {
        guard hears == nil else {
            return
        }
        self.site = site
        self.school = school
        hears = school.objectWillChange.sink { [weak self] _ in
            // It is about to change: what it then holds is read once it has.
            Task { @MainActor [weak self] in
                self?.hear()
            }
        }
        serveCards()
        if atOnce {
            makeMaps(nil)
        }
        hear()
        read()
    }

    /// A school was picked on a row that knows its place, with the country's map behind it: the map
    /// goes there with the next page, and does not wait for the school's record.
    func expect(_ row: PickRow) {
        guard let spot = row.spot, let panel = panel else {
            return
        }
        expected = row.school
        panel.expect(spot)
    }

    /// The scene is active or not; and on a screen with neither a school nor the country's map, as
    /// Pick on every phone but the open Duo, not.
    func front(_ now: Bool) {
        guard now != inFront else {
            return
        }
        inFront = now
        guard hears != nil else {
            return
        }
        cards.front(now)
        if now {
            // The clocks may have moved a day while the app was behind.
            make()
            read()
        } else {
            reading?.cancel()
            reading = nil
            waking?.cancel()
            waking = nil
        }
    }

    // What is heard -----------------------------------------------------------------------

    private func hear() {
        guard let school = school else {
            return
        }
        var changed = false
        if closings != school.closings {
            closings = school.closings
            heldSince = DeviceClock.forward()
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
                // Back online: what was not had is read now, not at the next try.
                reading?.cancel()
                reading = nil
                read()
            }
        }
        guard changed else {
            return
        }
        make()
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
                self?.makeMaps(nil)
            }
        }
    }

    private func readOn(again first: Bool) async {
        var wait: Double = 5
        var again = first
        while !Task.isCancelled {
            if await readOnce(again: again) || Task.isCancelled {
                return
            }
            again = true
            try? await Task.sleep(for: .seconds(wait))
            wait = min(wait * 2, 240)
        }
    }

    /// One try: true when the places are had, and are the live files' own. While the list still
    /// names those held, only the list is read again, not the places.
    private func readOnce(again: Bool) async -> Bool {
        guard let site = site, let files = await site.files(again: again) else {
            return false
        }
        makeMaps(files)
        if let held = points, held.areFor(files) {
            return !wantsPlaces
        }
        guard let name = files.points, let data = await site.read(name) else {
            return false
        }
        let task = Task<SchoolPoints?, Never>.detached(priority: .userInitiated) {
            SchoolPoints.decode(data, of: files)
        }
        guard let read = await task.value else {
            return false
        }
        points = read
        make()
        return !wantsPlaces
    }

    /// Makes the two map views, the first time; after that, gives them the archive's address.
    private func makeMaps(_ files: SiteFiles?) {
        let sources = MapSources(schools: files?.schoolTiles?.address.absoluteString, tiles: nil)
        if let tab = tab, let panel = panel {
            if files != nil {
                tab.use(sources)
                panel.use(sources)
            }
            return
        }
        let forTab = MapHost(sources: sources, place: MapHost.Place.tab)
        let behind = MapHost(sources: sources, place: MapHost.Place.panel)
        forTab.show(live)
        behind.show(live)
        forTab.tapped = { [weak self] spot, zoom, model in
            self?.tap(at: spot, zoom: zoom, model: model, on: MapHost.Place.tab)
        }
        behind.tapped = { [weak self] spot, zoom, model in
            self?.tap(at: spot, zoom: zoom, model: model, on: MapHost.Place.panel)
        }
        cards.watch(behind)
        tab = forTab
        panel = behind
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
        let atSchool: Bool = page == MapHost.Place.panel && map.isAtSchool
        cards.take(live.tap(at: spot, zoom: zoom, among: points, on: model, skipsHome: atSchool), on: page, of: map)
    }

    /// What the open card asks for: the files now had, a school's record, and its ring on the map.
    private func serveCards() {
        cards.input = { [weak self] in
            self?.cardInput()
        }
        cards.read = { [weak self] school, again in
            await self?.record(of: school, again: again)
        }
        cards.ring = { [weak self] page, place in
            (page == MapHost.Place.tab ? self?.tab : self?.panel)?.ring(place)
        }
    }

    private func cardInput() -> MapCardInput {
        // The first reads have ended once My School has left its shapes; with no school picked, once
        // there is a closings file.
        var settled: Bool = closings != nil
        if let shown = school?.model, shown.lead != MySchoolModel.Lead.loading {
            settled = true
        } else if school?.model != nil {
            settled = false
        }
        return MapCardInput(closings: closings, predictions: predictions, zone: DeviceClock.zone(), now: DeviceClock.wall(), settled: settled)
    }

    /// The record of the school tapped: from the details' index, which is kept, and the shard it is
    /// in. Nil where a read brought nothing, or is of another edition of the directory than the tap.
    private func record(of school: TappedSchool, again: Bool) async -> SchoolRecord? {
        guard let site = site else {
            return nil
        }
        if again || shards?.file(of: school) == nil {
            shards = nil
            guard let files = await site.files(again: again), let name = files.detailsIndex, let data = await site.read(name) else {
                return nil
            }
            let task = Task<SchoolShards?, Never>.detached(priority: .userInitiated) {
                SchoolShards.decode(data)
            }
            shards = await task.value
        }
        guard let name = shards?.file(of: school), let data = await site.read(name) else {
            return nil
        }
        let task = Task<SchoolRecord?, Never>.detached(priority: .userInitiated) {
            school.record(in: data)
        }
        return await task.value
    }

    // The model ---------------------------------------------------------------------------

    /// Makes the model again, off the main thread; a newer asking takes the older one's place.
    private func make() {
        let input = MapLiveInput(
            closings: closings,
            predictions: predictions,
            points: points,
            record: record,
            zone: DeviceClock.zone(),
            now: DeviceClock.wall(),
            online: online,
            heldMs: closings == nil ? 0 : DeviceClock.forward() - heldSince
        )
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

    private func take(_ made: MapLive) {
        if made != live {
            live = made
            tab?.show(made)
            panel?.show(made)
        }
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
