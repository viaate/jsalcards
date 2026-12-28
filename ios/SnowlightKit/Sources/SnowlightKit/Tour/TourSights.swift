// A try, on one branch only: the app as it is, on the site's own files, shown one place after the other for a picture of each.
//
//     -tour.sights <list>         without -tour.name, so the launch is an ordinary one that reads the site: entries with "/"
//                                 between them, each <name>:<latitude>,<longitude>,<zoom>, or <name>:home for the camera the map
//                                 opens at; ":bare" after either hides the plain dots, ":lit" puts nine made-up lights round
//                                 New York in the place of the real ones and says so on the screen (they stay, so these go
//                                 last); and film:<seconds>, a slow way from
//                                 that camera down to New York at zoom 10
//
// The first waits until every school's dot is on the map and the map is idle. Each then says that it is ready in
// Documents/sights/<number>.txt, and goes on once the script has put <number>.go beside it.

#if DEBUG

import CoreLocation
import Foundation
import MapLibre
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
    static func dotsArePut(on map: MLNMapView?) {
        guard list != nil, let map = map else {
            return
        }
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
        while now() - start < 90, !FileManager.default.fileExists(atPath: go) {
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
            if parts[0] == "film" {
                await film(number, seconds: Double(parts[1]) ?? 30, on: map, from: home, zoom: homeZoom)
                continue
            }
            let isBare = parts.count > 2 && parts[2] == "bare"
            if parts.count > 2, parts[2] == "lit" {
                putMadeUpLights(on: map)
            }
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
            map.triggerRepaint()
            let took = await rest(after: before)
            await pause(0.4)
            var lines = [parts[0], camera(map)]
            lines.append(took.map { seconds in String(format: "idle after %.2f s", seconds) } ?? "NOT IDLE after 25 s")
            lines.append(String(format: "window %.1f %.1f", Double(map.bounds.width), Double(map.bounds.height)))
            lines.append("every school's dot put on the map: " + String(timesPut) + " time(s)")
            lines.append("dots of the archive in view: " + String(map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["school-dots"]).count))
            lines.append("lights in view: " + String(map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["lights-dot"]).count))
            say(number, lines)
            await turn(number)
        }
        Tour.note("the sights are done")
    }

    /// Nine places nobody chose for a school: four closed, three delayed, one remote and one early, some in the crowd and
    /// some out of it.
    private static let madeUp: [(code: Int, places: [(Double, Double)])] = [
        (code: 0, places: [(40.745, -73.955), (40.660, -73.950), (40.950, -74.250), (40.550, -74.450)]),
        (code: 1, places: [(40.830, -73.900), (40.780, -73.350), (41.150, -73.750)]),
        (code: 2, places: [(40.700, -74.150)]),
        (code: 3, places: [(40.350, -74.150)]),
    ]
    private static var note: UILabel?

    private static func putMadeUpLights(on map: MLNMapView) {
        guard let source = map.style?.source(withIdentifier: MapNames.lights) as? MLNShapeSource else {
            Tour.note("no source for the made-up lights")
            return
        }
        var shapes: [MLNShape & MLNFeature] = []
        for group in madeUp {
            let spots: [CLLocationCoordinate2D] = group.places.map { place in
                CLLocationCoordinate2D(latitude: place.0, longitude: place.1)
            }
            let shape: MLNPointCollectionFeature = MLNPointCollectionFeature(coordinates: spots, count: UInt(spots.count))
            shape.attributes = [MapNames.light: NSNumber(value: group.code)]
            shapes.append(shape)
        }
        source.shape = MLNShapeCollectionFeature(shapes: shapes)
        if note == nil {
            let label = UILabel(frame: CGRect(x: 16, y: 190, width: 250, height: 26))
            label.font = UIFont.systemFont(ofSize: 15, weight: UIFont.Weight.semibold)
            label.textColor = UIColor.white
            label.backgroundColor = UIColor.black
            label.textAlignment = NSTextAlignment.center
            label.text = "TEST LIGHTS, NOT REAL"
            map.superview?.addSubview(label)
            note = label
        }
    }

    private static func film(_ number: Int, seconds: Double, on map: MLNMapView, from home: CLLocationCoordinate2D, zoom: Double) async {
        for name in [MapNames.everySchool, "school-dots", "school-light"] {
            layer(map, name)?.isVisible = true
        }
        let before = idles
        map.setCenter(home, zoomLevel: zoom, animated: false)
        map.triggerRepaint()
        _ = await rest(after: before)
        let label = UILabel(frame: CGRect(x: 16, y: 190, width: 110, height: 26))
        label.font = UIFont.monospacedDigitSystemFont(ofSize: 15, weight: UIFont.Weight.semibold)
        label.textColor = UIColor.white
        label.backgroundColor = UIColor.black
        label.textAlignment = NSTextAlignment.center
        map.superview?.addSubview(label)
        let mover = SightMover(map, label: label, from: home, zoom: zoom, seconds: seconds)
        TourSights.mover = mover
        say(number, ["film", "ready"])
        await turn(number)
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            mover.go {
                done.resume()
            }
        }
        await pause(2)
        let text = mover.lines.joined(separator: "\n") + "\n"
        try? Data(text.utf8).write(to: folder.appendingPathComponent("film-done.txt"), options: .atomic)
        await pause(3)
        label.removeFromSuperview()
        TourSights.mover = nil
    }
}

/// From the whole country down to New York at zoom 10, as evenly as a slow pinch: the city goes straight from where the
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
    private static let city = SightMover.world(CLLocationCoordinate2D(latitude: 40.71, longitude: -74.01))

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
        let now: Double = zoom + (10 - zoom) * way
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
