// A try, on one branch only: the app as it is, on the site's own files, shown one place after the other for a picture of each.
//
//     -tour.sights <list>         without -tour.name, so the launch is an ordinary one that reads the site: entries with "/"
//                                 between them, each <name>:<latitude>,<longitude>,<zoom>[:<what>], where <what> is any of these
//                                 with "+" between them:
//                                   bare      no plain dots
//                                   none      no light at all
//                                   lone      twelve lights far from each other, four statuses in three rows round the middle
//                                   storm     a made-up storm: some 6,000 schools by a rule on their places alone
//                                   chances   a made-up region of tomorrow's chances, some 23,000 schools
//                                   before    the lights' sizes and strengths as they were (side/onescreen 9d8d2a894)
//                                 and film:<seconds>:<what>, a slow way from the country down to that storm's middle at zoom 7;
//                                 pace:<seconds>:<what>, the same with nobody filming
//
// The lights are none of the site's: they go in the place of the real ones, and the screen says so. They go the app's own way,
// through its count of how many stand near (State/LightCrowd.swift). The first sight waits until every school's dot is on the map and
// the map is idle. Each then says that it is ready in Documents/sights/<number>.txt, and goes on once the script has put <number>.go beside it.

#if DEBUG

import CoreLocation
import Foundation
import MapLibre
import SnowlightCore
import UIKit

@MainActor enum TourSights {
    static let list: String? = {
        let all = ProcessInfo.processInfo.arguments
        guard let at = all.firstIndex(of: "-tour.sights"), at + 1 < all.count else {
            return nil
        }
        return all[at + 1]
    }()

    private static weak var map: MLNMapView?
    private static var points: SchoolPoints?
    private static var begun = false
    private static var idles = 0
    private static var lastIdle: TimeInterval = 0
    private static var timesPut = 0
    private static var mover: SightMover?

    private static func now() -> TimeInterval {
        ProcessInfo.processInfo.systemUptime
    }

    private static let folder: URL = {
        let place = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("sights", isDirectory: true)
        try? FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
        return place
    }()

    /// Every school's dot is on the map now.
    static func dotsArePut(_ points: SchoolPoints, on map: MLNMapView?) {
        guard list != nil, let map = map else {
            return
        }
        self.points = points
        self.map = map
        timesPut += 1
        if !begun {
            begun = true
            Task { @MainActor in
                await run()
            }
        }
    }

    static func idle() {
        idles += 1
        lastIdle = now()
    }

    private static func pause(_ seconds: Double) async {
        try? await Task.sleep(for: .seconds(seconds))
    }

    /// Waits for an idle after `before` with nothing after it for most of a second; how long it took, nil past the limit.
    private static func rest(after before: Int) async -> Double? {
        let start = now()
        while now() - start < 25 {
            if idles > before, now() - lastIdle > 0.7 {
                return lastIdle - start
            }
            await pause(0.05)
        }
        return nil
    }

    private static func say(_ number: Int, _ lines: [String]) {
        let text = lines.joined(separator: "\n") + "\n"
        try? Data(text.utf8).write(to: folder.appendingPathComponent(String(number) + ".txt"), options: .atomic)
        Tour.note("sight " + String(number) + ": " + lines.prefix(3).joined(separator: "; "))
    }

    private static func turn(_ number: Int) async {
        let start = now()
        let go = folder.appendingPathComponent(String(number) + ".go").path
        while now() - start < 900, !FileManager.default.fileExists(atPath: go) {
            await pause(0.05)
        }
    }

    private static func camera(_ map: MLNMapView) -> String {
        let center = map.centerCoordinate
        return String(format: "camera %.6f %.6f %.6f", center.latitude, center.longitude, map.zoomLevel)
    }

    private static func layer(_ map: MLNMapView, _ name: String) -> MLNStyleLayer? {
        map.style?.layer(withIdentifier: name)
    }

