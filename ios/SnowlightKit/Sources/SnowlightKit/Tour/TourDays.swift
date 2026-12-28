// The saved schools' days and the page of a school, in the picture tour and the UI tests (lead ruling
// R39): the app's own object for both (Schools/SchoolDays.swift), handed made-up files in place of the live
// ones and made-up records in place of the site's.
//
//     -tour.schools storm         the schools saved are three of the made-up storm's own (TourMap.swift): the
//                                 one its map stands at, closed; its fiftieth, delayed; and one with nothing
//                                 on file. With -tour.stands list My School's panel has the list of them; their pages stand on the storm's files. My
//                                 School has the second and the third at its foot
//     -tour.weather shown         with it: what is outside those schools now is known too, 21 degrees with snow
//                                 falling at the first, 24 at the second, and nothing for the third
//     -tour.page <fixture>        the page of the school a My School fixture is of is open over the screen
//                                 named, as if it were not the home school (TourFixtures.swift). With
//                                 -tour.fixture as well, My School is shown alone at first, and the page is
//                                 open over it once the app has been away and is back: for the UI test of a
//                                 page over My School's own Why
//
// On every other launch of the tour no school's day is listed, and a page opened by a tap has no record to stand on, so it shows its
// shapes and what can be done with the school, as with no network. No launch of it asks for a record.

#if DEBUG

import Foundation
import SnowlightCore

extension Tour {
    /// The places of those three in the storm's directory: the first fifty have a record.
    private static let stormPlaces: [Int] = [0, 49, 10]

    /// The storm's schools that are saved on a launch that asks for them, each with its record.
    static let stormSchools: [(record: SchoolRecord, row: PickRow)] = {
        guard let shard = TourFixtures.bytes(named: "tour-map-shard") else {
            Tour.note("the storm's records do not read")
            return []
        }
        return SchoolRecord.made(in: shard, at: Tour.stormPlaces)
    }()

    /// The fixture whose school's page is open, on a launch that asks for one.
    private static let pageInput: MySchoolInput? = {
        guard TourPlan.ofThisLaunch != nil, let name = UserDefaults.standard.string(forKey: "tour.page") else {
            return nil
        }
        guard let bytes = TourFixtures.bytes(named: name), let input = Tour.decode(bytes, viewerZone: nil) else {
            Tour.note("there is no tour fixture named " + name + " for a school's page, or it does not read")
            return nil
        }
        return input
    }()

    /// The launch's own days and page; nil on every launch that is not the tour's.
    @MainActor static let days: SchoolDays? = {
        guard TourPlan.ofThisLaunch != nil else {
            return nil
        }
        let days = SchoolDays()
        var known = RecordRun()
        if let input = Tour.pageInput {
            known.took(input.shownRecord)
        } else {
            for one in Tour.stormSchools {
                known.took(one.record)
            }
        }
        let run = known
        // With two made-up schools of the search's list saved the panel has no place for a list: the taps
        // of UITests/MapTapTests.swift stand on the map it would cover.
        days.isListing = TourSchools.isStorm
        days.known = { run }
        days.files = { Tour.pageInput?.forPage ?? Tour.stormFiles }
        if let input = Tour.pageInput, TourPlan.ofThisLaunch?.fixture == nil {
            days.open(input.shownSchool)
        }
        return days
    }()

    /// Opens the page a launch asks for over My School's fixture, the first time it is asked to: true where
    /// it did.
    @MainActor static func opensPageLate() -> Bool {
        guard TourPlan.ofThisLaunch?.fixture != nil, let input = Tour.pageInput, let days = Tour.days, days.page == nil else {
            return false
        }
        days.open(input.shownSchool)
        return true
    }

    /// Writes where the list of the saved schools stands in My School's panel, in points (Panel/PanelStage.swift), and has the map
    /// of a launch that opens there keep clear of it.
    static func noteMapSheet(_ place: MapSheetPlace?) {
        guard TourPlan.ofThisLaunch != nil, let place = place else {
            return
        }
        if Tour.mapSheetTop != place.heights.highest {
            Tour.mapSheetTop = place.heights.highest
            Tour.sheetMoved?()
        }
        note("the map's sheet stands at \(place.heights.highest), let down at \(place.heights.lowest); \(place.width) wide; its map down to \(place.mapFoot)")
    }

    /// The words of the saved schools' days in the panel's list; none where it has none.
    @MainActor static var dayLines: [String] {
        guard TourSchools.isStorm, let days = Tour.days?.days else {
            return []
        }
        return shownTexts(in: days).map { $0.drawnString }
    }

    /// The words of Search with nothing typed: its saved schools and their days, those opened from it before
    /// and the row that asks where the phone is. None where a name is typed.
    @MainActor static var searchLines: [String] {
        guard TourPlan.ofThisLaunch?.screen == ScreenID.search, !Tour.showsFind else {
            return []
        }
        let start = SearchStart(schools: TourSchools.kept, days: Tour.days?.days, recent: TourSchools.recent)
        return shownTexts(in: start).map { $0.drawnString }
    }

    /// The words of the other saved schools' days at My School's foot; none where it has none.
    @MainActor static var otherDayLines: [String] {
        guard TourSchools.isStorm, let days = Tour.days?.days, !days.others.isEmpty else {
            return []
        }
        return ([days.heading] + shownTexts(in: days.others)).map { $0.drawnString }
    }

    /// The open page's words, on a launch that asks for one; nil on every other.
    @MainActor static var pageLines: [String]? {
        guard Tour.pageInput != nil, let page = Tour.days?.page else {
            return nil
        }
        return shownTexts(in: page).map { $0.drawnString }
    }
}

#endif
