// A try, on one branch only: the app as it is, on the site as it is, told where to look, and what the dots cost.
//   -proof.name <name>      the file Documents/proof/<name>.txt is written at the end
//   -proof.zoom <z>         once the first look is drawn, the map stands at downtown Minneapolis at that zoom
//   -proof.move YES         then the map is moved for eight seconds and the frames are counted
//   -proof.bare YES         the kit's own dots are left out
//   -proof.late YES         the dots are asked for once the app has been quiet for some seconds, so what follows is theirs alone
//   -proof.whole YES        every place in one shape at every zoom, none joined, in place of the kit's own
//   -proof.both YES         the Map tab is opened too, after a while, and the memory is said at the end
import CoreLocation
import Foundation
import MapLibre
import QuartzCore
import SnowlightCore
import UIKit

@MainActor enum DotsProof {
    static let name = UserDefaults.standard.string(forKey: "proof.name")
    static let bare = UserDefaults.standard.bool(forKey: "proof.bare")
    static let late = UserDefaults.standard.bool(forKey: "proof.late")
    static let whole = UserDefaults.standard.bool(forKey: "proof.whole")
    static let both = UserDefaults.standard.bool(forKey: "proof.both")
    static let moves = UserDefaults.standard.bool(forKey: "proof.move")
    static let zoom = UserDefaults.standard.object(forKey: "proof.zoom") == nil ? nil : UserDefaults.standard.double(forKey: "proof.zoom")
    static var lines: [String] = []
    static weak var map: MLNMapView?
    static var stage = 0
    static var putAt = 0.0
    static var asked = 0.0
    static var turns: CFRunLoopObserver?
    static var turnBegan = 0.0
    static var turnWork = 0.0
    static var longest: [(at: Double, took: Double, work: Double)] = []
    static var compiling = 0.0
    static var compiled: [(at: Double, took: Double, id: Int, defines: String)] = []
    static var frames: [(at: Double, encoding: Double, rendering: Double)] = []
    static var drawn: Double?
    static var mover: Mover?

