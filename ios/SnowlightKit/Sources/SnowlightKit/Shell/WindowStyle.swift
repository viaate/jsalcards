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
    /// How long the phone has had the closings file of those reads, in milliseconds: it grows with no read, so it is
    /// asked for at each look.
    private var heldMs: () -> Int64 = { 0 }
    /// The closings file whose age is waited for, by when it was made, the waits (`CallItReads.ages`), which go on while
    /// the phone sleeps, and the longest that has ended.
    private var agingMade: Int64?
    private var aging: [Task<Void, Never>] = []
    private var agedMs: Int64 = 0
    /// The debug tour's fixture, which stands at a moment of its own.
    private var fixture: MySchoolInput?
    /// Whether the last pick's result, on the screen when something on the page was tapped, stays there until
    /// the tab is left.
    private var keepsResult = false
    /// The question the person has answered since the tab was shown: how that day went stands in its place until the tab
    /// is left.
    private var answered: CallItAsked?
    private let store: UserDefaults

    init(store: UserDefaults = .standard) {
        self.store = store
        book = CallItBook.kept(in: store)
    }

    /// What the live school's reads have brought, or nil with no school, and how to ask how long the closings file of
    /// theirs has been held.
    func see(_ next: CallItReads?, heldMs held: @escaping () -> Int64) {
        reads = next
        heldMs = held
        if let made = next?.closingsMade, made != agingMade {
            age(made)
        }
        look()
    }

    /// Waits for the closings file just had to grow old: a phone that slept, its clock set back since, is told so.
    private func age(_ made: Int64) {
        agingMade = made
        agedMs = 0
        for wait in aging {
            wait.cancel()
        }
        aging = []
        for age in CallItReads.ages {
            aging.append(Task { @MainActor [weak self] in
                do {
                    try await Task.sleep(for: Duration.milliseconds(age))
                } catch {
                    return
                }
                self?.aged(age, made)
            })
        }
    }

    private func aged(_ age: Int64, _ made: Int64) {
        guard made == agingMade else {
            return
        }
        agedMs = max(agedMs, age)
        look()
    }

    /// A fixture in the reads' place: the debug tour's one call.
    func see(fixture next: MySchoolInput) {
        fixture = next
        look()
    }

    /// The tab is shown, or the app put away with it: a look, and a result that stayed after the next pick was made goes, as
    /// does an answered day's.
    func open() {
        keepsResult = false
        answered = nil
        look()
    }

    /// The days whose own files the picks wait for now, once `see` has been told of the reads; none for a fixture.
    var days: [LiveDay] {
        fixture == nil ? input.map { book.days($0) } ?? [] : []
    }

    /// The game as a group of friends is told of it (Friends/FriendsStore.swift); nil with no school or before its files.
    var friendsGame: FriendsGame? {
        input.flatMap { seen in FriendsGame(book, seen) }
    }

    /// The moment they are told of: the game's, or the phone's before it has one.
    var friendsMoment: Int64 {
        guard let own = friendsGame else {
            return DeviceClock.wall()
        }
        return own.now
    }

    /// What the friends' server says of the person's own pick: once they have looked at the others', it stays.
    func hear(_ friends: FriendsBook) {
        let next = book.hearing(friends)
        if next != book {
            take(next)
            look()
        }
    }

    /// Settles what the files tell and shows the game, at this moment.
    func look() {
        guard let seen = input else {
            show(reads.map { waiting in callItModel(book, waiting) })
            return
        }
        take(book.seen(seen))
        show(callItModel(book, seen, keepsResult: keepsResult, answered: answered))
    }

    /// Picks a side for the day shown. The one call that does: the tiles make it, and so does
    /// the debug tour. Once picks have closed it changes nothing, nor while flakes are on the pick.
    func pick(_ side: CallSide) {
        tapped { game, seen in game.picking(side, in: seen) }
    }

    /// Puts flakes on the pick of the day shown, for what the page said a right one wins. The one call that does, made by
    /// the card's button. Where that is no longer so it changes nothing, and the page says what is.
    func put(_ flakes: Int, for wins: Int) {
        tapped { game, seen in game.putting(flakes, for: wins, in: seen) }
    }

    /// Sells them for what the button said, or nothing, the same way.
    func sell(for price: Int) {
        tapped { game, seen in game.selling(for: price, in: seen) }
    }

    /// What the person says of the day they were asked about: their school was closed or remote, or was not. The one call
    /// that does, made by the question's two buttons, with the question they stand under.
    func answer(noSchool: Bool, for asks: CallItModel.Ask) {
        answered = asks.about
        tapped { game, seen in game.answering(noSchool: noSchool, for: asks.about, in: seen) }
    }

    /// Sets the shown result aside: the school was closed, whatever the files had. The one call that does,
    /// made by the button under a wrong Closed. With no such result it changes nothing.
    func sayClosed() {
        tapped { game, seen in game.sayingClosed(in: seen) }
    }

    /// What a tap changes, kept on the phone before the page shows it.
    private func tapped(_ change: (CallItBook, MySchoolInput) -> CallItBook) {
        guard let seen = input else {
            return
        }
        // The card with the last pick's result stands over all else: gone at once, the rest would move under the finger.
        keepsResult = model?.result != nil
        take(change(book, seen))
        show(callItModel(book, seen, keepsResult: keepsResult, answered: answered))
    }

    /// The screen's input at this moment, on the phone's own clock and zone.
    private var input: MySchoolInput? {
        fixture ?? reads?.input(phoneZone: DeviceClock.zone(), now: DeviceClock.wall(), closingsHeldMs: max(agedMs, heldMs()))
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
