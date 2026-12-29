// A try, on one branch only: the app as it is, on the site's own files, shown one place after the other for a picture of each.
//
//     -tour.sights <list>         without -tour.name, so the launch is an ordinary one that reads the site: entries with "/"
//                                 between them, each <name>:<latitude>,<longitude>,<zoom>[:<what>], where <what> is any of these
//                                 with "+" between them:
//                                   none      no light at all
//                                   lone      six schools far from each other, the four statuses among them
//                                   town      three towns whose every school is lit, and nothing round them
//                                   storm     a made-up storm: some 6,000 schools by a rule on their places alone
//                                   chances   a made-up region of tomorrow's chances, some 23,000 schools
//                                   both      the same with every fortieth of them posted
//                                   t<n>      those in Documents/lights/t<n>.txt, a longitude, a latitude and a status a line; s<n> the same
//                                   site      with nothing of the app's own for few lights (State/GlowFew.swift): the light as it was
//                                   before    the circles the lights were until now, and are on a phone that refuses the light
//                                   app       with all that the app has over its map; without it the map alone
//                                   narrow    the map in another size, as on a phone that is folded
//                                   rest      once the light's pictures were given back
//                                 and film:<seconds>:<what>, a slow way from the country down to that storm, back out and to and
//                                 fro over it, and then some schools that have just closed; pace:<seconds>:<what>, the same with
//                                 nobody filming
//     -tour.refuse YES            the light's programs do not compile
//
// The lights are none of the site's: they go in the place of the real ones, and the screen says so. The first sight waits until every
// school's dot is on the map and the map is idle. Each then says that it is ready in Documents/sights/<number>.txt, and goes on
// once the script has put <number>.go beside it.

#if DEBUG

import CoreLocation
import Foundation
import MapLibre
import Metal
import SnowlightCore
import UIKit

/// A layer that draws nothing and hears how long the graphics took for each of the engine's frames.
final class SightClock: MLNCustomStyleLayer {
    private static let lock = NSLock()
    private static var took: [Double] = []

    override func preDraw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        commandBuffer?.addCompletedHandler { done in
            let seconds: Double = done.gpuEndTime - done.gpuStartTime
            SightClock.lock.lock()
            SightClock.took.append(seconds * 1000)
            SightClock.lock.unlock()
        }
    }

    override func draw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
    }

    /// What was heard since it was asked last, in milliseconds.
    static func heard() -> [Double] {
        lock.lock()
        defer {
            lock.unlock()
        }
        let all = took
        took = []
        return all
    }
}

@MainActor enum TourSights {
    static let list: String? = {
        let all = ProcessInfo.processInfo.arguments
        guard let at = all.firstIndex(of: "-tour.sights"), at + 1 < all.count else {
            return nil
        }
        return all[at + 1]
    }()

    private static weak var map: MLNMapView?
    private static weak var glow: MapGlow?
    private static var points: SchoolPoints?
    private static var begun = false
    private static var idles = 0
    private static var lastIdle: TimeInterval = 0
    private static var timesPut = 0
    private static var mover: SightMover?
    /// What the engine said of each frame since it was asked last: the milliseconds of its two halves on the main thread, and its calls.
    private static var frames: [(encoding: Double, rendering: Double, calls: Int)] = []

    private static func now() -> TimeInterval {
        ProcessInfo.processInfo.systemUptime
    }

    private static let folder: URL = {
        let place = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("sights", isDirectory: true)
        try? FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
        return place
    }()