    private static func run() async {
        guard let map = map, let list = list else {
            return
        }
        // As in a build people install (the tour turns it off for its own pictures).
        map.prefetchesTiles = true
        _ = await rest(after: idles)
        // The closings and the rest of the live files.
        await pause(5)
        let home = map.centerCoordinate
        let homeZoom = map.zoomLevel
        if let dust = layer(map, MapNames.everySchool) as? MLNCircleStyleLayer {
            Tour.note("the dots' layer as the engine holds it: from zoom " + String(dust.minimumZoomLevel) + "; radius " + String(describing: dust.circleRadius)
                + "; color " + String(describing: dust.circleColor) + "; opacity " + String(describing: dust.circleOpacity))
        }
        for (number, entry) in list.split(separator: "/").enumerated() {
            let parts = entry.split(separator: ":").map { part in String(part) }
            guard parts.count > 1 else {
                continue
            }
            let what = parts.count > 2 ? parts[2].split(separator: "+").map { one in String(one) } : []
            if parts[0] == "film" || parts[0] == "pace" {
                await film(number, name: parts[0], seconds: Double(parts[1]) ?? 30, what: what, on: map, from: home, zoom: homeZoom)
                continue
            }
            let isBare = what.contains("bare")
            for name in [MapNames.everySchool, "school-dots", "school-light"] {
                if let one = layer(map, name), one.isVisible == isBare {
                    one.isVisible = !isBare
                }
            }
            let before = idles
            let numbers = parts[1].split(separator: ",").compactMap { number in Double(number) }
            if numbers.count == 3 {
                map.setCenter(CLLocationCoordinate2D(latitude: numbers[0], longitude: numbers[1]), zoomLevel: numbers[2], animated: false)
            } else {
                map.setCenter(home, zoomLevel: homeZoom, animated: false)
            }
            await light(what, on: map)
            map.triggerRepaint()
            let took = await rest(after: before)
            await pause(0.4)
            var lines = [parts[0], camera(map)]
            lines.append(took.map { seconds in String(format: "idle after %.2f s", seconds) } ?? "NOT IDLE after 25 s")
            lines.append(String(format: "window %.1f %.1f", Double(map.bounds.width), Double(map.bounds.height)))
            lines.append("every school's dot put on the map: " + String(timesPut) + " time(s)")
            lines.append("lights in view: " + String(map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["lights-dot"]).count))
            lines.append(contentsOf: put)
            say(number, lines)
            await turn(number)
        }
        Tour.note("the sights are done")
    }

    private static var note: UILabel?
    /// What was put on the map last, and in how many groups.
    private static var put: [String] = []
    private static var putWhat = ""
    /// Whether the map shows the made-up lights, so that no real one goes over them.
    static var holdsLights: Bool {
        !putWhat.isEmpty
    }

    /// The lights of a sight, and their sizes as they are or as they were.
    private static func light(_ what: [String], on map: MLNMapView) async {
        paint(before: what.contains("before"), on: map)
        let kind = what.first { one in ["none", "lone", "storm", "chances"].contains(one) } ?? "none"
        let key = kind == "lone" ? kind + camera(map) : kind
        guard key != putWhat, let source = map.style?.source(withIdentifier: MapNames.lights) as? MLNShapeSource else {
            return
        }
        putWhat = key
        say(kind == "none" ? nil : "TEST LIGHTS, NOT REAL", over: map)
        let points = self.points
        let middle = MapPlace(lat: map.centerCoordinate.latitude, lon: map.centerCoordinate.longitude)
        let zoom = map.zoomLevel
        let made = await Task.detached { () -> (drawn: [MapLive.Drawn], took: Double) in
            var lists: [[MapPlace]] = [[MapPlace]](repeating: [], count: 7)
            switch kind {
            case "lone":
                lists = TestLights.lone(round: middle, zoom: zoom)
            case "storm":
                for place in points?.each ?? [] {
                    if let code = TestLights.storm(place) {
                        lists[code].append(place)
                    }
                }
            case "chances":
                for place in points?.each ?? [] {
                    if let code = TestLights.chance(place) {
                        lists[code].append(place)
                    }
                }
            default:
                break
            }
            let start = ProcessInfo.processInfo.systemUptime
            let drawn = MapLive.tried(lists)
            return (drawn: drawn, took: ProcessInfo.processInfo.systemUptime - start)
        }.value
        let start = now()
        source.shape = MLNShapeCollectionFeature(shapes: made.drawn.map { group in MapHostWatch.lights(group) })
        put = ["lights: " + kind + ", " + String(made.drawn.map { group in group.places.count }.reduce(0, +)) + " in " + String(made.drawn.count) + " groups"]
        put.append(String(format: "their crowds counted in %.1f ms, put on the map in %.1f ms", made.took * 1000, (now() - start) * 1000))
        for code in 0..<7 {
            let groups = made.drawn.filter { group in group.light == code }
            if !groups.isEmpty {
                put.append("light " + String(code) + ": " + groups.map { group in String(group.near) + "x" + String(group.places.count) }.joined(separator: " "))
            }
        }
        if kind == "lone" {
            put.append(contentsOf: made.drawn.flatMap { group in group.places.map { place in String(format: "lone %d %.6f %.6f", group.light, place.lat, place.lon) } })
        }
    }

    private static func say(_ words: String?, over map: MLNMapView) {
        if note == nil {
            let label = UILabel(frame: CGRect(x: 76, y: 700, width: 250, height: 26))
            label.font = UIFont.systemFont(ofSize: 15, weight: UIFont.Weight.semibold)
            label.textColor = UIColor.white
            label.backgroundColor = UIColor.black
            label.textAlignment = NSTextAlignment.center
            map.superview?.addSubview(label)
            note = label
        }
        note?.text = words
        note?.isHidden = words == nil
    }

    /// The four settings of the two layers that changed: as the style has them, and as they were.
    private static var isBefore = false
    private static var asIs: [NSExpression?] = []

    private static func paint(before: Bool, on map: MLNMapView) {
        guard before != isBefore, let halo = layer(map, "lights-halo") as? MLNCircleStyleLayer, let dot = layer(map, "lights-dot") as? MLNCircleStyleLayer else {
            return
        }
        isBefore = before
        if asIs.isEmpty {
            asIs = [halo.circleRadius, halo.circleOpacity, halo.circleBlur, dot.circleOpacity]
        }
        var next = asIs
        if before {
            let isDark = map.traitCollection.userInterfaceStyle == UIUserInterfaceStyle.dark
            next = (isDark ? TestLights.darkBefore : TestLights.lightBefore).map { (stops: [Double]) -> NSExpression? in
                guard stops.count > 1 else {
                    return NSExpression(forConstantValue: NSNumber(value: stops[0]))
                }
                var json: [Any] = ["interpolate", ["linear"], ["zoom"]]
                for stop in stops {
                    json.append(NSNumber(value: stop))
                }
                return NSExpression(mglJSONObject: json)
            }
        }
        halo.circleRadius = next[0]
        halo.circleOpacity = next[1]
        halo.circleBlur = next[2]
        dot.circleOpacity = next[3]
    }

    private static func film(_ number: Int, name: String, seconds: Double, what: [String], on map: MLNMapView, from home: CLLocationCoordinate2D, zoom: Double) async {
        for name in [MapNames.everySchool, "school-dots", "school-light"] {
            layer(map, name)?.isVisible = true
        }
        let before = idles
        map.setCenter(home, zoomLevel: zoom, animated: false)
        await light(what, on: map)
        map.triggerRepaint()
        _ = await rest(after: before)
        let label = UILabel(frame: CGRect(x: 146, y: 670, width: 110, height: 26))
        label.font = UIFont.monospacedDigitSystemFont(ofSize: 15, weight: UIFont.Weight.semibold)
        label.textColor = UIColor.white
        label.backgroundColor = UIColor.black
        label.textAlignment = NSTextAlignment.center
        map.superview?.addSubview(label)
        let mover = SightMover(map, label: label, from: home, zoom: zoom, seconds: seconds)
        TourSights.mover = mover
        if name == "film" {
            say(number, [name, "ready"])
            await turn(number)
        }
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            mover.go {
                done.resume()
            }
        }
        await pause(2)
        let text = mover.lines.joined(separator: "\n") + "\n"
        if name == "film" {
            try? Data(text.utf8).write(to: folder.appendingPathComponent("film-done.txt"), options: .atomic)
            await pause(3)
        } else {
            try? Data(text.utf8).write(to: folder.appendingPathComponent("pace-" + String(number) + "-" + what.joined(separator: "-") + ".txt"), options: .atomic)
            say(number, [name, what.joined(separator: "+")])
            await turn(number)
        }
        label.removeFromSuperview()
        TourSights.mover = nil
    }
}

