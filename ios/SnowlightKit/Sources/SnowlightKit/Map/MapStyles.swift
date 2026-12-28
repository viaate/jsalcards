// The style the map view is handed (M3 2.5): the dark map or the pale one, by the screen
// model's look (SnowlightCore's mapLook(for:pairing:)), read from the kit's bundle by
// Map/MapResources.swift, with the two places only the running app knows put in before the
// text reaches the engine:
//
//   - the school archive's address, after pmtiles:// (2.2 row 5): the one the site's list of
//     files names, or until it is had the bundled archive of no school;
//   - the street tiles (row 3): the site's own address, which the engine asks itself, from
//     zoom 7 on, as the site does.
//
// The debug tour hands both itself, its own empty school archive and its street-tile folder,
// both file:// (Tour/Tour.swift), so no picture makes a request.

import Foundation
import SnowlightCore

/// Where the style's two sources read.
struct MapSources: Equatable {
    /// The school archive's address, read by the engine after pmtiles://; nil while the site's
    /// list of files is not had.
    let schools: String?
    /// The debug tour's folder of street tiles, before {z}/{x}/{y}; nil for the site's address.
    let tiles: String?
}

enum MapStyles {
    /// The style text for a look, every placeholder replaced; nil when a file does not read.
    static func text(for look: MapLook, sources: MapSources) -> String? {
        let path = look == MapLook.dark ? MapNames.darkStyle : MapNames.lightStyle
        guard let text = MapResources.styleText(at: path),
              let schools = sources.schools ?? MapResources.address(of: MapNames.noSchools) else {
            return nil
        }
        let named = text.replacingOccurrences(of: MapNames.schools, with: schools)
        guard let tiles = sources.tiles else {
            return named.replacingOccurrences(of: MapNames.streetTiles, with: MapNames.streetAddress)
        }
        return named.replacingOccurrences(of: MapNames.tiles, with: tiles)
    }

    /// The night map's, for the pictures of the Home Screen's widget: roads and water on black, and no school.
    static func night() -> String? {
        MapResources.styleText(at: MapNames.nightStyle)?.replacingOccurrences(of: MapNames.streetTiles, with: MapNames.streetAddress)
    }
}
