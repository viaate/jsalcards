// The picture tour's look at the open iPhone Duo on a phone that has no inner screen. Debug
// builds only.
//
//     -tour.room open    lay the whole app out as on the open Duo on its side, and draw it small
//                        enough for this phone's screen
//     -tour.room folds   the same, and each time the app comes back from the background, or a finger
//                        has stayed on the screen for two seconds, the phone is folded: closed, whose
//                        window is this phone's own, and then open again. The first time it comes back on
//                        a launch with -tour.page over a fixture, that page opens and nothing is folded
//                        (TourDays.swift)
//     -tour.roomSize whole
//                        with either: the room at its own size from the screen's top leading corner,
//                        where the glass panel is, and the rest of it past the screen's edge. Then a
//                        point of the window is that point of the screen, as on every phone. The UI
//                        tests that touch the panel need it: in the room drawn small they never found
//                        the grabber there to be tapped (iOS app run 51200440789, which did not say
//                        why), and no window but the tour's is ever drawn small
//
// No documented command opens the simulated Duo: Apple gives three buttons in Device Hub (Xcode,
// "Interacting with your app in Device Hub"), and GitHub's image runs no such app. So the window
// itself is given the open Duo's room, 951 x 669 points, its regular size classes and the 84
// points its side controls take, and is scaled to the phone it is on. The app then lays itself
// out by what it always reads, its window and its size class, and nothing in it knows of the tour.
// An iPhone stands its tab bar, and a page's own buttons, at the window's foot, where the open Duo has
// nothing: it stands them at its side. So in this room My School has no tab bar and Pick's Continue is
// in the bar at the top, and the page has the whole height a Duo gives it. (Search keeps this phone's
// own field at the foot.) Drawn at its own size it also keeps this phone's inset at the top, so that the
// panel is clear of the clock, which takes the touches there.
//
// What such a picture cannot show is the system's own part: where the open Duo stands the tab bar
// and the time.

#if DEBUG

import SwiftUI
import UIKit

extension Tour {
    /// True on a launch that asks for the open Duo's room.
    static let opensRoom: Bool = {
        guard TourPlan.ofThisLaunch != nil, let room = UserDefaults.standard.string(forKey: "tour.room") else {
            return false
        }
        guard room == "open" || room == "folds" else {
            Tour.note("there is no tour room named " + room)
            return false
        }
        return true
    }()

    /// True where that room is folded and opened again by the app's going away and coming back, and
    /// under a finger that stays.
    static let foldsRoom: Bool = Tour.opensRoom && UserDefaults.standard.string(forKey: "tour.room") == "folds"
}

extension Tour {
    /// True where that room is not drawn small.
    static let keepsRoomSize: Bool = {
        guard Tour.opensRoom, let size = UserDefaults.standard.string(forKey: "tour.roomSize") else {
            return false
        }
        guard size == "whole" else {
            Tour.note("there is no tour room size named " + size)
            return false
        }
        return true
    }()
}

/// In the open Duo's room, a page with no tab bar at the window's foot.
struct TourFreeFoot: ViewModifier {
    func body(content: Content) -> some View {
        if Tour.opensRoom {
            content
                .toolbar(.hidden, for: .tabBar)
        } else {
            content
        }
    }
}

/// Put behind the shell. It draws nothing and takes no touch.
struct TourOpen: UIViewRepresentable {
    func makeUIView(context: Context) -> TourOpenView {
        let view = TourOpenView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        return view
    }

    func updateUIView(_ view: TourOpenView, context: Context) {}
}