/// Made-up lights: TEST LIGHTS, NOT REAL. The rules hang on where a place is and on nothing else, and stand word for word in the script that
/// gives the website the same lights.
enum TestLights {
    /// A number from 0 to 999 out of two whole numbers.
    private static func mix(_ a: Int, _ b: Int, _ salt: Int) -> Int {
        var h = ((a &* 73_856_093) ^ (b &* 19_349_663) ^ (salt &* 83_492_791)) & 0x7fff_ffff
        h = ((h ^ (h >> 13)) &* 1_274_126_177) & 0x7fff_ffff
        return (h ^ (h >> 16)) % 1000
    }

    private static func square(_ degrees: Double, _ side: Int) -> Int {
        let micro = Int((degrees * 1_000_000).rounded())
        return micro >= 0 ? micro / side : -((side - 1 - micro) / side)
    }

    /// A place against the storm's middle, in kilometers along it and across.
    private static func along(_ place: MapPlace) -> (u: Double, v: Double) {
        let x: Double = (place.lon + 79.6) * 84.5
        let y: Double = (place.lat - 40.7) * 111.3
        let c: Double = cos(0.30)
        let s: Double = sin(0.30)
        return (u: x * c + y * s, v: y * c - x * s)
    }

    /// The status of a place in the storm, by the closings file's code; nil for none.
    static func storm(_ place: MapPlace) -> Int? {
        let at = along(place)
        let r: Double = ((at.u / 470) * (at.u / 470) + (at.v / 185) * (at.v / 185)).squareRoot()
        let share: Double = min(max((1.12 - r) / 0.45, 0), 0.94) * 1000
        let x = square(place.lon, 125_000)
        let y = square(place.lat, 125_000)
        guard Double(mix(x, y, 1)) < share else {
            return nil
        }
        switch mix(x, y, 2) {
        case ..<60:
            return 1
        case ..<85:
            return 2
        case ..<110:
            return 3
        default:
            return at.v < -95 + 30 * sin(at.u / 70) ? 1 : 0
        }
    }

