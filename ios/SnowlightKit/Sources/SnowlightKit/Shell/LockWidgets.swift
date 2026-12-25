// What the app tells its widgets (ios/Widget): which school is home, which are saved, and that there is something new. It
// hands them no number and no word: a widget reads the small files it needs by itself, so it is right on days the app
// is not opened too. iOS is asked to have them drawn anew
//
//   - at once when another school is home, or none;
//   - when a map has been drawn for the Home Screen's (Map/NightPictures.swift);
//   - each time the app comes to the front;
//   - while it is there, whenever what a widget would say changes (`LiveSchool.glance`), or the files it says it by. The
//     app's files come one after another, so this waits a few seconds for the last of them, and longer than a widget
//     hands on a reading it has just made (ios/Widget/WidgetReads.swift): what it then says is as new as the app's. Where the
//     app is left before that, it is asked at once.
//
// The app in front may ask for that as often as it likes: iOS counts only what a widget asks for by itself. In an app
// built without the widgets there is no shared folder, and nothing here does anything.

import SnowlightCore
import WidgetKit

@MainActor
enum LockWidgets {
    static let isThere: Bool = SharedPlace.folder() != nil
    private static var told: Glance?
    private static var isFront = false
    private static var waiting: Task<Void, Never>?

    /// The home school; nil for none picked.
    static func choose(_ home: HomeSchool?) {
        if isThere, SharedPlace.put(home) {
            drawAnew()
        }
    }

    /// The saved schools, for the editor of the Home Screen's.
    static func list(_ chosen: ChosenSchools) {
        if isThere {
            SharedPlace.put(chosen)
        }
    }

    /// There is a new picture for the Home Screen's.
    static func drawnTheMap() {
        drawAnew()
    }

    static func front(_ inFront: Bool) {
        if inFront ? !isFront : waiting != nil {
            stopWaiting()
            drawAnew()
        }
        isFront = inFront
    }

    /// What a widget would say by what the app has read; nil before it has.
    static func hear(_ glance: Glance?) {
        guard let next = glance, next != told else {
            return
        }
        told = next
        guard isThere, waiting == nil else {
            return
        }
        waiting = Task {
            try? await Task.sleep(for: Duration.seconds(4))
            if !Task.isCancelled {
                stopWaiting()
                drawAnew()
            }
        }
    }

    private static func stopWaiting() {
        waiting?.cancel()
        waiting = nil
    }

    private static func drawAnew() {
        if isThere {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
