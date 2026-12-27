// A try, on one branch only: what the engine says of the map's moves, and each real change of the pace the host asks for, with the time.
//   JOIN_OUT (environment)      <it>.said gets a line for each
//   -join.rule old|new|net      old: down at each idle, as before; new: down where a move is over; net: that, and at an idle with no hand on the map
//   -join.torn tab|off          0.6 s after a finger's drag begins, another tab is opened, or no hand may move the map any more
import MapLibre
import QuartzCore
import SwiftUI
import UIKit

extension Notification.Name {
    static let joinTab = Notification.Name("join.tab")
}

enum PaceProbe {
    static let rule: String = UserDefaults.standard.string(forKey: "join.rule") ?? "new"
    static let torn: String = UserDefaults.standard.string(forKey: "join.torn") ?? ""
    nonisolated(unsafe) static var ears: [UIGestureRecognizer] = []
    nonisolated(unsafe) private static var lines: [String] = []
    nonisolated(unsafe) private static var waits = false
    nonisolated(unsafe) private static var tore = false

    static var isHeld: Bool {
        MainActor.assumeIsolated {
            ears.contains { ear in ear.state == .began || ear.state == .changed }
        }
    }

    static func say(_ word: String) {
        guard let out = JoinProbe.out else {
            return
        }
        lines.append(String(format: "%.4f ", CACurrentMediaTime()) + word + (isHeld ? " held" : ""))
        guard !waits else {
            return
        }
        waits = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
            waits = false
            JoinProbe.write(lines.joined(separator: "\n") + "\n", to: out + ".said")
            lines.removeAll()
        }
    }

    /// What the display link itself is asked for, now.
    static func rests(_ map: MLNMapView) {
        MainActor.assumeIsolated {
            say("rate \(map.preferredFramesPerSecond.rawValue)")
        }
    }

    static func begins(_ map: MLNMapView) {
        guard torn != "", !tore, isHeld else {
            return
        }
        tore = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            MainActor.assumeIsolated {
                say("torn: \(torn)")
                if torn == "tab" {
                    NotificationCenter.default.post(name: .joinTab, object: nil)
                } else {
                    map.isScrollEnabled = false
                    map.isZoomEnabled = false
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
            MainActor.assumeIsolated {
                rests(map)
                if torn == "off" {
                    map.isScrollEnabled = true
                    map.isZoomEnabled = true
                }
            }
        }
    }
}
