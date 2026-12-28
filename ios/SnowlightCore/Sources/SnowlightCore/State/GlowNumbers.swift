// Made by ios/tools/export-glow.mjs from the site's own light (web/src/map/glow, theme/themes.ts), and held to it by its
// --check. Never edited by hand: State/GlowCurves.swift says what each number is for.

/// The numbers of the site's light, by zoom and by look.
enum GlowNumbers {
    typealias Stops = [(zoom: Double, value: Double)]

    /// Each light's core: its standard deviation, points.
    static let coreSigma: Stops = [(3, 0.85), (6, 1), (9, 1.5), (11, 1.9), (16, 2.3)]
    /// The width a core is drawn at, as a share of that.
    static let coreFocus: Stops = [(4.5, 1), (5.5, 0.55), (8, 0.55), (9, 1)]
    /// The light in one core's middle.
    static let gain: Stops = [(3, 0.42), (5, 0.48), (7, 0.65), (9, 0.95), (11, 0.9), (16, 0.9)]
    /// The halo round each light from zoom 9 on: its radius, points, and its light against the core's.
    static let haloRadius: Stops = [(3, 20), (6, 20), (9, 16), (11, 12), (16, 14)]
    static let haloEnergy: Stops = [(8.5, 0), (10, 0.6), (11, 1.2), (16, 1.2)]
    /// How much of the cores is shown sharp, on two pixels a point.
    static let coreShare: Stops = [(4.5, 0), (5.5, 0.55), (6, 0.65), (8, 1)]
    /// How much of them where they pile up inside a field.
    static let denseShare: Stops = [(4.5, 1), (5.5, 0)]
    /// The field the cores make from far out: its standard deviation, points.
    static let blendSigma: Stops = [(4.5, 4), (5, 7), (6, 11)]
    /// The marks of the schools close up: their radius, points.
    static let glyphRadius: Stops = [(11, 4.5), (14, 5.5), (17, 6.5)]

    /// The scales of the bloom, points, and the weight of each by zoom.
    static let bloomScales: [Double] = [4, 8, 16, 32, 64]
    static let bloomWeights: [Stops] = [
        [(3, 0.3), (6, 0.3), (8, 0.3), (10, 0.2), (11, 0)],
        [(3, 0.42), (6, 0.42), (8, 0.38), (10, 0.14), (11, 0)],
        [(3, 0.48), (6, 0.46), (8, 0.32), (10, 0.05), (11, 0)],
        [(3, 0.4), (6, 0.34), (8, 0.16), (10, 0), (11, 0)],
        [(3, 0.2), (6, 0.14), (8, 0.04), (10, 0), (11, 0)],
    ]

    /// A halo's standard deviation, as a share of its radius.
    static let haloSigmaShare: Double = 0.36
    /// The most light the piled cores add, in the light round them.
    static let denseCap: Double = 1
    /// The narrowest the field gets, points.
    static let blendLeast: Double = 1.2
    /// The widest pixel of the picture the field is made in, points.
    static let blendTexel: Double = 4
    /// How much brighter than the state lines one light alone is shown from far out.
    static let floorOverLines: Double = 1.3
    static let floorRoom: Double = 1.25
    /// The lines' gray where no other is told, 0 to 1 (by day the steps fall where the night's light would).
    static let lineGray: Double = 0.16470588235294117
    /// The coarsest pixel of the bloom, points, and the least weight a step of it is drawn for.
    static let bloomLongest: Double = 64
    static let bloomLeast: Double = 0.001
    /// The zooms the marks come in between.
    static let glyphsFrom: Double = 10.5
    static let glyphsWhole: Double = 11
    /// The zoom under which the glow gets smaller with the map.
    static let wholeSize: Double = 4
    /// What is added to a core for the pixel it falls on, pixels squared; how far it is drawn, in its own width; the narrowest it is drawn, pixels.
    static let footprint: Double = 0.25
    static let coreReach: Double = 3
    static let coreLeast: Double = 0.7
    /// The brightest the light gets (luminance), and the site's weights of red, green and blue in it.
    static let peak: Double = 0.9
    /// How long a school that has just closed pulses, seconds, and how much wider it gets.
    static let pulseSeconds: Double = 1.6
    static let pulseGrow: Double = 0.35
    /// How much bigger than a dot the diamond is; the soft edge round a mark, pixels.
    static let diamond: Double = 1.2
    static let markEdge: Double = 1.5
    /// The most pixels the light is gathered on; the room round the map in it, points; the most pixels a point.
    static let targetLargest: Double = 6400000
    static let margin: Double = 48
    static let resolution: Double = 2
    static let luma: [Double] = [0.2126, 0.7152, 0.0722]
    /// The cores at a pixel, and the light round it, over which piled cores are shown.
    static let denseGate: (from: Double, to: Double) = (1, 2)
    static let denseField: (from: Double, to: Double) = (2, 5)
    /// The zooms over which the floor under one light alone gives way.
    static let floorFade: (from: Double, to: Double) = (4.5, 5.5)

    /// By day the light lies on the map in flat steps: where its brightness passes each of these, it has the next one's strength.
    static let steps: [Double] = [0.18, 0.45, 0.75]
    static let tones: [Double] = [0.32, 0.6, 0.92]

    /// How big every school's dot is, points, and from which zoom there are any (map/basemap/dots.ts).
    static let dotRadius: Stops = [(5, 0.6), (6, 0.75), (7, 0.95), (8, 1.25), (9, 1.7), (10, 2.4), (11, 2.7), (12, 2.9), (13, 3.1), (15, 4.5), (17, 6)]
    static let dotsFrom: Double = 5

    /// A look's colors: the four statuses', the ink round the marks and its width in points, the grounds beyond the country that the light keeps off, the land, and the state lines' gray of 255.
    struct Look {
        let isFlat: Bool
        let status: [UInt32]
        let outline: UInt32
        let outlineWidth: Double
        let beyond: [UInt32]
        let ground: UInt32
        let lineGray: Double
    }

    static let dark = Look(
        isFlat: false, status: [0x7FD4FF, 0xFFC46B, 0xB79CFF, 0x6BFFB0], outline: 0x000000, outlineWidth: 0,
        beyond: [], ground: 0x000000, lineGray: 77
    )
    static let light = Look(
        isFlat: true, status: [0x0B6AA6, 0x9A5600, 0x6447C9, 0x08794B], outline: 0xFFFFFF, outlineWidth: 1,
        beyond: [0xE9ECEF], ground: 0xEEF0F2, lineGray: 186
    )
}