    /// The chance of a place, 4 to 6 as the styles color it; nil for none.
    static func chance(_ place: MapPlace) -> Int? {
        let at = along(place)
        let ragged: Double = (Double(mix(square(place.lon, 250_000), square(place.lat, 250_000), 5)) / 1000 - 0.5) * 0.35
        let r: Double = ((at.u / 520) * (at.u / 520) + (at.v / 260) * (at.v / 260)).squareRoot() + ragged
        return r < 0.45 ? 6 : (r < 0.8 ? 5 : (r < 1.15 ? 4 : nil))
    }

    /// Four statuses by three rows round the middle of the window, each a little off the pixels its own way.
    static func lone(round middle: MapPlace, zoom: Double) -> [[MapPlace]] {
        var lists: [[MapPlace]] = [[MapPlace]](repeating: [], count: 7)
        let size: Double = 512 * pow(2, zoom)
        let s: Double = sin(middle.lat * Double.pi / 180)
        let middleY: Double = 0.5 - log((1 + s) / (1 - s)) / (4 * Double.pi)
        let step: (x: Double, y: Double) = zoom < 2.6 ? (x: 68, y: 58) : (x: 92, y: 72)
        for row in 0..<3 {
            for code in 0..<4 {
                let x: Double = (Double(code) - 1.5) * step.x + 0.37 * Double(row) + 0.21 * Double(code)
                let y: Double = Double(row - 1) * step.y + 0.43 * Double(code) + 0.19 * Double(row)
                let down: Double = 0.5 - (middleY + y / size)
                let lat: Double = 90 - 360 * atan(exp(-down * 2 * Double.pi)) / Double.pi
                lists[code].append(MapPlace(lat: lat, lon: middle.lon + x / size * 360))
            }
        }
        return lists
    }