/// The view behind `TourOpen`: it gives its window the room once, just after it joins it, and where the
/// launch folds, takes it back and gives it again by turns.
final class TourOpenView: UIView, UIGestureRecognizerDelegate {
    /// How long a finger stays on the screen before the phone is folded under it: longer than any
    /// touch of the UI tests that is not made for this.
    private static let stay: TimeInterval = 2
    private var given = false
    /// The window as this phone gives it, for the fold.
    private var phone: CGRect?
    /// The inset at the room's top: this phone's own where the room is drawn at its own size.
    private var clearTop: CGFloat = 0
    private var isOpen = false
    private var wasAway = false

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard Tour.opensRoom, !given, window != nil else {
            return
        }
        given = true
        if Tour.foldsRoom {
            let center = NotificationCenter.default
            // Both are posted, and heard, on the main thread; the view lives as long as the app.
            _ = center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: OperationQueue.main) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.wasAway = true
                }
            }
            _ = center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: OperationQueue.main) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.cameBack()
                }
            }
            // It hears every touch beside whatever else does, wherever the finger goes, and takes none.
            let finger = UILongPressGestureRecognizer(target: self, action: #selector(TourOpenView.stayed(_:)))
            finger.minimumPressDuration = TourOpenView.stay
            finger.allowableMovement = CGFloat.greatestFiniteMagnitude
            finger.cancelsTouchesInView = false
            finger.delaysTouchesEnded = false
            finger.delegate = self
            window?.addGestureRecognizer(finger)
        }
        // Not inside the layout that is under way.
        DispatchQueue.main.async { [weak self] in
            self?.giveRoom()
        }
    }

    private func cameBack() {
        guard wasAway else {
            return
        }
        wasAway = false
        if Tour.opensPageLate() {
            return
        }
        turn()
    }

    /// A finger has stayed: the phone is folded, or opened, with the finger still down.
    @objc private func stayed(_ finger: UILongPressGestureRecognizer) {
        guard finger.state == UIGestureRecognizer.State.began else {
            return
        }
        // Not inside the touch that is under way.
        DispatchQueue.main.async { [weak self] in
            self?.turn()
        }
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        true
    }

    private func turn() {
        if isOpen {
            fold()
        } else {
            giveRoom()
        }
    }

    /// The closed phone: this one's own window, in the compact width, and its own safe area.
    private func fold() {
        guard let window = window, let whole = phone else {
            return
        }
        isOpen = false
        window.traitOverrides.horizontalSizeClass = UIUserInterfaceSizeClass.compact
        window.traitOverrides.verticalSizeClass = UIUserInterfaceSizeClass.regular
        window.transform = CGAffineTransform.identity
        window.frame = whole
        window.rootViewController?.additionalSafeAreaInsets = UIEdgeInsets.zero
        Tour.note("room: folded, \(whole.width) x \(whole.height) pt")
    }

    private func giveRoom() {
        guard let window = window else {
            return
        }
        isOpen = true
        if phone == nil {
            phone = window.frame
            // Under the clock and the display's own cutout in any case.
            clearTop = Tour.keepsRoomSize ? max(window.safeAreaInsets.top, 54) : 0
        }
        let screen: CGSize = (phone ?? window.frame).size
        let room = CGSize(width: 951, height: 669)
        let scale: CGFloat = Tour.keepsRoomSize ? 1 : min(screen.width / room.width, screen.height / room.height)
        window.traitOverrides.horizontalSizeClass = UIUserInterfaceSizeClass.regular
        window.traitOverrides.verticalSizeClass = UIUserInterfaceSizeClass.regular
        window.bounds = CGRect(origin: CGPoint.zero, size: room)
        window.transform = CGAffineTransform(scaleX: scale, y: scale)
        if Tour.keepsRoomSize {
            window.center = CGPoint(x: room.width / 2, y: room.height / 2)
        } else {
            window.center = CGPoint(x: screen.width / 2, y: screen.height / 2)
        }
        Tour.note("room: the open Duo's, 951 x 669 pt, drawn at \(scale)")
        settle(tries: 3)
    }

    /// Gives the app the open Duo's safe area: the closed Duo's 84 of side controls, and none of
    /// this phone's own insets but `clearTop`. They are read back and put right a few times over, since
    /// what the system keeps of the phone's in a window of another size comes and goes with that size.
    private func settle(tries: Int) {
        guard tries > 0, let root = window?.rootViewController, let page = root.view else {
            if let window = window {
                Tour.note("room: the window's frame is \(window.frame), its safe area \(window.rootViewController?.view.safeAreaInsets ?? UIEdgeInsets.zero)")
            }
            return
        }
        page.layoutIfNeeded()
        let now: UIEdgeInsets = page.safeAreaInsets
        let added: UIEdgeInsets = root.additionalSafeAreaInsets
        root.additionalSafeAreaInsets = UIEdgeInsets(
            top: added.top - now.top + clearTop,
            left: added.left - now.left,
            bottom: added.bottom - now.bottom,
            right: added.right - now.right + 84
        )
        DispatchQueue.main.async { [weak self] in
            self?.settle(tries: tries - 1)
        }
    }
}

#endif