    static func now() -> Double { ProcessInfo.processInfo.systemUptime * 1000 }
    /// What the main thread has worked so far, not waited, in milliseconds.
    static func work() -> Double { Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)) / 1_000_000 }

    static func say(_ line: String) {
        lines.append(String(format: "%8.1f ms  ", now() - start) + line)
        print("proof: " + line)
    }
    static var start = 0.0

    static func footprint() -> String {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let said = withUnsafeMutablePointer(to: &info) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
        }
        return said == KERN_SUCCESS ? String(format: "%.1f MB", Double(info.phys_footprint) / 1_048_576) : "?"
    }

    /// The turns of the main thread's loop, each until it looks for work again.
    static func watchTurns() {
        guard turns == nil else { return }
        let ear = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.allActivities.rawValue, true, 0) { _, activity in
            MainActor.assumeIsolated {
                if activity == .beforeTimers || activity == .beforeWaiting || activity == .exit, turnBegan > 0 {
                    longest.append((turnBegan, now() - turnBegan, work() - turnWork))
                    turnBegan = 0
                }
                if activity == .afterWaiting || activity == .beforeTimers { turnBegan = now(); turnWork = work() }
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), ear, .commonModes)
        turns = ear
    }

    /// Says the longest turns since the last time, and forgets them.
    static func sayTurns(_ of: String) {
        let sorted = longest.sorted { $0.took > $1.took }
        let dearest: [String] = sorted.prefix(6).map { String(format: "%.1f worked %.1f (at %.0f)", $0.took, $0.work, $0.at - start) }
        let worked = longest.map { $0.work }.sorted()
        let over: Int = sorted.filter { $0.took > 8 }.count
        let overWork: Int = worked.filter { $0 > 8 }.count
        say("\(of): main thread turns \(sorted.count), longest \(dearest.joined(separator: ", ")) ms, over 8 ms: \(over); worked over 8 ms: \(overWork), most \(String(format: "%.1f", worked.last ?? 0)), in all \(String(format: "%.0f", worked.reduce(0, +))) ms of \(String(format: "%.0f", longest.map { $0.took }.reduce(0, +)))")
        longest = []
    }

    static func asks(_ view: MLNMapView?, _ points: SchoolPoints) {
        guard name != nil else { return }
        map = view
        if start == 0 {
            start = now()
            watchTurns()
            DispatchQueue.main.asyncAfter(deadline: .now() + 70) { finish("out of time") }
            if both { DispatchQueue.main.asyncAfter(deadline: .now() + 26) { finish("both maps are there") } }
        }
        asked = now()
        longest = []
        say("the dots are asked for; footprint " + footprint())
        if bare {
            sayTurns("before")
            putAt = now()
            stage = 1
            view?.triggerRepaint()
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { idle(nil) }
        }
    }

    static func made() {
        guard name != nil else { return }
        say(String(format: "the source is made: %.1f ms after it was asked for", now() - asked) + "; footprint " + footprint())
        sayTurns("while it was made")
    }

    static func put(_ took: Double) {
        guard name != nil else { return }
        putAt = now()
        frames = []
        drawn = nil
        stage = 1
        say(String(format: "put on the map in %.2f ms of the main thread", took))
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { if stage == 1 { say("not idle after 20 s"); idle(nil) } }
    }

    static func frame(_ encoding: Double, _ rendering: Double, _ fully: Bool) {
        guard name != nil, stage > 0 else { return }
        frames.append((now(), encoding, rendering))
        if fully, drawn == nil {
            drawn = now() - putAt
        }
    }

    static func idle(_ view: MLNMapView?) {
        guard name != nil, let map = map ?? view else { return }
        if both { return }
        if stage == 1 {
            stage = 2
            say(String(format: "idle %.1f ms after", now() - putAt) + (drawn.map { String(format: ", first full frame %.1f ms after", $0) } ?? "") + "; frames " + sums() + "; footprint " + footprint())
            let dear: [String] = frames.sorted { $0.encoding > $1.encoding }.prefix(5).map { String(format: "%.1f (at %.0f)", $0.encoding, $0.at - start) }
            say("the dearest frames: \(dear.joined(separator: ", ")) ms")
            sayTurns("from put to idle")
            if let zoom = zoom {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                    map.setCenter(CLLocationCoordinate2D(latitude: 44.9778, longitude: -93.2650), zoomLevel: zoom, animated: false)
                    stage = 3
                    DispatchQueue.main.asyncAfter(deadline: .now() + 20) { idle(nil) }
                }
            } else if moves {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { move(map) }
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { finish("done") }
            }
        } else if stage == 3 {
            stage = 4
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { finish("done") }
        }
    }

    static func sums() -> String {
        guard !frames.isEmpty else { return "none" }
        let encoding = frames.map { $0.encoding }.sorted(), rendering = frames.map { $0.rendering }.sorted()
        func at(_ all: [Double], _ part: Double) -> Double { all[min(all.count - 1, Int(Double(all.count) * part))] }
        return String(frames.count) + String(format: " (encoding %.3f, 95%% %.3f, most %.3f; rendering %.3f, 95%% %.3f, most %.3f)", at(encoding, 0.5), at(encoding, 0.95), encoding.last!, at(rendering, 0.5), at(rendering, 0.95), rendering.last!)
    }

    static func move(_ map: MLNMapView) {
        stage = 5
        frames = []
        longest = []
        let mover = Mover(map)
        DotsProof.mover = mover
        mover.go { ticks in
            let gaps = zip(ticks.dropFirst(), ticks).map { ($0 - $1) * 1000 }.sorted()
            if !gaps.isEmpty {
                say("moved: " + String(gaps.count) + String(format: " screen turns, %.1f ms, 95%% %.1f, 99%% %.1f, most %.1f", gaps[gaps.count / 2], gaps[Int(Double(gaps.count) * 0.95)], gaps[Int(Double(gaps.count) * 0.99)], gaps.last!)
                    + ", over 20 ms: " + String(gaps.filter { $0 > 20 }.count))
            }
            say("moved: map frames " + sums() + "; footprint " + footprint())
            let all = frames, half = mover.half
            frames = all.filter { $0.at < half }
            say("moved: the country dragged, map frames " + sums())
            frames = all.filter { $0.at >= half }
            say("moved: in and out, map frames " + sums())
            sayTurns("while moved")
            finish("done")
        }
    }

    static func finish(_ how: String) {
        guard stage != 9, let name = name else { return }
        stage = 9
        say("footprint " + footprint())
        for one in compiled {
            let defines = String(one.defines.replacingOccurrences(of: "\n", with: " ").prefix(160))
            say("a shader compiled at \(Int(one.at - start)): \(String(format: "%.1f", one.took)) ms, number \(one.id) \(defines)")
        }
        if let map = map {
            say(String(format: "camera %.5f, %.5f zoom %.3f", map.centerCoordinate.latitude, map.centerCoordinate.longitude, map.zoomLevel))
            say("in view: the archive's dots " + String(map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["school-dots"]).count)
                + ", the kit's shapes " + String(map.visibleFeatures(in: map.bounds, styleLayerIdentifiers: ["school-dust"]).count))
        }
        say(how)
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("proof", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? (lines.joined(separator: "\n") + "\n").write(to: folder.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
    }

    /// The plain way: every place a dot at every zoom.
    nonisolated static func each(_ points: SchoolPoints) async -> MLNShapeSource {
        let spots: [CLLocationCoordinate2D] = points.places.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lon) }
        let shape: MLNPointCollectionFeature = MLNPointCollectionFeature(coordinates: spots, count: UInt(spots.count))
        shape.attributes = ["from": NSNumber(value: 0), "to": NSNumber(value: 24), "places": NSNumber(value: 1)]
        return MLNShapeSource(identifier: MapNames.everySchool, shape: shape, options: [MLNShapeSourceOption.maximumZoomLevel: NSNumber(value: 14), MLNShapeSourceOption.buffer: NSNumber(value: 0)])
    }

    /// Eight seconds: the country dragged about, then in to zoom 6 and out again.
    @MainActor final class Mover: NSObject {
        let map: MLNMapView
        var link: CADisplayLink?
        var ticks: [Double] = []
        var began = 0.0
        var half = 0.0
        var done: (([Double]) -> Void)?
        let from: CLLocationCoordinate2D
        let zoom: Double

        init(_ map: MLNMapView) {
            self.map = map
            from = map.centerCoordinate
            zoom = map.zoomLevel
        }

        func go(_ done: @escaping ([Double]) -> Void) {
            self.done = done
            let link = CADisplayLink(target: self, selector: #selector(tick))
            link.add(to: .main, forMode: .common)
            self.link = link
        }

        @objc func tick(_ link: CADisplayLink) {
            if began == 0 { began = link.timestamp }
            ticks.append(link.timestamp)
            let t = link.timestamp - began
            if t > 8 {
                link.invalidate()
                done?(ticks)
                done = nil
                return
            }
            if t < 4 {
                map.setCenter(CLLocationCoordinate2D(latitude: from.latitude + 4 * sin(t * 3), longitude: from.longitude + 8 * sin(t * 2)), zoomLevel: zoom + 0.6, animated: false)
            } else {
                if half == 0 { half = DotsProof.now() }
                let way = sin((t - 4) / 4 * Double.pi)
                map.setCenter(CLLocationCoordinate2D(latitude: from.latitude + (41 - from.latitude) * way, longitude: from.longitude + (-88 - from.longitude) * way), zoomLevel: zoom + 0.6 + 3.6 * way, animated: false)
            }
        }
    }
}

extension MapHostWatch {
    @objc(mapViewDidFinishRenderingFrame:fullyRendered:renderingStats:)
    func mapViewDidFinishRenderingFrame(_ mapView: MLNMapView, fullyRendered: Bool, renderingStats: MLNRenderingStats) {
        let encoding = renderingStats.encodingTime * 1000, rendering = renderingStats.renderingTime * 1000
        MainActor.assumeIsolated { DotsProof.frame(encoding, rendering, fullyRendered) }
    }

    @objc(mapView:shaderWillCompile:backend:defines:)
    func mapView(_ mapView: MLNMapView, shaderWillCompile id: Int, backend: Int, defines: String) {
        MainActor.assumeIsolated { DotsProof.compiling = DotsProof.now() }
    }

    @objc(mapView:shaderDidCompile:backend:defines:)
    func mapView(_ mapView: MLNMapView, shaderDidCompile id: Int, backend: Int, defines: String) {
        MainActor.assumeIsolated { DotsProof.compiled.append((DotsProof.compiling, DotsProof.now() - DotsProof.compiling, id, defines)) }
    }
}
