// The picture tour's live map (R36): My School's map with the lights of a made-up storm, the key,
// the day pill, the buttons and the chosen school's marker, drawn from a fixture in place of
// the live files. One launch argument:
//
//     -tour.lights storm          with -tour.camera: what the live files put on the map is
//                                 the fixture tour-map-lights' (TourFixtures.swift), read as
//                                 the app makes its own (SnowlightCore's MapLiveInput and
//                                 mapLive); without it the map is bare, as before. With
//                                 -tour.room open and no camera, on Pick or Search: the same
//                                 lights on the whole country behind the panel (R36f)
//
//     -tour.lights quiet          the same on a day with no school lit (tour-map-quiet)
//
//     -tour.lights chance         the same map of tomorrow's chances of no school, made up round the storm
//
//     -tour.lights town           with -tour.fixture and no camera: My School's own map behind its
//                                 panel, the made-up town round the fixture's school: its lights, from
//                                 the fixture's closings at the places of tour-map-town, over four
//                                 made-up street tiles (tools/make-tour-town.mjs)
//
//                                 A tap on a light opens that school's card, from made-up records
//
//     -tour.moved <down>,<left>   with -tour.lights town: that map as a finger leaves it that has
//                                 gone so many points down and to the left, and the panel let down by it
//
//     -tour.dots shown            with a map: every school of a made-up country is a dot under the lights, as every school
//                                 there is on the app's own maps (Map/SchoolDots.swift): 30,000 places strewn round the
//                                 country's cities by tools/make-tour-schools.mjs, some of them round the town
//
//     -tour.card <lat>,<lon>      with -tour.lights: the card of the school lit there is open, as a
//                                 tap on its light opens it. With -tour.lights a tap by hand opens
//                                 one too. The schools' records are the fixture tour-map-shard's,
//                                 a shard of the school details of the made-up storm's first 50
//
// The launch makes no request: the map's sources are the tour's own files (Tour.mapSources)
// and the network guard refuses and counts every request, which the facts file says.

#if DEBUG

import Foundation
import SnowlightCore

extension Tour {
    /// What the fixture puts on the map, on a launch that asks for it; nil on every other.
    static let mapLights: MapLive? = {
        guard Tour.makesMap, let name = UserDefaults.standard.string(forKey: "tour.lights") else {
            return nil
        }
        if Tour.showsTown {
            return Tour.townLights
        }
        guard let input = Tour.stormInput else {
            Tour.note("the fixture of the tour's map lights does not read")
            return nil
        }
        switch name {
        case "storm", "quiet":
            return mapLive(input)
        case "chance":
            return Tour.chanceLights
        case "country":
            return mapLive(input.ofTheCountry)
        case "offline":
            return mapLive(input.unread(online: false))
        case "updated":
            return mapLive(input.unread(online: false, kept: true))
        case "unreached":
            return mapLive(input.unread(online: true))
        default:
            Tour.note("there is no tour map lights named " + name)
            return nil
        }
    }()

    /// Tomorrow's chances round the same storm, made up from its places.
    private static let chanceLights: MapLive? = {
        guard let chances = Tour.stormInput?.ofTomorrowsChances else {
            Tour.note("the storm's places give no chances")
            return nil
        }
        return mapChance(chances, over: mapLive(chances))
    }()

    /// What the map shows once a layer is chosen in its menu, as a UI test does.
    static func lights(of layer: MapLayer) -> MapLive? {
        layer == MapLayer.chance && Tour.mapLights != nil ? Tour.chanceLights : Tour.mapLights
    }

    /// The lights of the made-up town around the school of a My School fixture, on a launch that names one:
    /// the fixture's own closings at the places of tour-map-town, read as the app makes its lights. Nil on
    /// every other launch, and for a fixture of another directory than the town's.
    static let townLights: MapLive? = Tour.townInput.map { files in mapLive(files) }

    private static let townInput: MapLiveInput? = {
        guard let input = TourPlan.ofThisLaunch?.fixture?.input,
              let town = TourFixtures.bytes(named: "tour-map-town") else {
            return nil
        }
        return MapLiveInput.around(input, town: town)
    }()

