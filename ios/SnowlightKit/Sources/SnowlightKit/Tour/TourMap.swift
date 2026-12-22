// The picture tour's live map (R36): the Map tab with the lights of a made-up storm, the key,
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
        guard name == "storm", let bytes = TourFixtures.bytes(named: "tour-map-lights"), let input = MapLiveInput.decode(bytes) else {
            Tour.note("there is no tour map lights named " + name + ", or its fixture does not read")
            return nil
        }
        return mapLive(input)
    }()
}

#endif
