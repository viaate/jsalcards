// "How cooked are you" in the picture tour. Debug builds only.
//
//     -tour.habit 1            with -tour.fixture or -tour.page: how easily that made-up school closes is known, from 1 to 5 on the
//                              scale (Fixtures/tour/tour-habits.json). Without it nothing is said of it, as of a school with no row
//     -tour.habitShow open     with -tour.habit: "Show a friend" has turned into its two shapes; story or chat: the picture of
//                              that shape alone on the screen, drawn as the button draws it. The words written are its own

#if DEBUG

import SnowlightCore
import SwiftUI
import UIKit

extension Tour {
    /// The input of a fixture, with the place on the scale a launch asks for.
    static func decode(_ fixture: Data, viewerZone: Data?) -> MySchoolInput? {
        guard UserDefaults.standard.string(forKey: "tour.habit") != nil else {
            return MySchoolInput.decode(fixture, viewerZone: viewerZone)
        }
        guard let habits = TourFixtures.bytes(named: "tour-habits") else {
            return nil
        }
        return MySchoolInput.decode(fixture, viewerZone: viewerZone, habits: habits, place: UserDefaults.standard.integer(forKey: "tour.habit"))
    }

    private static var habitShow: String? {
        TourPlan.ofThisLaunch == nil ? nil : UserDefaults.standard.string(forKey: "tour.habitShow")
    }

    /// Whether the block's button has turned into the two shapes.
    static var opensHabit: Bool {
        Tour.habitShow == "open"
    }

    /// The shape of the picture a launch shows; nil on every other.
    static var habitKind: HabitKind? {
        let kinds: [String: HabitKind] = ["story": HabitKind.story, "chat": HabitKind.chat]
        return Tour.habitShow.flatMap { kinds[$0] }
    }

    /// That picture's words, then the message beside it; nil on every other launch.
    static var habitWords: [String]? {
        guard let kind = Tour.habitKind, let share = Tour.school?.habit?.share else {
            return nil
        }
        return [HabitDrawing.plan(share, kind).words.drawnString, share.text.drawnString]
    }
}

/// The picture alone, as large as the screen lets it be, with the time it took to draw in the log.
struct TourHabit: View {
    let kind: HabitKind

    var body: some View {
        if let share = Tour.school?.habit?.share {
            Color.black
                .ignoresSafeArea()
                .overlay {
                    Image(uiImage: timed(share))
                        .resizable()
                        .scaledToFit()
                }
        }
    }

    private func timed(_ share: HabitShare) -> UIImage {
        let clock = ContinuousClock()
        let start = clock.now
        let image: UIImage = HabitDrawing.image(share, kind)
        Tour.note("the picture took " + String(describing: clock.now - start) + ", " + String(describing: image.size))
        return image
    }
}

#endif
