// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "native",
    platforms: [.macOS("14.0")],
    dependencies: [.package(path: "../../../ios/SnowlightCore")],
    targets: [
        .executableTarget(
            name: "native",
            dependencies: [.product(name: "SnowlightCore", package: "SnowlightCore")],
            swiftSettings: [.swiftLanguageMode(.v5), .define("DEBUG")]
        ),
    ]
)
