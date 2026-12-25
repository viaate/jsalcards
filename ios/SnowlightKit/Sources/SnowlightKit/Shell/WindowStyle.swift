// The app's look, set on the window; the two choices Settings keeps on the phone (the look
// and, on an iPhone Duo, the Outside screen layout); and the Call it game kept there (R36):
// the one view file that holds the settings store.
//
// The choice (System, Light, Dark) is kept on the phone and applied to the window itself,
// not to a view: everything in a window follows the window, sheets, menus and alerts
// included, and going back to System takes effect at once, with no relaunch.

import Combine
import Foundation
import SnowlightCore
import SwiftUI
import UIKit

/// The appearance choice, as the app holds it while it runs.
final class AppearanceStore: ObservableObject {
    /// The choice now in force.
    @Published private(set) var choice: AppearanceChoice

    private let store: UserDefaults

    init(store: UserDefaults = .standard) {
        self.store = store
        choice = AppearanceChoice.kept(in: store)
    }

    /// Changes the look of the whole app at once and keeps the choice on the phone. The
    /// one call that does: the Settings tiles make it, and so does the debug tour.
    func choose(_ newChoice: AppearanceChoice) {
        newChoice.keep(in: store)
        choice = newChoice
    }
}

/// The Outside screen choice, as the app holds it while it runs. Kept in the same settings
/// store as the look, through SnowlightCore. Only an iPhone Duo shows the row that changes
/// it; on any other phone it is never read.
final class OutsideScreenStore: ObservableObject {
    /// The choice now in force.
    @Published private(set) var choice: OutsideScreenChoice

    private let store: UserDefaults

    init(store: UserDefaults = .standard) {
        self.store = store
        choice = OutsideScreenChoice.kept(in: store)
    }

    /// Changes the layout at once and keeps the choice on the phone. The one call that
    /// does: the Outside screen tiles make it.
    func choose(_ newChoice: OutsideScreenChoice) {
        newChoice.keep(in: store)
        choice = newChoice
    }
}

/// The Call it game, as the app holds it while it runs (SnowlightCore's CallItBook), kept in
/// the same settings store. It is told what My School's reads bring, whichever tab is shown, so
/// a pick is settled whenever the app has the files that tell it.
final class CallItStore: ObservableObject {
    /// What the Call it tab shows; nil with no school.
    @Published private(set) var model: CallItModel?

    private var book: CallItBook
    private var reads: CallItReads?
    /// The debug tour's fixture, which stands at a moment of its own.
    private var fixture: MySchoolInput?
    /// Whether the last pick's result, on the screen when a tile or its button was tapped, stays there until
    /// the tab is left.
    private var keepsResult = false
    private let store: UserDefaults

    init(store: UserDefaults = .standard) {
        self.store = store
        book = CallItBook.kept(in: store)
    }

    /// What the live school's reads have brought, or nil with no school.
    func see(_ next: CallItReads?) {
        reads = next
        look()
    }

    /// A fixture in the reads' place: the debug tour's one call.
    func see(fixture next: MySchoolInput) {
        fixture = next
        look()
    }

    /// The tab is shown: a look, and a result that stayed after the next pick was made goes.
    func open() {
        keepsResult = false
        look()
    }

    /// The days whose own files the picks wait for now, once `see` has been told of the reads; none for a fixture.
    var days: [LiveDay] {
        fixture == nil ? input.map { book.days($0) } ?? [] : []
    }

    /// Settles what the files tell and shows the game, at this moment.
    func look() {
        guard let seen = input else {
            show(reads.map { waiting in callItModel(book, waiting) })
            return
        }
        take(book.seen(seen))
        show(callItModel(book, seen, keepsResult: keepsResult))
    }

    /// Picks a side for the day shown. The one call that does: the tiles make it, and so does
    /// the debug tour. Once picks have closed it changes nothing.
    func pick(_ side: CallSide) {
        guard let seen = input else {
            return
        }
        // The card stands over the tiles: gone at once, they would move under the finger.
        keepsResult = model?.result != nil
        take(book.picking(side, in: seen))
        show(callItModel(book, seen, keepsResult: keepsResult))
    }

    /// Sets the shown result aside: the school was closed, whatever the files had. The one call that does,
    /// made by the button under a wrong Closed. With no such result it changes nothing.
    func sayClosed() {
        guard let seen = input else {
            return
        }
        // It then says that the flakes are back, the next pick made or not.
        keepsResult = model?.result != nil
        take(book.sayingClosed(in: seen))
        show(callItModel(book, seen, keepsResult: keepsResult))
    }

    /// The screen's input at this moment, on the phone's own clock and zone.
    private var input: MySchoolInput? {
        fixture ?? reads?.input(phoneZone: DeviceClock.zone(), now: DeviceClock.wall())
    }

    private func take(_ next: CallItBook) {
        if next != book {
            next.keep(in: store)
            book = next
        }
    }

    private func show(_ next: CallItModel?) {
        if next != model {
            model = next
        }
    }
}

/// A helper view of no size in the root's background. It finds the window it is in and
/// sets the window's look, when it joins the window and again whenever the choice changes.
struct WindowStyle: UIViewRepresentable {
    let choice: AppearanceChoice

    func makeUIView(context: Context) -> WindowStyleView {
        let view = WindowStyleView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        view.look = WindowStyle.look(for: choice)
        return view
    }

    func updateUIView(_ view: WindowStyleView, context: Context) {
        view.look = WindowStyle.look(for: choice)
    }

    private static func look(for choice: AppearanceChoice) -> UIUserInterfaceStyle {
        switch choice {
        case .system:
            return .unspecified
        case .light:
            return .light
        case .dark:
            return .dark
        }
    }
}

/// The view behind `WindowStyle`. It draws nothing.
final class WindowStyleView: UIView {
    /// The look the window should have. Unspecified means: follow the phone.
    var look: UIUserInterfaceStyle = .unspecified {
        didSet {
            apply()
        }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        apply()
    }

    private func apply() {
        guard let window = window else {
            return
        }
        if window.overrideUserInterfaceStyle != look {
            window.overrideUserInterfaceStyle = look
        }
    }
}
