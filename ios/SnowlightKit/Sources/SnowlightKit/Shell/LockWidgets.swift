// What the app tells its Lock Screen widgets (ios/Widget): which school is home, and that there is something new. It
// hands them no number and no word: a widget reads the small files it needs by itself, so it is right on days the app
// is not opened too. iOS is asked to have them drawn anew
//
//   - at once when another school is home, or none;
//   - each time the app comes to the front;
//   - while it is there, whenever what a widget would say changes (`LiveSchool.glance`), or the files it says it by.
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

    /// The home school; nil for none picked.
    static func choose(_ home: HomeSchool?) {
        if isThere, SharedPlace.put(home) {
            drawAnew()
        }
    }

    static func front(_ inFront: Bool) {
        if inFront, !isFront {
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
        drawAnew()
    }

    private static func drawAnew() {
        if isThere {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
