// The map's names (M3 2.4): the one file of the kit that may hold the map's names as string
// literals. None is ever shown or read aloud. A script (ios/tools/check-ios.mjs, rule
// map.names) keeps each literal here to one of:
//
//   - a source id, layer id or image name of the committed Map/Styles/dark.json or light.json;
//   - a placeholder that ios/tools/export-style.mjs writes into the styles, for a place only
//     the running app knows: the kit's resource folder, the street tiles, the school archive;
//   - the path, below Map/, of a file committed under Map/Styles/ or Map/Fonts/;
//
// and none may put a value in. Shell/Names.swift and its rule are unchanged.

/// The map's names.
enum MapNames {
    /// The placeholder for the kit's resource folder, before each bundled file's path in the
    /// styles (export-style.mjs row 15): replaced by Map/MapResources.swift.
    static let resource = "snowlight-resource:/"
    /// The placeholder for the street tiles' address (row 3): replaced by Map/MapStyles.swift.
    static let tiles = "snowlight-tiles:/"
    /// The placeholder for the school archive's address (row 5): replaced by Map/MapStyles.swift.
    static let schools = "snowlight-schools:/"
    /// The dark map's style (the site's Midnight), below Map/.
    static let darkStyle = "Styles/dark.json"
    /// The pale map's style (the site's Daylight), below Map/.
    static let lightStyle = "Styles/light.json"
}
