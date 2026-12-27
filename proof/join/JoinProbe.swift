// A try, on one branch only: for every frame the map draws, where the school is in that frame and where the stem over the marker is in
// what the app hands to the screen with it (after the transaction's commit), with the times; and the country moved about on the Map tab.
//   JOIN_OUT (environment)   the file each frame's line goes to
//   -join.bare YES           the kit's own dots are left out
//   -join.loose YES          the engine is given no view of its own, so its frames wait for nothing
//   -join.tab YES            the Map tab is opened after a while, stands at the whole country, and is moved for eight seconds
import Darwin
import MapLibre
import QuartzCore
import SnowlightCore
import SwiftUI
import UIKit

struct JoinSpot: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        JoinProbe.spots.add(view)
        return view
    }

    func updateUIView(_ view: UIView, context: Context) {}
}

enum JoinProbe {
    static let out: String? = ProcessInfo.processInfo.environment["JOIN_OUT"]
    static let bare = UserDefaults.standard.bool(forKey: "join.bare")
    static let loose = UserDefaults.standard.bool(forKey: "join.loose")
    static let tab = UserDefaults.standard.bool(forKey: "join.tab")
    nonisolated(unsafe) static let spots = NSHashTable<UIView>.weakObjects()
    nonisolated(unsafe) static weak var country: MLNMapView?
    nonisolated(unsafe) private static var lines: [String] = []
    nonisolated(unsafe) private static var frame = 0
    nonisolated(unsafe) private static var mover: JoinMover?
    private static let queue = DispatchQueue(label: "join.probe")

    static func drawn(_ map: MLNMapView, at place: MapPlace?, isTab: Bool) {
        MainActor.assumeIsolated {
            if isTab {
                country = map
            }
            look(map, at: place)
        }
    }

    @MainActor
    private static func look(_ map: MLNMapView, at place: MapPlace?) {
        guard let out = out, let place = place, let window = map.window else {
            return
        }
        let coordinate = CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
        let at: CGPoint = map.convert(map.convert(coordinate, toPointTo: map), to: window)
        frame += 1
        let number = frame
        let began: CFTimeInterval = CACurrentMediaTime()
        let zoom = map.zoomLevel
        after {
            let seen: [CGPoint] = spots.allObjects.filter { $0.window === window }.map { view in
                view.convert(CGPoint(x: view.bounds.midX, y: view.bounds.midY), to: window)
            }
            let one: CGPoint = seen.first ?? CGPoint(x: -9999, y: -9999)
            let now: CFTimeInterval = CACurrentMediaTime()
            let cpu: UInt64 = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
            lines.append("\(number) \(began) \(now) \(cpu) \(at.x) \(at.y) \(one.x) \(one.y) \(zoom) \(seen.count)")
            if number % 60 == 0 {
                save(out)
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    if frame == number {
                        save(out)
                    }
                }
            }
        }
    }

    private static func save(_ out: String) {
        let text = lines.joined(separator: "\n") + "\n"
        lines.removeAll()
        write(text, to: out)
    }

    static func write(_ text: String, to out: String) {
        queue.async {
            guard let data = text.data(using: .utf8) else {
                return
            }
            if let file = FileHandle(forWritingAtPath: out) {
                file.seekToEndOfFile()
                file.write(data)
                try? file.close()
            } else {
                FileManager.default.createFile(atPath: out, contents: data)
            }
        }
    }

    private typealias Add = @convention(c) (AnyClass, Selector, @escaping @convention(block) () -> Void, UInt32) -> Void

    /// Once the transaction that is being made now is handed over: what the views' layers then say is what the screen gets.
    private static func after(_ work: @escaping () -> Void) {
        let name = NSSelectorFromString("addCommitHandler:forPhase:")
        if let method = class_getClassMethod(CATransaction.self, name) {
            unsafeBitCast(method_getImplementation(method), to: Add.self)(CATransaction.self, name, work, 2)
        } else {
            DispatchQueue.main.async(execute: work)
        }
    }

    static func footprint() -> String {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let said = withUnsafeMutablePointer(to: &info) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
        }
        return said == KERN_SUCCESS ? String(format: "%.1f MB", Double(info.phys_footprint) / 1_048_576) : "?"
    }

    /// The Map tab is there: the whole country, still for a picture, then moved, then still again.
    @MainActor
    static func moveCountry() async {
        guard let out = out, let map = country else {
            return
        }
        map.setCenter(CLLocationCoordinate2D(latitude: 38.5, longitude: -96.5), zoomLevel: map.minimumZoomLevel, animated: false)
        try? await Task.sleep(for: .seconds(4))
        write("still, zoom \(map.zoomLevel), footprint \(footprint())\n", to: out + ".still")
        try? await Task.sleep(for: .seconds(4))
        let mover = JoinMover(map)
        JoinProbe.mover = mover
        await mover.go()
        try? await Task.sleep(for: .seconds(1))
        var text = "moved, footprint \(footprint())\n"
        text += "from \(mover.began) half \(mover.half) to \(mover.ended)\n"
        text += "knot: \(map.annotations?.count ?? 0)\n"
        text += "ticks " + mover.ticks.map { String(format: "%.2f", ($0 - mover.began) * 1000) }.joined(separator: " ") + "\n"
        write(text, to: out + ".moved")
    }
}

/// Eight seconds: the country dragged about, then in to zoom 6 and out again.
@MainActor
final class JoinMover: NSObject {
    let map: MLNMapView
    var ticks: [Double] = []
    var began = 0.0
    var half = 0.0
    var ended = 0.0
    private var done: CheckedContinuation<Void, Never>?
    private let from: CLLocationCoordinate2D
    private let zoom: Double

    init(_ map: MLNMapView) {
        self.map = map
        from = map.centerCoordinate
        zoom = map.zoomLevel
    }

    func go() async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            self.done = done
            CADisplayLink(target: self, selector: #selector(tick)).add(to: .main, forMode: .common)
        }
    }

    @objc func tick(_ link: CADisplayLink) {
        if began == 0 {
            began = link.timestamp
        }
        ticks.append(link.timestamp)
        let t = link.timestamp - began
        if t > 8 {
            ended = link.timestamp
            link.invalidate()
            done?.resume()
            done = nil
            return
        }
        if t < 4 {
            map.setCenter(CLLocationCoordinate2D(latitude: from.latitude + 4 * sin(t * 3), longitude: from.longitude + 8 * sin(t * 2)), zoomLevel: zoom + 0.6, animated: false)
        } else {
            if half == 0 {
                half = link.timestamp
            }
            let way = sin((t - 4) / 4 * Double.pi)
            map.setCenter(CLLocationCoordinate2D(latitude: from.latitude + (41 - from.latitude) * way, longitude: from.longitude + (-88 - from.longitude) * way), zoomLevel: zoom + 0.6 + 3.6 * way, animated: false)
        }
    }
}
