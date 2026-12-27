// The home school's name on the Map tab: My School's callout with its chip (MySchool/SchoolCallout.swift) on its stem, over
// the marker the map itself draws there. The map carries it (Map/MapCarried.swift), so it goes with its school under a hand,
// and it is gone where its school is, or where it would run under the day pill, the key or the sheet; beside the round
// buttons it ends before them (SnowlightCore's MapNameRoom). What is drawn stays as it is while the map moves: the stem and
// the callout are two views, and only their places change.
//
// It takes no touch: a tap there is the map's. VoiceOver reads it as on My School, one element.

import SnowlightCore
import SwiftUI
import UIKit

struct MapHomeName: UIViewControllerRepresentable {
    let callout: MySchoolModel.Callout
    let room: MapNameRoom
    let host: MapHost

    func makeUIViewController(context: Context) -> MapHomeNameController {
        let made = MapHomeNameController()
        updateUIViewController(made, context: context)
        return made
    }

    func updateUIViewController(_ controller: MapHomeNameController, context: Context) {
        controller.show(callout, in: room, on: host)
    }
}

final class MapHomeNameController: UIViewController {
    private let rider = MapHomeNameView()
    private let stem = UIHostingController(rootView: HomeStem())
    private var name: UIHostingController<SchoolCallout>?

    override func loadView() {
        view = rider
    }

    func show(_ callout: MySchoolModel.Callout, in room: MapNameRoom, on host: MapHost) {
        if let name = name {
            name.rootView = SchoolCallout(callout: callout)
        } else {
            let made = UIHostingController(rootView: SchoolCallout(callout: callout))
            // It says so when its own size is another: a larger text, a picture of the school.
            made.sizingOptions = UIHostingControllerSizingOptions.preferredContentSize
            join(stem, in: rider.stem)
            join(made, in: rider.name)
            name = made
        }
        rider.host = host
        rider.room = room
        measure()
    }

    override func preferredContentSizeDidChange(forChildContentContainer container: any UIContentContainer) {
        super.preferredContentSizeDidChange(forChildContentContainer: container)
        measure()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        measure()
    }

    /// The callout's own size, on one line however long it is; and it is set there anew.
    private func measure() {
        let all = CGFloat.greatestFiniteMagnitude
        rider.size = name?.sizeThatFits(in: CGSize(width: all, height: all)) ?? CGSize.zero
        rider.host?.carry(rider)
    }
}

/// The stem, in the look it is drawn in.
struct HomeStem: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        SchoolStem(look: HomeStem.look(colorScheme))
    }

    private static func look(_ scheme: ColorScheme) -> ResolvedAppearance {
        scheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light
    }
}

final class MapHomeNameView: MapRider {
    /// What the map moves: the stem fills the one and the callout the other.
    let stem = UIView()
    let name = UIView()
    var room: MapNameRoom?
    /// The callout's own.
    var size = CGSize.zero

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        for view in [stem, name] {
            view.isHidden = true
            addSubview(view)
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        return nil
    }

    override func goes(to point: CGPoint, from rest: CGPoint?) {
        guard let room = room else {
            return
        }
        let isHeld: Bool = size.width > 0 && room.holds(x: Double(point.x), y: Double(point.y))
        if stem.isHidden == isHeld {
            stem.isHidden = !isHeld
            name.isHidden = !isHeld
        }
        guard isHeld else {
            return
        }
        // In whole pixels, as the engine places its own views, so the words are as sharp as they were drawn.
        let scale = CGFloat(max(1, traitCollection.displayScale))
        func whole(_ length: CGFloat) -> CGFloat {
            (length * scale).rounded() / scale
        }
        let look = traitCollection.userInterfaceStyle == UIUserInterfaceStyle.dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        let wide = CGFloat(Bands.length(Band.stemWidth))
        let foot: CGFloat = whole(point.y - CGFloat(Bands.length(Band.calloutLift)))
        MapHomeNameView.put(stem, in: CGRect(x: whole(point.x - wide / 2), y: foot, width: wide, height: SchoolStem.height(in: look)))
        let place = room.name(width: Double(size.width), x: Double(point.x), y: Double(point.y))
        MapHomeNameView.put(name, in: CGRect(x: whole(CGFloat(place.start)), y: foot - size.height, width: CGFloat(place.width), height: size.height))
    }

    /// Only what is another is set: the callout keeps its size while the map moves, so it is not laid out again.
    private static func put(_ view: UIView, in frame: CGRect) {
        if view.bounds.size != frame.size {
            view.bounds = CGRect(origin: CGPoint.zero, size: frame.size)
        }
        view.center = CGPoint(x: frame.midX, y: frame.midY)
    }
}
