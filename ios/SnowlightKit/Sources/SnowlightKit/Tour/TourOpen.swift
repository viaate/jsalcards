// The picture tour's look at the open iPhone Duo on a phone that has no inner screen. Debug
// builds only.
//
//     -tour.room open    lay the whole app out as on the open Duo on its side, and draw it small
//                        enough for this phone's screen
//
// No documented command opens the simulated Duo: Apple gives three buttons in Device Hub (Xcode,
// "Interacting with your app in Device Hub"), and GitHub's image runs no such app. So the window
// itself is given the open Duo's room, 951 x 669 points, its regular size classes and the 84
// points its side controls take, and is scaled to the phone it is on. The app then lays itself
// out by what it always reads, its window and its size class, and nothing in it knows of the tour.
// An iPhone stands its tab bar, and a page's own buttons, at the window's foot, where the open Duo has
// nothing: it stands them at its side. So in this room My School has no tab bar and Pick's Continue is
// in the bar at the top, and the page has the whole height a Duo gives it. (Search keeps this phone's
// own field at the foot.)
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
        guard room == "open" else {
            Tour.note("there is no tour room named " + room)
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

/// The view behind `TourOpen`: it gives its window the room once, just after it joins it.
final class TourOpenView: UIView {
    private var given = false

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard Tour.opensRoom, !given, window != nil else {
            return
        }
        given = true
        // Not inside the layout that is under way.
        DispatchQueue.main.async { [weak self] in
            self?.giveRoom()
        }
    }

    private func giveRoom() {
        guard let window = window else {
            return
        }
        let screen: CGSize = window.bounds.size
        let room = CGSize(width: 951, height: 669)
        let scale: CGFloat = min(screen.width / room.width, screen.height / room.height)
        window.traitOverrides.horizontalSizeClass = UIUserInterfaceSizeClass.regular
        window.traitOverrides.verticalSizeClass = UIUserInterfaceSizeClass.regular
        window.bounds = CGRect(origin: CGPoint.zero, size: room)
        window.transform = CGAffineTransform(scaleX: scale, y: scale)
        window.center = CGPoint(x: screen.width / 2, y: screen.height / 2)
        Tour.note("room: the open Duo's, 951 x 669 pt, drawn at \(scale)")
        settle(tries: 3)
    }

    /// Gives the app the open Duo's safe area: the closed Duo's 84 of side controls, and none of
    /// this phone's own insets. They are read back and put right a few times over, since what the
    /// system keeps of the phone's in a window smaller than its screen comes and goes with its size.
    private func settle(tries: Int) {
        guard tries > 0, let root = window?.rootViewController, let page = root.view else {
            return
        }
        page.layoutIfNeeded()
        let now: UIEdgeInsets = page.safeAreaInsets
        let added: UIEdgeInsets = root.additionalSafeAreaInsets
        root.additionalSafeAreaInsets = UIEdgeInsets(
            top: added.top - now.top,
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
