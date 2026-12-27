// The home school's name on the Map tab: My School's callout with its chip (MySchool/SchoolCallout.swift) on its stem, over
// the marker the map itself draws there. It goes with the map under a hand and is gone where its school is, or where it
// would run under the day pill, the key or the sheet; beside the round buttons it ends before them (SnowlightCore's MapNameRoom).
//
// It takes no touch: a tap there is the map's. VoiceOver reads it as on My School, one element.
//
// The map says where the school stands, at every frame it moves (Map/MapHost.swift), and this is the one view that hears
// it, so the page is not made again for it.

import Combine
import SnowlightCore
import SwiftUI

/// Where the home school stands on the Map tab's map, in points from the window's top leading corner; nil for nowhere.
final class HomeSpot: ObservableObject {
    @Published private(set) var at: CGPoint?
    private var told: CGPoint?

    /// `isLater` where the map is set as a page is laid out, when nothing may be published: it is published right after.
    func tell(_ point: CGPoint?, isLater: Bool) {
        guard point != told else {
            return
        }
        told = point
        guard isLater else {
            at = point
            return
        }
        Task { @MainActor [weak self] in
            self?.publish()
        }
    }

    @MainActor
    private func publish() {
        if at != told {
            at = told
        }
    }
}

struct MapHomeName: View {
    let callout: MySchoolModel.Callout
    let room: MapNameRoom
    @ObservedObject var spot: HomeSpot

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let look = colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        let lift = CGFloat(Bands.length(Band.calloutLift))
        ZStack(alignment: .topLeading) {
            if let at = spot.at, room.holds(x: Double(at.x), y: Double(at.y)) {
                SchoolStem(look: look)
                    .position(x: at.x, y: at.y - lift + SchoolStem.height(in: look) / 2)
                CalloutPlacement(centreX: at.x, bottomY: at.y - lift, from: CGFloat(room.from), to: CGFloat(room.end(y: Double(at.y)))) {
                    SchoolCallout(callout: callout)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .allowsHitTesting(false)
    }
}