    /// The glow's radius, its strength and its blur, and the point's strength, as the two styles of side/onescreen 9d8d2a894 have them: by zoom,
    /// or one number.
    static let darkBefore: [[Double]] = [[2, 4, 4, 6.5, 6, 10, 9, 16, 12, 22, 16, 28], [2, 0.08, 5, 0.3, 8, 0.55], [1], [2, 0.5, 5, 0.85, 7, 1]]
    static let lightBefore: [[Double]] = [[2, 2.6, 4, 4, 6, 6.2, 9, 10, 12, 13, 16, 17], [2, 0.04, 5, 0.12, 8, 0.2], [0], [2, 0.5, 5, 0.85, 7, 1]]
}

/// From the whole country down to the storm's middle at zoom 7, as evenly as a slow pinch: that place goes straight from where the
/// country's map has it to the middle of the window, and the zoom by the same step each second.
@MainActor final class SightMover: NSObject {
    private let map: MLNMapView
    private let label: UILabel
    private let zoom: Double
    private let seconds: Double
    private let first: CGPoint
    private var began: CFTimeInterval = 0
    private var link: CADisplayLink?
    private var done: (() -> Void)?
    private(set) var lines: [String] = []
    private static let city = SightMover.world(CLLocationCoordinate2D(latitude: 40.4, longitude: -79.9))

    init(_ map: MLNMapView, label: UILabel, from home: CLLocationCoordinate2D, zoom: Double, seconds: Double) {
        self.map = map
        self.label = label
        self.zoom = zoom
        self.seconds = seconds
        let middle = SightMover.world(home)
        let size: Double = 512 * pow(2, zoom)
        first = CGPoint(x: (Double(SightMover.city.x) - Double(middle.x)) * size, y: (Double(SightMover.city.y) - Double(middle.y)) * size)
        super.init()
        label.text = String(format: "zoom %.2f", zoom)
    }

    /// A place on the world from 0 to 1 each way.
    private static func world(_ place: CLLocationCoordinate2D) -> CGPoint {
        let s: Double = sin(place.latitude * Double.pi / 180)
        return CGPoint(x: place.longitude / 360 + 0.5, y: 0.5 - log((1 + s) / (1 - s)) / (4 * Double.pi))
    }

    private static func place(_ spot: CGPoint) -> CLLocationCoordinate2D {
        let y: Double = 0.5 - Double(spot.y)
        return CLLocationCoordinate2D(latitude: 90 - 360 * atan(exp(-y * 2 * Double.pi)) / Double.pi, longitude: (Double(spot.x) - 0.5) * 360)
    }

    func go(_ done: @escaping () -> Void) {
        self.done = done
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func tick(_ link: CADisplayLink) {
        if began == 0 {
            began = link.timestamp
        }
        let passed: Double = link.timestamp - began
        let way: Double = min(1, passed / seconds)
        let now: Double = zoom + (7 - zoom) * way
        let size: Double = 512 * pow(2, now)
        let spot = CGPoint(
            x: Double(SightMover.city.x) - Double(first.x) * (1 - way) / size,
            y: Double(SightMover.city.y) - Double(first.y) * (1 - way) / size
        )
        map.setCenter(SightMover.place(spot), zoomLevel: now, animated: false)
        label.text = String(format: "zoom %.2f", now)
        lines.append(String(format: "%.3f %.4f %.4f", passed, now, map.zoomLevel))
        if way >= 1 {
            link.invalidate()
            self.link = nil
            done?()
            done = nil
        }
    }
}

#endif
