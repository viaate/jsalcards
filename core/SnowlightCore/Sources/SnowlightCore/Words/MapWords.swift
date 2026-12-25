// The words over the map: which day it shows and where, when its closings file was made, and
// the counts of its key. The day of a map that shows two is the site's own line (copy-format.ts
// `mapDays`); the day of a map that shows one, and "Live 6:55 AM" beside it, are written as the
// approved drawing writes them (design/app/premium/d3t/map-full-light.html:52): "Tuesday,
// January 12 · Live 6:55 AM".
//
// Not public: no code outside SnowlightCore can name this table.

/// A day the map shows, and the zones it shows it in (map-day.ts `ShownDay`; nil: the schools
/// with none).
struct ShownDay: Equatable {
    let day: String
    let zones: [String?]
    /// Whether the day is today on every clock it is shown in.
    let today: Bool
}

/// The map's credit: whose map data is drawn, one link each.
public struct MapCredit: Equatable, Sendable {
    public let openFreeMap: ShownText
    public let openMapTiles: ShownText
    public let openStreetMap: ShownText
    public let terrain: ShownText
}

enum MapWords {
    /// The map's credit, part by part, each a link on the site: the three the street tiles ask
    /// for (basemap/openfreemap.ts `OPENFREEMAP_ATTRIBUTION`), then the school heights'
    /// (basemap/attribution.ts `TERRAIN_ATTRIBUTION`).
    static let credit = MapCredit(
        openFreeMap: ShownText("OpenFreeMap"),
        openMapTiles: ShownText("\u{00A9} OpenMapTiles"),
        openStreetMap: ShownText("\u{00A9} OpenStreetMap contributors"),
        terrain: ShownText("Terrain Tiles by Mapzen: USGS 3DEP, SRTM and GMTED2010, NOAA ETOPO1")
    )

    /// Each clock as the site writes it after a time, east to west (`REGION_WORDS`,
    /// `REGION_ORDER`).
    private static let regionWords: [(region: ZoneRegion, word: String)] = [
        (ZoneRegion.eastern, "ET"),
        (ZoneRegion.central, "CT"),
        (ZoneRegion.mountain, "MT"),
        (ZoneRegion.arizona, "MST"),
        (ZoneRegion.pacific, "PT"),
        (ZoneRegion.alaska, "AKT"),
        (ZoneRegion.hawaii, "HST"),
    ]

    /// A list of words as a sentence says it: "A", "A and B", "A, B and C" (`listed`).
    private static func listed(_ words: [String]) -> String {
        guard words.count > 2, let last = words.last else {
            return words.joined(separator: " and ")
        }
        return words.dropLast().joined(separator: ", ") + " and " + last
    }

    /// Where a day shows, by its schools' clocks (`where`): "in CT, MT and PT", "elsewhere".
    /// Arizona keeps Mountain's clock half the year: beside MT it is not named again.
    static func shownIn(_ regions: [ZoneRegion]) -> String {
        var words: [String] = []
        for entry in regionWords where regions.contains(entry.region) {
            if entry.region == ZoneRegion.arizona && regions.contains(ZoneRegion.mountain) {
                continue
            }
            words.append(entry.word)
        }
        if words.isEmpty {
            return "elsewhere"
        }
        if regions.contains(ZoneRegion.other) {
            words.append("elsewhere")
        }
        return "in " + listed(words)
    }

    /// The days the map shows, as the site's own line gives two or more ("Wednesday in ET ·
    /// Tuesday in CT, MT and PT", `mapDays`), and one as the drawing writes it ("Tuesday,
    /// January 12"); nil for none. It throws where a formatter throws.
    static func days(_ shown: [ShownDay]) throws -> ShownText? {
        guard let first = shown.first else {
            return nil
        }
        if shown.count == 1 {
            return try AppFormat.dayLine(first.day)
        }
        var parts: [ShownText] = []
        for day in shown {
            let weekday = try SiteFormat.weekday(day.day)
            parts.append(ShownText(weekday.drawnString + " " + shownIn(day.zones.map(regionOf))))
        }
        return SiteFormat.dotted(parts)
    }
}