    /// The schools of a made-up country, for their dots, on a launch that asks for them; nil on every other.
    static let dots: SchoolPoints? = {
        guard Tour.makesMap, UserDefaults.standard.string(forKey: "tour.dots") == "shown" else {
            return nil
        }
        let points = TourFixtures.bytes(named: "tour-map-schools.bin").flatMap { SchoolPoints.decode(madeUp: $0) }
        if points == nil {
            Tour.note("the made-up country's schools do not read")
        }
        return points
    }()

    /// The records of the town's twenty schools, a shard of the school details made up here: "Synthetic Town
    /// School 0" and on, in the directory's order.
    private static let townShard: Data = {
        let rows: [String] = (0..<20).map { index in
            let id = String(format: "9999990001%02d", index)
            return "[\"" + id + "\", \"Synthetic Town School " + String(index) + "\", 0, 0, \"9999900\", \"Synthetic District One\", null, "
                + "\"SAMPLETON\", \"GA\", null, null, \"06\", \"08\", null, null, []]"
        }
        let head = "{\"schema_version\": 1, \"directory\": {\"generated_on\": \"2026-09-24\", \"schools\": 20, \"districts\": 2}, \"first\": 0, \"rows\": ["
        // The names as they are shown: a card has no name without them.
        let shown: [String] = (0..<20).map { index in "[\"Synthetic Town School " + String(index) + "\", \"Synthetic District One\"]" }
        return Data((head + rows.joined(separator: ", ") + "], \"shown\": [" + shown.joined(separator: ", ") + "]}").utf8)
    }()

    /// How far a finger has moved the town's map on a launch that asks for it.
    static let mapWay: CGSize? = {
        guard Tour.showsTown, let asked = UserDefaults.standard.string(forKey: "tour.moved") else {
            return nil
        }
        let numbers: [Double] = asked.split(separator: ",").compactMap { Double($0) }
        guard numbers.count == 2 else {
            Tour.note("tour.moved names no way down and to the left: " + asked)
            return nil
        }
        return CGSize(width: -numbers[1], height: numbers[0])
    }()

    /// True on a launch that has that town behind My School.
    static var showsTown: Bool {
        TourPlan.ofThisLaunch?.showsTown == true
    }

    /// The street tiles round the town's school, made up like it (ios/tools/make-tour-town.mjs): zoom, column
    /// and row, as the style asks for them.
    private static let townTiles: [[String]] = [
        ["11", "550", "827"],
        ["11", "550", "828"],
        ["11", "551", "827"],
        ["11", "551", "828"],
    ]

    /// Puts those tiles where the style of a tour launch looks for its street tiles.
    static func writeTown(in streets: URL) throws {
        for tile in Tour.townTiles {
            guard let bytes = TourFixtures.bytes(named: "tiles/town-" + tile.joined(separator: "-") + ".mvt") else {
                Tour.note("there is no tour fixture of the street tile " + tile.joined(separator: "/"))
                continue
            }
            let row = streets
                .appendingPathComponent(tile[0], isDirectory: true)
                .appendingPathComponent(tile[1], isDirectory: true)
            try FileManager.default.createDirectory(at: row, withIntermediateDirectories: true, attributes: nil)
            try bytes.write(to: row.appendingPathComponent(tile[2], isDirectory: false))
        }
    }

    /// The schools around, for My School's card of them, counted from those lights as the app counts them.
    static let around: Nearby? = {
        guard let lights = Tour.townLights, let model = Tour.school else {
            return nil
        }
        return nearby(lights, under: model)
    }()

    /// The page of the storm's own school, which its lights have as the home school, on a launch with a camera and those
    /// lights; nil with no school saved, where the launch has saved schools of its own.
    static func stormSchool(among saved: ChosenSchools?) -> MySchoolModel? {
        TourSchools.store == nil || saved?.home != nil ? Tour.stormPage : nil
    }

    private static let stormPage: MySchoolModel? = {
        guard TourPlan.ofThisLaunch?.camera != nil, let lights = UserDefaults.standard.string(forKey: "tour.lights"),
              ["storm", "quiet", "chance"].contains(lights), let own = Tour.stormSchools.first else {
            return nil
        }
        return Tour.stormInput?.page(of: own.record)
    }()

