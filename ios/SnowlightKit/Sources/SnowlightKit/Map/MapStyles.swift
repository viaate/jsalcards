// The style the map view is handed (M3 2.5): the dark map or the pale one, by the screen
// model's look (SnowlightCore's mapLook(for:pairing:)), read from the kit's bundle by
// Map/MapResources.swift, with the two placeholders that name places only the running app
// knows replaced before the text reaches the engine:
//
//   - snowlight-schools:/, the school archive's address, after pmtiles:// (2.2 row 5);
//   - snowlight-tiles:/, the street tiles' address, before {z}/{x}/{y} (row 3).
//
// In M3 only the debug tour makes a map, and it hands both addresses: its own empty school
// archive and its street-tile folder, both file:// (Tour/Tour.swift). M5 hands the real ones.
// The look switch on a running map, the pale pictures and the pairing are M3 part 2's.

import Foundation
import SnowlightCore

/// The addresses the style's two placeholders are replaced with.
struct MapSources {
    /// The school archive's address, read by the engine after pmtiles://.
    let schools: String
    /// The street tiles' address, before {z}/{x}/{y}.
    let tiles: String
}

enum MapStyles {
    /// The style text for a look, every placeholder replaced; nil when the file does not read.
    static func text(for look: MapLook, sources: MapSources) -> String? {
        let path = look == MapLook.dark ? MapNames.darkStyle : MapNames.lightStyle
        guard let text = MapResources.styleText(at: path) else {
            return nil
        }
        return text
            .replacingOccurrences(of: MapNames.schools, with: sources.schools)
            .replacingOccurrences(of: MapNames.tiles, with: sources.tiles)
    }
}
