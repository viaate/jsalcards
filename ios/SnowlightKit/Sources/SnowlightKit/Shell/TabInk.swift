// The chosen tab's ink, in the look of the glass it lies on.
//
// iOS turns the tab bar's glass over by what is under it: dark over the night of "How cooked are you" in the light look, light over
// its snow in the dark one, and the other tabs with it. SwiftUI writes the tabs' tint on the bar as one fixed color of the app's own
// look, and writes it again whenever it draws the tabs, so the chosen tab was black on black there. UIKit tells every view in the bar
// that its tint changed: one unseen view there answers with the same ink as a color that is asked for where it is drawn.

import SwiftUI
import UIKit

/// Behind the tab view, unseen: finds its bar once the window is up.
struct TabInk: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> TabInkFinder {
        TabInkFinder()
    }

    func updateUIViewController(_ finder: TabInkFinder, context: Context) {}
}

final class TabInkFinder: UIViewController {
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard let bar = tabBar(under: view.window?.rootViewController), !bar.subviews.contains(where: { $0 is TabInkHolder }) else {
            return
        }
        bar.addSubview(TabInkHolder())
    }

    private func tabBar(under one: UIViewController?) -> UITabBar? {
        guard let one = one else {
            return nil
        }
        if let tabs = one as? UITabBarController {
            return tabs.tabBar
        }
        for child in one.children {
            if let found = tabBar(under: child) {
                return found
            }
        }
        return nil
    }
}

/// In the bar, with no size of its own.
private final class TabInkHolder: UIView {
    private let ink = UIColor.token(.ink)
    /// Its own writing tells it of a change too.
    private var isWriting = false

    override func didMoveToSuperview() {
        super.didMoveToSuperview()
        write()
    }

    override func tintColorDidChange() {
        super.tintColorDidChange()
        write()
    }

    private func write() {
        guard !isWriting, let bar = superview as? UITabBar else {
            return
        }
        isWriting = true
        bar.tintColor = ink
        isWriting = false
    }
}
