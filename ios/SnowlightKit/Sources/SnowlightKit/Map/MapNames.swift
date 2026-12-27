// The map's names (M3 2.4): the one file of the kit that may hold the map's names as string
// literals. None is ever shown or read aloud. A script (ios/tools/check-ios.mjs) keeps each
// literal here to one of these (rule map.names):
//
//   - a source id, layer id or image name of the committed Map/Styles/dark.json or light.json,
//     or the name of a property one of their layers reads;
//   - a placeholder that ios/tools/export-style.mjs writes into the styles, for a place only
//     the running app knows: the kit's resource folder, the street tiles, the school archive;
//   - the path, below Map/, of a file committed under Map/Styles/ or Map/Fonts/;
//
// and, of addresses, to the site's own six (rule map.address): the street tiles' as the site
// asks for them (web/src/map/basemap/openfreemap.ts TILEJSON_URL), in the one line of the
// styles it takes the place of, and the credit's four links. None may put a value in.
// Shell/Names.swift and its rule are unchanged.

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
    /// The night map of the Home Screen's widget, a picture's (Map/NightPictures.swift), below Map/.
    static let nightStyle = "Styles/night.json"
    /// An archive of no school, below Map/: what the style names until the site's list of files
    /// gives the real one.
    static let noSchools = "Styles/no-schools.pmtiles"

    /// The street tiles' source as both styles write it, and as a build a person installs has
    /// it: by the address the site itself asks (its answer names the day's tile set).
    static let streetTiles = "\"tiles\":[\"snowlight-tiles:/{z}/{x}/{y}\"]"
    static let streetAddress = "\"url\":\"https://tiles.openfreemap.org/planet\""

    /// The lights' source, which the app fills, and the chosen school's (row 6).
    static let lights = "lights"
    static let chosenSchool = "chosen-school"
    /// The source of the ring round the school whose card is open, which the app fills too.
    static let tappedSchool = "tapped-school"
    /// Every school's dot (row 7): the source and its layer, both of this name, and the layer right over it.
    static let everySchool = "school-dust"
    static let overEverySchool = "school-light"
    /// What its points say of themselves: the first and the last whole zoom step they are drawn in, and how many places each
    /// stands for (SnowlightCore's MapDots).
    static let dotsFrom = "from"
    static let dotsTo = "to"
    static let dotsPlaces = "places"
    /// The property of a point of either that says its light: the closings file's code, 0 to 3,
    /// or another number for none.
    static let light = "light"

    /// The street tiles' roads, from the widest to the smallest, and their names: what the menu's "Roads" is.
    static let roadLayers = [
        "ofm-road-tunnel", "ofm-road-casing", "ofm-road", "ofm-bridge-casing", "ofm-bridge", "ofm-label-street", "ofm-label-major-road",
    ]

    /// The license of the map's letters, below Map/.
    static let lettersLicense = "Fonts/OFL.txt"

    /// The credit's links, as the site's are.
    static let openFreeMap = "https://openfreemap.org"
    static let openMapTiles = "https://www.openmaptiles.org/"
    static let openStreetMap = "https://www.openstreetmap.org/copyright"
    static let terrain = "https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
}
