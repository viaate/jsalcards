// What a page draws over the map at the chosen school, carried by the map itself: under a hand it stands still ON THE MAP,
// not one frame behind. My School and Call it have their marker, its stem, its callout and the friends round it here
// (MySchool/MapWindow.swift).
//
// The page draws as before, in SwiftUI, at its own point for the school. That drawing lies in a view of its own, and the
// map moves the view: as the engine starts to draw a frame, on the main thread, the host says where the school stands in
// that very frame (MapHost.swift, `mapViewWillStartRenderingFrame`), and the view is set there, as it is. Nothing is
// published, nothing is laid out or drawn again: one layer has another place. Both reach the screen together, because the
// engine then shows its Metal layer in the same transaction as the views (`MapHost.tie`).
//
// Not in the engine's own annotation views, though they are placed at the same moment: those lie inside the map view,
// so under the fade at the window's top and out of VoiceOver's sight (Map/SnowlightMapView.swift hides all of it); the
// engine finds the ones to move by a query of what it has drawn, which its own source says fails now and then, and has
// none before its style is read; and one view would have to go from page to page with the map. Here the drawing keeps
// its place in the page, over the fade and under the panel, and is there with the page's first frame, also with no map yet.
//
// At rest the view is where the page has it, to the pixel (SnowlightCore's CarriedWay). VoiceOver reads the callout in it
// as one element, while its marker is on the part of the map that is seen. It takes no touch: a tap there is the map's.

import SnowlightCore
import SwiftUI
import UIKit

/// A view that goes with a map.
class MapRider: UIView {
    /// The map that moves it; it knows the view as long as there is one.
    weak var host: MapHost?

    /// The school stands at `point` in the frame that is drawn now, from the map's top leading corner; `rest` is where the
    /// page that has the map now has the school, nil where it has none.
    func goes(to point: CGPoint, from rest: CGPoint?) {}

    /// How close the map is in that frame.
    func isSeen(at zoom: Double) {}

    /// Its page comes into the window: the map may have moved since, behind another one.
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil {
            host?.carry(self)
        }
    }
}

/// A page's own drawing of the school, carried whole. It fills the room it is given, which begins at the map's top
/// leading corner.
struct MapCarried<Content: View>: UIViewControllerRepresentable {
    let host: MapHost
    /// Where the page has the school and what of the map is seen beside its panel, and whether that is off its rest.
    let place: PanelPlace
    let isFree: Bool
    let content: Content

    init(by host: MapHost, place: PanelPlace, isFree: Bool, @ViewBuilder content: () -> Content) {
        self.host = host
        self.place = place
        self.isFree = isFree
        self.content = content()
    }

    func makeUIViewController(context: Context) -> MapCarriedController<Content> {
        let made = MapCarriedController<Content>()
        updateUIViewController(made, context: context)
        return made
    }

    func updateUIViewController(_ controller: MapCarriedController<Content>, context: Context) {
        controller.show(content, at: place, isFree: isFree, on: host)
    }
}

final class MapCarriedController<Content: View>: UIViewController {
    private let rider = MapCarriedView()
    private var drawing: UIHostingController<MapSeenFrom<Content>>?
    private var content: Content?
    private var far = FarMarker.near

    override func loadView() {
        view = rider
        rider.seen = { [weak self] far in
            self?.see(from: far)
        }
    }

    /// The marker is drawn anew only where the distance changes it: near by, where a finger drags the map, never.
    private func see(from far: FarMarker) {
        guard far != self.far else {
            return
        }
        self.far = far
        if let content = content {
            drawing?.rootView = MapSeenFrom(far: far, content: content)
        }
    }

    func show(_ content: Content, at place: PanelPlace, isFree: Bool, on host: MapHost) {
        self.content = content
        let seen = MapSeenFrom(far: far, content: content)
        if let drawing = drawing {
            drawing.rootView = seen
        } else {
            let made = UIHostingController(rootView: seen)
            join(made, in: rider.carrier)
            drawing = made
        }
        rider.stand(at: place, isFree: isFree)
        if rider.host !== host {
            rider.host = host
            host.carry(rider)
        }
    }
}

/// A drawing on the map, told from how far it is seen.
struct MapSeenFrom<Content: View>: View {
    let far: FarMarker
    let content: Content

    var body: some View {
        content.environment(\.markerFar, far)
    }
}

extension EnvironmentValues {
    /// How far out the map under the school's marker is; near by where nothing says so.
    @Entry var markerFar = FarMarker.near
}

extension UIViewController {
    /// Takes in a drawing that lies over the map, in a view of its own: clear, blind to touches, and laid out in the room it
    /// is given alone, no safe area taken off, since it goes about the window with the map.
    func join<Content: View>(_ drawing: UIHostingController<Content>, in room: UIView) {
        guard let picture = drawing.view else {
            return
        }
        drawing.safeAreaRegions = []
        picture.backgroundColor = UIColor.clear
        addChild(drawing)
        picture.frame = room.bounds
        picture.autoresizingMask = [UIView.AutoresizingMask.flexibleWidth, UIView.AutoresizingMask.flexibleHeight]
        room.addSubview(picture)
        drawing.didMove(toParent: self)
    }
}

final class MapCarriedView: MapRider {
    /// What the map moves: the drawing fills it.
    let carrier = UIView()
    /// Told in each frame how the marker is drawn at the map's distance.
    var seen: ((FarMarker) -> Void)?
    private var place: PanelPlace?
    private var isFree = false
    /// How far from the page's own point for the school the map has taken it.
    private var way = CarriedWay.none

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        carrier.frame = bounds
        addSubview(carrier)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        return nil
    }

    /// Where the page has the school, from now on, and what of the map is seen there.
    func stand(at place: PanelPlace, isFree: Bool) {
        self.place = place
        self.isFree = isFree
        tellSight()
    }

    /// The way is the same on every page: each shows the same map with the same place under its own point for the school. So
    /// a page behind the one that has the map is right too, for the moment it is shown before it has the map again.
    override func goes(to point: CGPoint, from rest: CGPoint?) {
        guard let rest = rest else {
            return
        }
        let next = CarriedWay(
            from: (x: Double(rest.x), y: Double(rest.y)),
            to: (x: Double(point.x), y: Double(point.y)),
            pixels: Double(traitCollection.displayScale)
        )
        if next != way {
            way = next
            put()
            tellSight()
        }
    }

    override func isSeen(at zoom: Double) {
        seen?(FarMarker(zoom: zoom))
    }

    /// VoiceOver passes over what the map has taken out of sight.
    private func tellSight() {
        guard let place = place else {
            return
        }
        let isAway: Bool = way != CarriedWay.none && !place.sees(x: place.markerX + way.dx, y: place.markerY + way.dy, isFree: isFree)
        if isAway != carrier.accessibilityElementsHidden {
            carrier.accessibilityElementsHidden = isAway
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        if carrier.bounds.size != bounds.size {
            carrier.bounds = CGRect(origin: CGPoint.zero, size: bounds.size)
        }
        put()
    }

    /// Its size never changes for the map, so nothing in it is laid out again.
    private func put() {
        carrier.center = CGPoint(x: bounds.midX + CGFloat(way.dx), y: bounds.midY + CGFloat(way.dy))
    }
}