    /// The same school as a list of schools has it, for its town in the row; nil where that page is not shown.
    static func stormRow(among saved: ChosenSchools?) -> PickRow? {
        Tour.school == nil && Tour.stormSchool(among: saved) != nil ? Tour.stormSchools.first?.row : nil
    }

    /// The words of the one row of My School's panel let down: the school's name, its gray line and its big word, or what asks
    /// for a school.
    @MainActor static var rowLines: [String] {
        let saved: ChosenSchools? = TourSchools.kept
        let page: MySchoolModel? = Tour.school ?? Tour.stormSchool(among: saved)
        let kept: PickRow? = Tour.stormRow(among: saved) ?? saved.flatMap { schools in schools.home.flatMap { home in schools.row(of: home) } }
        return shownTexts(in: schoolRow(page, kept: kept, offline: Tour.mapLights?.pill?.connection)).map { $0.drawnString }
    }

    /// The storm's files, for the page of a school (TourDays.swift), with the weather outside its schools where a launch
    /// asks for it.
    static let stormFiles: SchoolPageInput? = {
        guard let files = Tour.stormInput?.forPage else {
            return nil
        }
        guard UserDefaults.standard.string(forKey: "tour.weather") == "shown" else {
            return files
        }
        guard let weather = TourFixtures.bytes(named: "tour-map-weather").flatMap({ OutsideWeather.decode($0) }) else {
            Tour.note("the storm's weather does not read")
            return files
        }
        return files.with(weather)
    }()

    private static let stormInput: MapLiveInput? = {
        let isQuiet: Bool = UserDefaults.standard.string(forKey: "tour.lights") == "quiet"
        return TourFixtures.bytes(named: isQuiet ? "tour-map-quiet" : "tour-map-lights").flatMap { MapLiveInput.decode($0) }
    }()

    /// The card a tap opens on a launch with those lights, in place of the map feed's; nil on every
    /// other.
    @MainActor static let cards: MapCards? = {
        let made: MapLiveInput? = Tour.showsTown ? Tour.townInput : Tour.stormInput
        let records: Data? = Tour.showsTown ? Tour.townShard : TourFixtures.bytes(named: "tour-map-shard")
        guard Tour.mapLights != nil, let input = made, let shard = records else {
            return nil
        }
        let cards = MapCards()
        cards.input = {
            input.forCard
        }
        cards.read = { school, _ in
            school.record(in: shard)
        }
        return cards
    }()

    /// Has the launch's own map open its cards, and opens the one it asks for.
    @MainActor static func hearTaps(on map: MapHost) {
        guard let cards = Tour.cards, let live = Tour.mapLights else {
            return
        }
        cards.ring = { [weak map] place in
            map?.ring(place)
        }
        map.tapped = { [weak map] spot, zoom, model in
            if let map = map {
                cards.take(live.tap(at: spot, zoom: zoom, among: nil, on: model, skipsHome: map.skipsHome), of: map)
            }
        }
        cards.watch(map)
        guard let asked = UserDefaults.standard.string(forKey: "tour.card") else {
            return
        }
        let numbers: [Double] = asked.split(separator: ",").compactMap { Double($0) }
        // As a tap right on it does, from close by.
        let window = MapLayout(width: 402, height: 874, top: 0, leading: 0, bottom: 0, trailing: 0)
        let model = mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: window))
        guard numbers.count == 2,
              case .open(let school) = live.tap(at: MapPlace(lat: numbers[0], lon: numbers[1]), zoom: 15, among: nil, on: model) else {
            Tour.note("no school is lit at " + asked)
            return
        }
        cards.tap(school)
    }

    /// The open card's words and what it offers, for the words of the picture; none with no card.
    @MainActor static var cardLines: [String] {
        guard let card = Tour.cards?.open?.card, let schools = TourSchools.kept else {
            return []
        }
        return (shownTexts(in: card) + shownTexts(in: MapCardOffers(card, in: schools))).map { $0.drawnString }
    }

    /// True on a launch of a UI test whose phone does not let the app know where it is
    /// (-tour.location refused); the phone itself is not asked.
    static let refusesLocation: Bool = TourPlan.ofThisLaunch != nil && UserDefaults.standard.string(forKey: "tour.location") == "refused"
}

#endif
