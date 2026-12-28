// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SnowlightKit",
    platforms: [.iOS("26.0")],
    products: [.library(name: "SnowlightKit", targets: ["SnowlightKit"])],
    dependencies: [
        .package(path: "../SnowlightCore"),
        // The map engine (M3): MapLibre Native for iOS, a binary package pinned by version here
        // and by its checksum in the package's own manifest at that tag; tools/build.sh and
        // tools/ui-test.sh check the resolved commit and that checksum on every Mac job.
        .package(url: "https://github.com/maplibre/maplibre-gl-native-distribution", exact: "7.1.0"),
    ],
    targets: [
        .target(
            name: "SnowlightKit",
            dependencies: [
                .product(name: "SnowlightCore", package: "SnowlightCore"),
                .product(name: "MapLibre", package: "maplibre-gl-native-distribution"),
            ],
            // The map's style files (M3), copied as they are: exported from the site's own by
            // tools/export-style.mjs, never edited by hand. The map's two fonts and their
            // license, made from the site's own font files by tools/make-map-fonts.sh.
            resources: [.process("Glyphs.xcassets"), .copy("Map/Styles"), .copy("Map/Fonts")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
    ]
)