    /// Every school's dot is on the map now.
    static func dotsArePut(_ points: SchoolPoints, on map: MLNMapView?, glow: MapGlow?) {
        guard list != nil, let map = map else {
            return
        }
        self.points = points
        self.map = map
        self.glow = glow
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

    static func drew(encoding: Double, rendering: Double, calls: Int) {
        if list != nil {
            frames.append((encoding: encoding * 1000, rendering: rendering * 1000, calls: calls))
        }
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

    /// The middle one of some numbers, the one that 95 of 100 stay under, and the most.
    static func spread(_ all: [Double]) -> String {
        guard !all.isEmpty else {
            return "none"
        }
        let sorted = all.sorted()
        return String(format: "middle %.2f, 95%% under %.2f, most %.2f, of %d", sorted[sorted.count / 2], sorted[min(sorted.count - 1, sorted.count * 95 / 100)], sorted[sorted.count - 1], sorted.count)
    }

    private static func clear() {
        frames = []
        _ = SightClock.heard()
    }

    private static func times() -> [String] {
        let all = frames
        return [
            "graphics, ms a frame: " + spread(SightClock.heard()),
            "encoding, ms a frame: " + spread(all.map { $0.encoding }),
            "rendering, ms a frame: " + spread(all.map { $0.rendering }),
            "draw calls: " + spread(all.map { Double($0.calls) }),
        ]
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
        let device = MTLCreateSystemDefaultDevice()
        Tour.note("the graphics: " + (device?.name ?? "none") + ", Apple 2 to 7: "
            + [MTLGPUFamily.apple2, .apple3, .apple4, .apple5, .apple6, .apple7].map { family in device?.supportsFamily(family) == true ? "yes" : "no" }.joined(separator: " "))
        for (number, entry) in list.split(separator: "/").enumerated() {
            let parts = entry.split(separator: ":").map { part in String(part) }
            guard parts.count > 1 else {
                continue
            }
            let what = parts.count > 2 ? parts[2].split(separator: "+").map { one in String(one) } : []
            // Anywhere on the world, as the site's own map is set for its pictures.
            map.minimumZoomLevel = 0
            map.maximumScreenBounds = MLNCoordinateBounds(sw: CLLocationCoordinate2D(latitude: -85, longitude: -180), ne: CLLocationCoordinate2D(latitude: 85, longitude: 180))
            if let style = map.style, style.layer(withIdentifier: "sight-clock") == nil {
                style.addLayer(SightClock(identifier: "sight-clock"))
            }
            if parts[0] == "film" || parts[0] == "pace" {
                chrome(hides: true, over: map)
                await film(number, name: parts[0], seconds: Double(parts[1]) ?? 30, what: what, on: map, from: home, zoom: homeZoom)
                continue
            }
            let isBare = !what.contains("app")
            let whole = map.superview?.bounds ?? map.frame
            let frame = what.contains("narrow") ? CGRect(x: 40, y: 180, width: 300, height: 520) : whole
            if map.frame != frame {
                map.frame = frame
            }
            let before = idles
            let numbers = parts[1].split(separator: ",").compactMap { number in Double(number) }
            if numbers.count == 3 {
                map.setCenter(CLLocationCoordinate2D(latitude: numbers[0], longitude: numbers[1]), zoomLevel: numbers[2], animated: false)
            } else {
                map.setCenter(home, zoomLevel: homeZoom, animated: false)
            }
            await light(what, on: map, y: isBare ? 64 : 130)
            if what.contains("rest") {
                glow?.rest()
            }
            map.triggerRepaint()
            let took = await rest(after: before)
            chrome(hides: isBare, over: map)
            await pause(0.3)
            clear()
            // Nothing moves now, so nothing is to be drawn.
            await pause(0.7)
            let atRest = frames.count
            // And what a frame costs that the engine is asked for again and again, from the same camera and from others.
            var lines = [parts[0], camera(map)]
            lines.append(took.map { seconds in String(format: "idle after %.2f s", seconds) } ?? "NOT IDLE after 25 s")
            lines.append(String(format: "window %.1f %.1f", Double(map.bounds.width), Double(map.bounds.height)))
            lines.append("every school's dot put on the map: " + String(timesPut) + " time(s)")
            lines.append("drawn as: " + (glow?.triedStand ?? "no glow"))
            lines.append("frames drawn in 0.7 s at rest: " + String(atRest))
            lines.append(contentsOf: put)
            say(number, lines)
            await turn(number)
        }
        Tour.note("the sights are done")
    }

    /// Hides what lies over the map, or shows it again: every layer in front of the map's own, up to the window.
    private static func chrome(hides: Bool, over map: MLNMapView) {
        var at: CALayer? = map.superview?.layer
        // The map's own holder has the map, the element VoiceOver finds and the try's words.
        while let layer = at, let over = layer.superlayer {
            var isAbove = false
            for one in over.sublayers ?? [] {
                if one === layer {
                    isAbove = true
                } else if isAbove {
                    one.isHidden = hides
                }
            }
            at = over
        }
    }

    private static var note: UILabel?
    /// What was put on the map last.
    private static var put: [String] = []
    private static var putWhat = ""
    /// Whether the map shows the made-up lights, so that no real one goes over them.
    static var holdsLights: Bool {
        !putWhat.isEmpty
    }

    private static func lists(_ kind: String) async -> (live: MapLive, took: Double) {
        let points = self.points
        return await Task.detached { () -> (live: MapLive, took: Double) in
            var lists: [[(school: Int, place: MapPlace)]] = [[(school: Int, place: MapPlace)]](repeating: [], count: 7)
            for (school, place) in (points?.each ?? []).enumerated() {
                switch kind {
                case "storm", "storm-more":
                    if let code = TestLights.storm(place) {
                        lists[code].append((school: school, place: place))
                    } else if kind == "storm-more", TestLights.late(place) {
                        lists[0].append((school: school, place: place))
                    }
                case "town":
                    if let code = TestLights.town(place, school: school) {
                        lists[code].append((school: school, place: place))
                    }
                case "chances", "both":
                    if kind == "both", school % 40 == 0, TestLights.chance(place) != nil {
                        lists[school % 80 == 0 ? 0 : 1].append((school: school, place: place))
                    } else if let code = TestLights.chance(place) {
                        lists[code].append((school: school, place: place))
                    }
                default:
                    break
                }
            }
            if TestLights.isListed(kind) {
                let text = (try? String(contentsOf: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("lights/" + kind + ".txt"), encoding: .utf8)) ?? ""
                lists = TestLights.listed(text)
            }
            if kind == "lone" {
                for (at, one) in TestLights.lone.enumerated() {
                    lists[one.code].append((school: at, place: MapPlace(lat: one.lat, lon: one.lon)))
                }
            }
            let start = ProcessInfo.processInfo.systemUptime
            let live = MapLive.tried(lists)
            return (live: live, took: ProcessInfo.processInfo.systemUptime - start)
        }.value
    }

    /// The lights of a sight, as light or as the circles.
    private static func light(_ what: [String], on map: MLNMapView, y: CGFloat) async {
        glow?.tried(circles: what.contains("before"))
        let kind = what.first { one in ["none", "lone", "town", "storm", "storm-more", "chances", "both"].contains(one) || TestLights.isListed(one) } ?? "none"
        let isSite = what.contains("site")
        say(kind == "none" ? nil : "TEST LIGHTS, NOT REAL", over: map, y: y)
        guard kind + (isSite ? " as the site" : "") != putWhat else {
            return
        }
        putWhat = kind + (isSite ? " as the site" : "")
        GlowTried.asTheSite = isSite
        let made = await lists(kind)
        glow?.show(made.live)
        var codes = [Int](repeating: 0, count: 7)
        for group in made.live.drawn {
            codes[group.light] += group.places.count
        }
        put = ["lights: " + putWhat + ", " + String(codes.reduce(0, +)) + " by code " + codes.map { String($0) }.joined(separator: " ")]
        put.append(String(format: "their crowds counted in %.1f ms", made.took * 1000))
        // Until they are packed.
        await pause(0.3)
    }

    private static func say(_ words: String?, over map: MLNMapView, y: CGFloat) {
        if note == nil {
            let label = UILabel(frame: CGRect.zero)
            label.font = UIFont.systemFont(ofSize: 15, weight: UIFont.Weight.semibold)
            label.textColor = UIColor.white
            label.backgroundColor = UIColor.black
            label.textAlignment = NSTextAlignment.center
            map.superview?.addSubview(label)
            note = label
        }
        note?.frame = CGRect(x: 76, y: y, width: 250, height: 26)
        note?.text = words
        note?.isHidden = words == nil
    }

    private static func film(_ number: Int, name: String, seconds: Double, what: [String], on map: MLNMapView, from home: CLLocationCoordinate2D, zoom: Double) async {
        if let whole = map.superview?.bounds, map.frame != whole {
            map.frame = whole
        }
        let before = idles
        map.setCenter(home, zoomLevel: zoom, animated: false)
        await light(what, on: map, y: 64)
        map.triggerRepaint()
        _ = await rest(after: before)
        let label = UILabel(frame: CGRect(x: 146, y: 780, width: 110, height: 26))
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
        // As while a hand moves it.
        map.preferredFramesPerSecond = MLNMapViewPreferredFramesPerSecond.maximum
        clear()
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            mover.go {
                done.resume()
            }
        }
        var lines = [name + " " + what.joined(separator: "+") + ", drawn as " + (glow?.triedStand ?? "no glow"), "between two turns, ms: " + spread(mover.turns)]
        lines.append(contentsOf: times())
        await pause(1.5)
        if name == "film" {
            // Some schools close now.
            label.text = "just closed"
            await light(["storm-more"] + what.filter { $0 == "before" }, on: map, y: 64)
            await pause(3)
            lines.append("with the schools that had just closed:")
            lines.append(contentsOf: times())
            // The same close up, where the plain dots have a soft light of their own that a lit one gives up.
            label.text = "close up"
            let idle = idles
            map.setCenter(CLLocationCoordinate2D(latitude: 41.24, longitude: -80.82), zoomLevel: 11.2, animated: false)
            await light(["storm"] + what.filter { $0 == "before" }, on: map, y: 64)
            _ = await rest(after: idle)
            await pause(1.5)
            clear()
            label.text = "just closed"
            await light(["storm-more"] + what.filter { $0 == "before" }, on: map, y: 64)
            await pause(3)
            lines.append("the same close up:")
            lines.append(contentsOf: times())
        }
        await pause(1)
        clear()
        await pause(1)
        lines.append("frames drawn in 1 s at rest: " + String(frames.count))
        let text = (lines + mover.lines).joined(separator: "\n") + "\n"
        Tour.note(lines.joined(separator: "; "))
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
    /// Whether a kind is one of those written down, place by place.
    static func isListed(_ kind: String) -> Bool {
        (kind.hasPrefix("t") || kind.hasPrefix("s")) && Int(kind.dropFirst()) != nil
    }

    static func listed(_ text: String) -> [[(school: Int, place: MapPlace)]] {
        var lists: [[(school: Int, place: MapPlace)]] = [[(school: Int, place: MapPlace)]](repeating: [], count: 7)
        for (at, line) in text.split(separator: "\n").enumerated() {
            let numbers = line.split(separator: " ").compactMap { Double($0) }
            if numbers.count == 3 {
                lists[Int(numbers[2])].append((school: at, place: MapPlace(lat: numbers[1], lon: numbers[0])))
            }
        }
        return lists
    }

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

    /// Six schools far from each other.
    static let lone: [(lon: Double, lat: Double, code: Int)] = [
        (-93.265, 44.978, 0), (-104.99, 39.74, 1), (-84.39, 33.75, 2), (-119.77, 36.74, 3), (-96.8, 32.78, 0), (-73.75, 42.65, 0),
    ]

    private static func away(_ place: MapPlace, _ lon: Double, _ lat: Double) -> Double {
        let x: Double = (place.lon - lon) * 111.3 * cos(lat * Double.pi / 180)
        let y: Double = (place.lat - lat) * 111.3
        return (x * x + y * y).squareRoot()
    }

    /// Three towns: one all closed, one all delayed, one with every status.
    static func town(_ place: MapPlace, school: Int) -> Int? {
        if away(place, -93.09, 44.95) < 16 {
            return 0
        }
        if away(place, -90.2, 38.65) < 9 {
            return 1
        }
        guard away(place, -87.9, 43.04) < 11 else {
            return nil
        }
        return school % 7 == 0 ? 3 : (school % 5 == 0 ? 2 : 0)
    }

    /// The schools that close while the film runs.
    static func late(_ place: MapPlace) -> Bool {
        away(place, -80.9, 41.6) < 45
    }
}

/// From the whole country down to the storm at zoom 6, as evenly as a slow pinch, back out to 4, and there to and fro.
@MainActor final class SightMover: NSObject {
    private let map: MLNMapView
    private let label: UILabel
    private let zoom: Double
    private let seconds: Double
    private let first: CGPoint
    private var began: CFTimeInterval = 0
    private var last: CFTimeInterval = 0
    private var link: CADisplayLink?
    private var done: (() -> Void)?
    private(set) var lines: [String] = []
    /// The milliseconds between two turns of the display.
    private(set) var turns: [Double] = []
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
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func tick(_ link: CADisplayLink) {
        if began == 0 {
            began = link.timestamp
        } else {
            turns.append((link.timestamp - last) * 1000)
        }
        last = link.timestamp
        let passed: Double = link.timestamp - began
        let way: Double = min(1, passed / seconds)
        // How far the city is from where the country has it, the zoom, and how far a finger has dragged.
        let near: Double = min(1, way / 0.45)
        var now: Double = zoom + (6 - zoom) * near
        var dragged = CGPoint.zero
        if way > 0.45 {
            let out: Double = min(1, (way - 0.45) / 0.15)
            now = 6 - 2 * out
            let drag: Double = max(0, way - 0.6) / 0.4
            dragged = CGPoint(x: 150 * sin(drag * 4 * Double.pi), y: 90 * sin(drag * 6 * Double.pi))
        }
        let size: Double = 512 * pow(2, now)
        let spot = CGPoint(
            x: Double(SightMover.city.x) - (Double(first.x) * (1 - near) + Double(dragged.x)) / size,
            y: Double(SightMover.city.y) - (Double(first.y) * (1 - near) + Double(dragged.y)) / size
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
