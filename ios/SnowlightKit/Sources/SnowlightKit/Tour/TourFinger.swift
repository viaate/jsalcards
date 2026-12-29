// For a UI test with a quick finger: how long the app took to hear that the finger was on its way. Debug builds only.
//
//     -tour.finger told   a clear point in the window's corner, "tour-finger" to a UI test, whose value says how many fingers the
//                         app has heard and, of the last, the seconds from the moment it went down, by its touch's own time,
//                         until the app heard of it ten points from there, or heard that it was up again: "3 0.071"
//
// A row that can be held and dragged to its place, and drawn aside to its Delete button, is held once a finger has rested on it for 0.35
// seconds. For the system a finger rests until the app has heard of its moves, and a busy Mac's app hears of them late, all at once:
// then the row was held before the flick that was over long ago was read, and it stays where it is. So Apple's own list does too. A test
// that says what a flick does has to know whether the app was told of one in time (SchoolsTapTests).

#if DEBUG

import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass

extension Tour {
    /// True on a launch that asks for it.
    static let tellsFinger: Bool = TourPlan.ofThisLaunch != nil && UserDefaults.standard.string(forKey: "tour.finger") == "told"
}

/// Put behind the shell. It draws nothing and takes no touch.
struct TourFinger: UIViewRepresentable {
    func makeUIView(context: Context) -> TourFingerView {
        let view = TourFingerView(frame: CGRect.zero)
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        return view
    }

    func updateUIView(_ view: TourFingerView, context: Context) {}
}

/// The view behind `TourFinger`: it has its window hear every finger, once, and stands the point a test reads in it, behind the app.
final class TourFingerView: UIView {
    private let ear = TourEar(target: nil, action: nil)

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if let window = window, ear.view == nil {
            ear.listen(in: window)
        }
    }
}

/// It hears every finger beside whatever else does, wherever it goes, to its end, and takes none.
final class TourEar: UIGestureRecognizer, UIGestureRecognizerDelegate {
    /// How far the system lets a finger stray that rests.
    private static let rest: CGFloat = 10
    /// What a UI test reads.
    let point = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
    private var down: (place: CGPoint, made: TimeInterval)?
    private var fingers = 0

    func listen(in window: UIWindow) {
        cancelsTouchesInView = false
        delaysTouchesEnded = false
        delegate = self
        window.addGestureRecognizer(self)
        point.isUserInteractionEnabled = false
        point.backgroundColor = .clear
        point.isAccessibilityElement = true
        point.accessibilityIdentifier = "tour-finger"
        point.accessibilityValue = "0 0"
        window.insertSubview(point, at: 0)
    }

    // A recognizer hears no more of a finger once another has taken it, as a list's pan takes one that draws a row aside: unless
    // it goes on beside the other. This one does, beside every other, and holds none back.
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
        false
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
        false
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        true
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first {
            down = (touch.location(in: nil), touch.timestamp)
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        if let touch = touches.first, let from = down?.place {
            let now: CGPoint = touch.location(in: nil)
            if hypot(now.x - from.x, now.y - from.y) >= TourEar.rest {
                tell()
            }
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        tell()
        state = .failed
    }

    /// Once for each finger.
    private func tell() {
        guard let made = down?.made else {
            return
        }
        down = nil
        fingers += 1
        let took: TimeInterval = ProcessInfo.processInfo.systemUptime - made
        point.accessibilityValue = "\(fingers) \(took)"
        Tour.note("finger \(fingers) was heard on its way, or up, after \(Int(took * 1000)) ms")
    }
}

#endif
