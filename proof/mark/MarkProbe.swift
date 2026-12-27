// A try, on one branch only: for every frame the map draws, where the school is in that frame and where the stem over the
// marker is in what the app hands to the screen with it (after the transaction's commit), with the times.
import Darwin
import MapLibre
import QuartzCore
import SnowlightCore
import SwiftUI
import UIKit

struct MarkSpot: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        MarkProbe.spots.add(view)
        return view
    }

    func updateUIView(_ view: UIView, context: Context) {}
}

enum MarkProbe {
    static let out: String? = ProcessInfo.processInfo.environment["MARK_OUT"]
    nonisolated(unsafe) static let spots = NSHashTable<UIView>.weakObjects()
    nonisolated(unsafe) private static var lines: [String] = []
    nonisolated(unsafe) private static var frame = 0
    private static let queue = DispatchQueue(label: "mark.probe")

    static func drawn(_ map: MLNMapView, at place: MapPlace?) {
        MainActor.assumeIsolated {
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
}
