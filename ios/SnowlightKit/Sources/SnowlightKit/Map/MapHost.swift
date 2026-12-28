// A map view and what it shows (M3 2.4). A host makes its one map view, once, with
// init(frame:styleJSON:) and the style text of Map/MapStyles.swift, and hands it to the slot
// that shows it: MapSlot below is a small container that adds that same view as its subview,
// filling the slot. The view is never made again: not on a tab switch, a look switch or a
// fold.
//
// The app holds two (Map/MapFeed.swift): the Map tab's, which a person moves, and the one
// behind My School's panel and Call it's (MySchool/MapWindow.swift), which stands where the school's
// marker is drawn until a person moves it too. Those two pages each have a slot for it, and the
// slot of the page shown last holds it, and alone says its look and where it stands
// (MapSlotView); on the open iPhone Duo, Settings has a third slot for that same view, and Pick your
// school and Search each one, where it shows the whole country (Pick/CountryMap.swift). The debug
// tour makes one of the two, and only on a launch that asks for a map (-tour.camera, -tour.thenTab
// map, or -tour.lights). A tour launch that asks for none, and every launch with no school chosen, but
// on the open Duo or once Pick was put off, makes no map view.
//
// What the host sets on the view, before the view's first layout:
//
//   - the content inset held at zero (automaticallyAdjustsContentInset off), so the camera
//     sits at the window's middle, where SnowlightCore's home view puts it (2.4, "Where the
//     camera sits"); the site's viewLimits takes the insets into the home view itself;
//   - no rotation and no pitch, as the site's map options (2.2 row 11);
//   - the compass, the logo and the attribution button off (2.1): the credit is the app's own
//     button (Map/MapControls.swift);
//   - the delegate below.
//
// What VoiceOver finds (M3 2.6 U7's fallback, lead ruling MV-2): the map view and everything
// under it are hidden from accessibility, and the one element is a clear view over the map,
// with the same frame, that takes no touches, so gestures reach the map
// (Map/SnowlightMapView.swift).
//
// The camera. On the Map tab, once it has measured its window and insets and the view has its
// size: the screen model for them (SnowlightCore's mapModel(_:)), and from it the zoom limits,
// the area the screen stays inside (maximumScreenBounds, which sets the engine's bounds and its
// screen constrain mode) and the camera: the first time the home view, which is the area around
// the chosen school (as the site opens around a visitor who said where they are) or the whole
// country; after a change of window (a fold or an unfold of the Duo) the home view for the new
// one, or, where a person has moved the map, the nearest allowed camera. A place found later moves the
// map there unless a person has moved it, and another school chosen moves it wherever it is;
// the same school's place read again moves nothing. Only a gesture is a person's move: the engine
// tells of a view given another size in the same words, with no reason. When a gesture ends the camera is
// set to the model's nearest allowed one if it differs (the site applies constrainView on every
// frame; RD-M16, ruled). Behind My School, the school at the marker's point; behind Pick and Search
// on the open Duo, the whole country in the room beside the panel, and from there it flies to the
// school's point when the next page shows one (at once where the person asked for less motion).
//
// What the live files put on it (SnowlightCore's MapLive) goes into two sources the style
// holds empty: one point collection a status, so that a storm's tens of thousands of schools
// are four shapes and not as many objects, and the chosen school's point. They are filled as
// soon as the view is made, since the engine loads the style it is made with before it returns,
// when it has no delegate to tell; and again whenever another style has loaded, with two empty
// sources: a look switch, or the school archive's address. Every other school is a dot under them, from a source made
// off the main thread and put in when it is done (Map/SchoolDots.swift), at the same times.
//
// A tap (Map/MapTaps.swift). The view hears one finger's one tap, and tells what the map shows under
// it, how close the map is and the model of its window; what that does is SnowlightCore's to say
// (Screens/MapTap.swift), and the card is Map/MapCards.swift's. A third source holds the ring round
// the school of the open card.
//
// A hand on the map behind a panel. Where a page shows the school's marker the map is moved as the Map tab's is, by
// the engine's own drag, pinch and double tap, with the same limits; over the panel at a phone's foot they hear the
// fingers through the page's own piece of the scroll there (Map/MapPad.swift). Where the page shows the whole
// country as a picture (Pick and Search on the open Duo) no hand moves it (`MapHandMode`); My School's with no school, or with one
// whose place is not known yet, is the country in a hand. What is kept of a moved map is the place under the
// marker's own point (SnowlightCore's MapMoved): every page and every window shows that again, until another school is
// made home, the round button takes the map back (`goBack`), or the app is opened anew. The pages hear only that it
// is moved, and where the marker is each time the map has come to rest, for that button (`MapTrack`). And My School's panel hears
// at once that a finger has begun to move the map, or has tapped it, and goes down (`MapFinger`).
//
// The engine keeps the MIDDLE of its view when that is resized. So on every change of its size the camera is asked for anew in
// the same turn, also under a finger, from where the school's own point is to be (`apply`): the map grows from the strip over
// the panel to the whole window with nothing on it moving.
//
// What a page draws at the school the map carries (Map/MapCarried.swift): as the engine starts to draw a frame, those views
// are set where that frame has the school (`carry`). The engine shows a frame as soon as the GPU has it, and the views come
// with the next transaction, so on its own its picture would be ahead of them now and then. It waits for the views, both in
// one transaction (the Metal layer's presentsWithTransaction), as long as it has a view of its own to move, and has no other
// switch for that: so it is given one, empty, at a place no map here shows (`tie`). It costs the main thread the time until
// the GPU has taken a frame's work. The engine turns it off itself while the map is in no window, and on again.
//
// The display link of the engine asks for the display's full rate: 120 frames a second, where the app's Info.plist lets an
// iPhone have them (CADisableMinimumFrameDurationOnPhone). It never stops, also with nothing to draw, so a map at rest asks
// for 60, as before that key, and the display is not kept at 120 for a picture that stands still (`pace`). A map is at rest
// where the engine says that a move is over. That it is idle it says after a frame that a finger draws too, all through a drag.
//
// A tap that could mean several schools zooms the map in toward them (`zoomIn`; lead ruling R38), by
// the same flight as every other of the app's, or at once where the person asked for less motion. On the
// Map tab, and behind a panel at the school, that counts as the person's own move, so nothing the app hears later
// takes it back but another school chosen. On the country behind a panel, where no hand can move the map back, it
// goes back to where its page has it stand by a tap where no school is, by leaving the page, and by whatever moves
// the map there anyway: another window, the keyboard, another school. The same place said again leaves it be.
//
// The engine stops a flight at any touch of a map that a hand can move, so there the camera a
// flight goes to is kept until it is there (`flight`). A tap that found the map moving means no school, and
// has the flight go on (`flyOn`); a hand that moves the map, or the app's next move, puts an end to it.
//
// What the picture tour needs from the map goes to it (Tour/Tour.swift): when the view is
// made, when the camera is set, when the map has rendered and when it has gone idle.

import Combine
import CoreLocation
import MapLibre
import SnowlightCore
import SwiftUI
import UIKit

/// What a hand may do with the map behind a page.
enum MapHandMode {
    /// Nothing: the page has it for a picture of the country.
    case none
    /// Move it from the school, whose marker stands at the page's own point.
    case school
    /// Move the whole country, on which no school is marked.
    case country
}

/// The one map view of a place, made once, and what it is set to.
final class MapHost {
    /// Where the map is shown.
    enum Place {
        /// The Map tab.
        case tab
        /// Behind My School's panel.
        case panel
    }

    private let place: Place
    /// The addresses of the school archive and the street tiles.
    private var sources: MapSources
    private let watch: MapHostWatch
    /// Whether the Map tab's map has the whole country in view, as it last came to rest.
    var wholeCountry: WholeCountry {
        watch.wholeCountry
    }
    /// The view every slot shows: the map view and the one element over it, filling it.
    private var holder: UIView?
    /// Hears the taps on the map view, once it is made.
    private var taps: MapTaps?
    /// Called with what the map shows under a tap, its zoom, and the model of its window; set before
    /// the view is made.
    var tapped: ((MapPlace, Double, MapModel) -> Void)?
    /// Behind a panel, called when the map leaves the place a tap has zoomed it in to.
    var cameBack: (() -> Void)? {
        get { watch.cameBack }
        set { watch.cameBack = newValue }
    }

    /// Behind a panel, whether a hand has moved the map, and where the school's marker then is at rest.
    var track: MapTrack {
        watch.track
    }
    /// Behind a panel, what a finger on the map does on the page it is on, and the place in the middle
    /// of the map that is seen there: at a phone's foot as the finger comes down (Map/MapPad.swift), on the open
    /// iPhone Duo as the page says where its map stands.
    var finger: MapFinger? {
        didSet {
            watch.letsDown = finger?.letsDown
        }
    }
    /// Behind a panel, whether VoiceOver finds the map: where it is more than the strip over the page.
    var isOpen = false {
        didSet {
            if isOpen != oldValue {
                element?.isOpen = isOpen
            }
        }
    }
    private weak var element: MapElement?

    init(sources: MapSources, place: Place = Place.tab) {
        self.sources = sources
        self.place = place
        self.watch = MapHostWatch(place: place)
    }

    /// The view a slot shows: made the first time, for the look then resolved, and the same
    /// view every time after. If the style text does not read, it is an empty view. On the main
    /// actor, as the views are.
    @MainActor
    func view(appearance: ResolvedAppearance) -> UIView {
        if let holder = holder {
            return holder
        }
        let holder = UIView(frame: CGRect.zero)
        self.holder = holder
        watch.appearance = appearance
        // The engine's session, before the first view; on a tour launch its log level and
        // handler, and the guard that refuses every request.
        #if DEBUG
        if Tour.makesMap {
            Tour.prepareMapEngine()
        } else {
            MapEngine.prepare()
        }
        #else
        MapEngine.prepare()
        #endif
        guard let text = styleText() else {
            #if DEBUG
            Tour.noteMapStyleUnread(mapLook(for: appearance, pairing: Pairing.standard))
            #endif
            return holder
        }
        let fill: UIView.AutoresizingMask = [UIView.AutoresizingMask.flexibleWidth, UIView.AutoresizingMask.flexibleHeight]
        let map = SnowlightMapView(frame: holder.bounds, styleJSON: text)
        map.autoresizingMask = fill
        map.automaticallyAdjustsContentInset = false
        map.contentInset = UIEdgeInsets.zero
        map.isRotateEnabled = false
        map.isPitchEnabled = false
        map.compassView.isHidden = true
        map.logoView.isHidden = true
        map.attributionButton.isHidden = true
        map.delegate = watch
        map.laidOut = { [weak watch] in
            watch?.apply()
        }
        watch.map = map
        let taps = MapTaps(
            on: map,
            lastMoved: { [weak watch] in watch?.movedAt },
            stopped: { [weak watch] in watch?.flyOn() },
            tell: { [weak self] spot, zoom in
                guard let self = self, let model = self.watch.model else {
                    return
                }
                self.tapped?(spot, zoom, model)
            }
        )
        self.taps = taps
        watch.ears = map.gestureRecognizers ?? []
        // Its style is loaded already (MLNMapView's setStyleJSON: reads it before it returns),
        // before there was a delegate to hear it.
        watch.fill()
        watch.tie()
        holder.addSubview(map)
        guard place == Place.tab else {
            // Behind the panel no hand moves it before it stands at the school; a tap on it is heard.
            map.isScrollEnabled = false
            map.isZoomEnabled = false
            let element = MapElement(frame: holder.bounds)
            element.autoresizingMask = fill
            element.isUserInteractionEnabled = false
            element.isOpen = isOpen
            self.element = element
            watch.element = element
            holder.addSubview(element)
            #if DEBUG
            if watch.isPictured {
                Tour.noteMapMade(map, element: nil)
            }
            #endif
            return holder
        }
        // The one element VoiceOver finds, over the map with the same frame; it takes no
        // touches, so they reach the map.
        let element = MapElement(frame: holder.bounds)
        element.autoresizingMask = fill
        element.isUserInteractionEnabled = false
        watch.element = element
        holder.addSubview(element)
        #if DEBUG
        if watch.isPictured {
            Tour.noteMapMade(map, element: element)
        }
        #endif
        return holder
    }

    /// The look of the page that shows the map: the other style is loaded when it has changed.
    /// Only the slot that holds the view says it (MapSlotView): a page behind the tabs may not
    /// have heard of a new look yet.
    @MainActor
    func look(_ appearance: ResolvedAppearance) {
        guard holder != nil, watch.appearance != appearance else {
            return
        }
        watch.appearance = appearance
        loadStyle()
    }

    /// The style's text for the look now shown.
    private func styleText() -> String? {
        MapStyles.text(for: mapLook(for: watch.appearance, pairing: Pairing.standard), sources: sources)
    }

    /// Loads the style again on the same view: another look, or the real school archive in the
    /// place of the empty one.
    @MainActor
    private func loadStyle() {
        guard let map = watch.map, let text = styleText() else {
            return
        }
        map.styleJSON = text
    }

    /// The addresses to read from now on.
    @MainActor
    func use(_ sources: MapSources) {
        if sources != self.sources {
            self.sources = sources
            loadStyle()
        }
    }

    /// The Map tab's window and insets, measured (Map/MapScreen.swift).
    @MainActor
    func measured(_ layout: MapLayout) {
        watch.wanted = layout
        watch.apply()
    }

    /// The window behind the panel of the page that shows the map, and the point its marker
    /// stands at, from the window's top leading corner (MySchool/MapWindow.swift); nil for the
    /// whole country, in the room the window's insets leave (Pick/CountryMap.swift).
    @MainActor
    func measured(_ stand: MapStand) {
        if stand.columns == Columns.two {
            hear(on: nil)
            finger = nil
        }
        isOpen = stand.isOpen
        watch.mode = stand.hand
        watch.marker = stand.marker
        watch.columns = stand.columns
        watch.wanted = stand.layout
        watch.apply()
    }

    /// Whether the page that shows the map has the chosen school's own page beside it, at whose marker
    /// the map stands; not where the page shows the whole country.
    var isAtSchool: Bool {
        watch.marker != nil
    }

    /// Whether a tap on that school opens no card: its page is in sight there. With the panel let down over the map its marker is
    /// a school's like any other.
    var skipsHome: Bool {
        isAtSchool && !(isOpen && watch.columns == Columns.one)
    }

    /// Behind a panel, back to all of the country from where a hand has moved it.
    @MainActor
    func showCountry() {
        watch.showCountry()
    }

    /// The panel goes down for what a tap on the map has found.
    @MainActor
    func letDown() {
        finger?.letsDown?()
    }

    /// Moves that view with the school's place on the map, from now on and right now; said again, right now.
    @MainActor
    func carry(_ rider: MapRider) {
        watch.carry(rider)
    }

    /// Whether the person asked for less motion, as the slot that shows the map hears it.
    @MainActor
    func keepStill(_ still: Bool) {
        watch.isStill = still
    }

    /// Where the school chosen is, until its record says so (MapFeed.expect).
    @MainActor
    func expect(_ place: MapPlace) {
        watch.expect(place)
    }

    /// What the live files put on the map.
    @MainActor
    func show(_ live: MapLive) {
        watch.show(live)
    }

    /// Where every school is, for its dot.
    @MainActor
    func know(_ points: SchoolPoints) {
        watch.know(points)
    }

    /// Whether the roads and their names are drawn.
    @MainActor
    func roads(_ shown: Bool) {
        watch.roads(shown)
    }

    /// The ring round the school whose card is open; nil for none.
    @MainActor
    func ring(_ place: MapPlace?) {
        watch.ring(place)
    }

    /// Moves the map up where the school of the open card would be under it: `top` is the card's top
    /// edge, from the window's top.
    @MainActor
    func keepClear(above top: CGFloat) {
        watch.keepClear(above: top)
    }

    /// Zooms in toward the schools a tap could mean. Behind a panel, says from where to where, for what
    /// the page draws over the map; nil on the Map tab.
    @MainActor
    func zoomIn(to view: MapView) -> MapZoomed? {
        watch.zoomIn(to: view)
    }

    /// Whether the map behind a panel stands where a tap has zoomed it in to.
    var isZoomed: Bool {
        watch.isZoomed
    }

    /// Behind a panel, back from there to where its page has the map stand.
    @MainActor
    func standAgain() {
        watch.standAgain()
    }

    /// Back to where the map opens: the area around the chosen school.
    @MainActor
    func goHome(animated: Bool) {
        watch.goHome(animated: animated)
    }

    /// Behind a panel, back to the school from where a hand has moved the map.
    @MainActor
    func goBack() {
        watch.goBack()
    }

    /// Behind a panel, another school is made home: where a hand had moved the map is forgotten.
    @MainActor
    func forgetMove() {
        watch.forgetMove()
    }

    /// The Map tab's map opens with this place in the middle of its room, so close, as if a hand had moved it there.
    @MainActor
    func open(at middle: MapPlace, zoom: Double) {
        watch.open(at: middle, zoom: zoom)
    }

    /// Has the map hear the fingers on another view, whose top leading corner lies on its own; nil for the map
    /// view itself. What hears them is the engine's own, so a drag there is what it is on the map.
    @MainActor
    func hear(on pad: UIView?) {
        guard let map = watch.map else {
            return
        }
        let under: UIView = pad ?? map
        for ear in watch.ears where ear.view !== under {
            under.addGestureRecognizer(ear)
        }
    }

    /// A finger is down on that view: a map still on its way stops under it, as under one on the map.
    @MainActor
    func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        watch.map?.touchesBegan(touches, with: event)
    }

    /// A tap on the map where no school is, with no card open.
    @MainActor
    func tappedEmpty() {
        finger?.act?()
    }
}

/// What a finger on the map over a page's panel does there, beside what it does to the map.
struct MapFinger {
    /// A tap where no school is; nil where the page does nothing.
    let act: (() -> Void)?
    /// Lets the page's panel down, as the map begins to move under a hand; nil where it stays.
    let letsDown: (() -> Void)?
}

/// What a page hears of the map behind the panels, for the button back: whether a hand has moved it, and where the school's
/// marker stands each time it has come to rest, nil at the page's own point or nowhere near. Nothing is told for the frames
/// between. The map may come to rest as a page is laid out, when nothing may be published: it is published right after.
final class MapTrack: ObservableObject {
    @Published fileprivate(set) var isMoved = false
    @Published private(set) var marker: MovedMarker?
    /// As last told.
    private var told: MovedMarker?

    fileprivate func tell(_ marker: MovedMarker?) {
        guard marker != told else {
            return
        }
        told = marker
        Task { @MainActor [weak self] in
            self?.publish()
        }
    }

    @MainActor
    private func publish() {
        if marker != told {
            marker = told
        }
    }
}

/// Whether the whole country is in view on the Map tab (SnowlightCore's MapModel.showsWholeCountry), for
/// the button that goes back there. Told only once the camera has come to rest, and published only when
/// it changes, so nothing is drawn again while the map moves. The map may come to rest as a page is laid out,
/// when nothing may be published: it is published right after.
final class WholeCountry: ObservableObject {
    /// True at the start, since the map opens there.
    @Published private(set) var isInView: Bool = true
    /// As last told.
    private var told: Bool = true

    func tell(_ isWhole: Bool) {
        guard isWhole != told else {
            return
        }
        told = isWhole
        Task { @MainActor [weak self] in
            self?.publish()
        }
    }

    @MainActor
    private func publish() {
        if isInView != told {
            isInView = told
        }
    }
}

/// The window behind a panel, and the point the school's marker stands at in it, as the page
/// that shows the map measures them (Map/SchoolMap.swift); no point where the page shows the whole
/// country (Pick/CountryMap.swift).
struct MapStand {
    let layout: MapLayout
    let marker: CGPoint?
    var hand = MapHandMode.none
    /// Whether VoiceOver finds the map there.
    var isOpen = false
    /// One for the strip over a panel, where the map shows the towns around the school; two for the
    /// open iPhone Duo's whole window.
    var columns: Columns = Columns.two
}

/// A place the one map view is shown: it adds the host's view as its subview, filling it.
struct MapSlot: UIViewRepresentable {
    let host: MapHost
    /// Where the map stands behind this page's panel; nil on the Map tab, which measures its
    /// own window, and until the page has its size.
    let stand: MapStand?
    /// How many times this page has been shown.
    let shows: Int

    init(host: MapHost, stand: MapStand? = nil, shows: Int = 0) {
        self.host = host
        self.stand = stand
        self.shows = shows
    }

    func makeUIView(context: Context) -> MapSlotView {
        let slot = MapSlotView(frame: CGRect.zero)
        host.keepStill(context.environment.accessibilityReduceMotion)
        update(slot, look: MapSlot.appearance(context))
        return slot
    }

    func updateUIView(_ slot: MapSlotView, context: Context) {
        host.keepStill(context.environment.accessibilityReduceMotion)
        update(slot, look: MapSlot.appearance(context))
    }

    @MainActor
    private func update(_ slot: MapSlotView, look: ResolvedAppearance) {
        slot.show(host.view(appearance: look), of: host, look: look, stand: stand, shows: shows)
    }

    /// The look the app resolves to here.
    private static func appearance(_ context: Context) -> ResolvedAppearance {
        context.environment.colorScheme == ColorScheme.dark ? ResolvedAppearance.dark : ResolvedAppearance.light
    }
}

/// The slot's own view: what it holds fills it.
///
/// Several pages have a slot of the same host (My School and Call it; on the open Duo Settings,
/// Search and Pick too), and one view cannot be in two. So the slot whose page came into the window
/// last holds it, and only the slot that holds it says the map's look and where it stands: news for
/// a page behind the tabs changes nothing on the page shown.
final class MapSlotView: UIView {
    /// The host's view, which another slot of the same host may hold.
    private weak var shown: UIView?
    private weak var host: MapHost?
    private var look = ResolvedAppearance.dark
    private var stand: MapStand?
    private var shows = 0

    /// What the slot is to show from now on. A page shown once more takes the view, also where
    /// the system had kept it in the window behind the page before it.
    func show(_ view: UIView, of host: MapHost, look: ResolvedAppearance, stand: MapStand?, shows: Int) {
        let again = shows != self.shows
        shown = view
        self.host = host
        self.look = look
        self.stand = stand
        self.shows = shows
        hold(arriving: again)
    }

    /// The slot's page is shown, for the first time or again, or it is not shown any more.
    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard let window = window else {
            return
        }
        // The look may have changed while the page was behind the tabs, and the page tells the
        // slot of it only after this: the window's own is the one it is about to be drawn in.
        let dark = window.traitCollection.userInterfaceStyle == UIUserInterfaceStyle.dark
        look = dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        hold(arriving: true)
    }

    /// Holds the host's view where it is this slot's turn: no slot holds it; or this one is
    /// shown and has just arrived, or the slot that holds it is not shown.
    private func hold(arriving: Bool) {
        guard let view = shown else {
            return
        }
        if let holder = view.superview, holder !== self {
            let turn = window != nil && (arriving || holder.window == nil)
            guard turn else {
                return
            }
        }
        if view.superview !== self {
            fit(view)
            addSubview(view)
        }
        guard let host = host else {
            return
        }
        host.look(look)
        if let stand = stand {
            host.measured(stand)
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        for view in subviews {
            fit(view)
        }
    }

    /// The view fills the slot. A slot just made has no size yet: until it has, the view keeps the
    /// one it had on the page before, so the map is never laid out for no window in between.
    private func fit(_ view: UIView) {
        if bounds.width > 0 && bounds.height > 0 {
            view.frame = bounds
        }
    }
}

/// The map view's delegate, and what the map has been set to.
final class MapHostWatch: NSObject, MLNMapViewDelegate {
    private let place: MapHost.Place
    /// The map view, once made.
    weak var map: SnowlightMapView?
    /// The one element over it, which VoiceOver finds.
    weak var element: UIView?
    /// All that hears a finger on the map: the engine's drag, pinch and taps, and the app's own tap. Kept, since the
    /// view that has them now may go with its page.
    var ears: [UIGestureRecognizer] = []
    /// What the pages draw at the school, as long as they have it.
    private let riders = NSHashTable<MapRider>.weakObjects()
    /// Whether the engine's frames wait for them.
    private var isTied = false
    /// The app's look, resolved, whose style is loaded.
    var appearance = ResolvedAppearance.dark
    /// The window and insets last measured.
    var wanted: MapLayout?
    /// Behind a panel, the point the school's marker stands at; nil for the whole country.
    var marker: CGPoint?
    /// Behind a panel, what a hand may do with it.
    var mode = MapHandMode.none
    /// Behind a panel, whether the map is the strip over it or fills the window.
    var columns = Columns.two
    /// Called as a hand begins to move the map, once for each gesture.
    var letsDown: (() -> Void)?
    private var hasLetDown = false
    /// Behind a panel, where the school shown is, as last heard: its record's place, or the place
    /// kept with it since it was picked.
    private var schoolAt: MapPlace?
    /// Whether the person asked for less motion.
    var isStill = false
    /// When the camera last moved, by a hand, a glide after one or the app, on the clock that only
    /// moves forward; nil until it has.
    private(set) var movedAt: Int64?
    /// On a map that a hand can move, the camera the app's last flight goes to, until the map is there or a hand has
    /// moved it: while there is one, the map flies there or a touch has stopped it on the way.
    private var flight: MapView?
    /// Behind a panel, whether that flight goes to the school.
    private var goesBack = false
    /// Whether the app is moving the map now, so that what the engine tells of is the end of the move before.
    private var isMoving = false
    /// Behind a panel, whether a hand can move the map; where one has moved it to; and what the page hears of it.
    private var takesHand = false
    private var moved: MapMoved?
    /// The same for the whole country, by the place in the middle of its room.
    private var countryMoved: MapMoved?
    /// The model of the window whose limits the hand is kept to; nil for none.
    private var limited: MapModel?
    let track = MapTrack()
    /// Whether the map has come to rest once.
    private var hasRested = false
    /// On the Map tab, the place it is to open at, and how close, until something else moves it.
    private var asked: (middle: MapPlace, zoom: Double)?
    /// Where the school of the open card is.
    private var ringed: MapPlace?
    /// What the live files put on the map.
    private var live = MapLive.empty
    /// Where every school is, and the work on its dots for the style now loaded.
    private var points: SchoolPoints?
    private var dotting: Task<Void, Never>?
    /// The window and insets the map was last set for, the point and the view's own size too, and
    /// the model made for them.
    private var applied: MapLayout?
    private var appliedMarker: CGPoint?
    private var appliedColumns = Columns.two
    private var appliedMode = MapHandMode.none
    private var appliedSize = CGSize.zero
    private(set) var model: MapModel?
    /// Whether a person has moved the map since it last stood at its home view.
    private let hand = MapHand()
    /// Whether the whole country is in view, on the Map tab.
    let wholeCountry = WholeCountry()
    /// The chosen school's place the map last went to.
    private var stood: MapPlace?
    /// Behind a panel, whether the map stands at the whole country, and the camera last asked for.
    private var atCountry = false
    private var heading: MapView?
    /// Behind a panel, whether a tap has zoomed the map in from there, and who hears that it is back.
    private(set) var isZoomed = false
    var cameBack: (() -> Void)?

    init(place: MapHost.Place) {
        self.place = place
        super.init()
    }

    /// Sets the map for the measured window, once the view has its size, and again when either
    /// changes, in whatever order the two come: the model, the zoom limits, the area and the
    /// camera; the home view, but where a person has moved the map.
    func apply() {
        guard let map = map, let layout = wanted, map.bounds.width > 0, map.bounds.height > 0 else {
            return
        }
        let size: CGSize = map.bounds.size
        if layout == applied && marker == appliedMarker && columns == appliedColumns && size == appliedSize && mode == appliedMode {
            return
        }
        if place == MapHost.Place.panel && (abs(layout.width - Double(size.width)) > 1 || abs(layout.height - Double(size.height)) > 1) {
            // The page's word of another size comes before the view has it: both at once, when it is laid out.
            return
        }
        let made = mapModel(MapInput(appearance: appearance, pairing: Pairing.standard, layout: layout))
        let sameSize: Bool = size == appliedSize
        applied = layout
        appliedMarker = marker
        appliedColumns = columns
        appliedMode = mode
        appliedSize = size
        model = made
        guard place == MapHost.Place.tab else {
            if isZoomed {
                // Another window, or another place in it: also where the camera asked for is the same.
                heading = nil
            }
            stand(sameSize: sameSize)
            if let element = element {
                giveVoiceOverLabel(to: element, from: made.mapLabel)
            }
            carry(map)
            tellTrack(map)
            tellCountry(map)
            #if DEBUG
            if isPictured {
                Tour.noteMapCamera(map, model: made)
                moveForThePicture()
            }
            #endif
            return
        }
        limit(map, to: made)
        if let place = asked, let there = made.opening(at: place.middle, zoom: place.zoom) {
            move(map, to: there, animated: false)
        } else if hand.hasMoved {
            move(map, to: made.constrained(MapHostWatch.camera(of: map)), animated: false)
        } else {
            hand.goesHome {
                move(map, to: home(of: made), animated: false)
            }
        }
        if let element = element {
            giveVoiceOverLabel(to: element, from: made.mapLabel)
        }
        tellCountry(map)
        carry(map)
        #if DEBUG
        if isPictured {
            Tour.noteMapCamera(map, model: made)
        }
        #endif
    }

    /// How far a hand can move the map.
    private func limit(_ map: MLNMapView, to model: MapModel) {
        map.minimumZoomLevel = model.limits.minZoom
        map.maximumZoomLevel = model.limits.maxZoom
        map.maximumScreenBounds = MLNCoordinateBounds(
            sw: CLLocationCoordinate2D(latitude: model.area.south, longitude: model.area.west),
            ne: CLLocationCoordinate2D(latitude: model.area.north, longitude: model.area.east)
        )
    }

    // What goes with the map -------------------------------------------------------------

    /// Where the school stands on the map, from its top leading corner: in the frame it is about to draw, where it is asked
    /// then. Nil before the map is set for its window, and with no school: what is drawn there stays where its page has it.
    private func school(on map: MLNMapView) -> CGPoint? {
        guard applied != nil, let school = place == MapHost.Place.tab ? live.school?.place : schoolAt else {
            return nil
        }
        return map.convert(CLLocationCoordinate2D(latitude: school.lat, longitude: school.lon), toPointTo: map)
    }

    func carry(_ rider: MapRider) {
        riders.add(rider)
        tie()
        if let map = map, let at = school(on: map) {
            MainActor.assumeIsolated {
                rider.goes(to: at, from: appliedMarker)
            }
        }
    }

    /// Everything the map carries stands where the school does.
    private func carry(_ map: MLNMapView) {
        guard isTied, let at = school(on: map) else {
            return
        }
        MainActor.assumeIsolated {
            for rider in riders.allObjects {
                rider.goes(to: at, from: appliedMarker)
            }
        }
    }

    /// Has the engine show each frame in one transaction with the views, once there is one to carry: with a view of its own
    /// on the map it does (MLNMapView.mm, updatePresentsWithTransaction, at ios-v7.1.0). That one is empty and takes no tap.
    func tie() {
        guard !isTied, let map = map, riders.anyObject != nil else {
            return
        }
        isTied = true
        let knot = MLNPointAnnotation()
        knot.coordinate = CLLocationCoordinate2D(latitude: -80, longitude: 0)
        map.addAnnotation(knot)
    }

    func mapView(_ mapView: MLNMapView, viewFor annotation: any MLNAnnotation) -> MLNAnnotationView? {
        let view = MLNAnnotationView(annotation: annotation, reuseIdentifier: nil)
        view.isEnabled = false
        view.isHidden = true
        return view
    }

    /// The engine's own pace: the display's full one from a move's first word to its last, 60 frames a second at rest.
    private func pace(_ map: MLNMapView, moves: Bool) {
        let wanted = moves ? MLNMapViewPreferredFramesPerSecond.maximum : MLNMapViewPreferredFramesPerSecond(rawValue: 60)
        guard wanted != map.preferredFramesPerSecond else {
            return
        }
        map.preferredFramesPerSecond = wanted
        #if DEBUG
        Tour.noteMapPace()
        #endif
    }

    /// Whether a finger drags or pinches the map now.
    private var isHeld: Bool {
        MainActor.assumeIsolated {
            ears.contains { ear in ear.state == UIGestureRecognizer.State.began || ear.state == UIGestureRecognizer.State.changed }
        }
    }

    /// Behind a panel, says where the marker is on a map that a hand has moved, where the camera now rests.
    private func tellTrack(_ map: MLNMapView) {
        guard place == MapHost.Place.panel else {
            return
        }
        guard moved != nil, let at = school(on: map) else {
            track.tell(nil)
            return
        }
        track.tell(MovedMarker(x: Double(at.x), y: Double(at.y), width: Double(map.bounds.width), height: Double(map.bounds.height)))
    }

    /// Says whether the whole country is in view, where the camera now rests.
    private func tellCountry(_ map: MLNMapView) {
        guard let model = model else {
            return
        }
        wholeCountry.tell(model.showsWholeCountry(MapHostWatch.camera(of: map)))
    }

    /// Where the Map tab's map opens: around the chosen school, or the whole country.
    private func home(of model: MapModel) -> MapView {
        #if DEBUG
        if Tour.makesMap {
            // The tour's pictures are of the whole country, or of the tour's own camera.
            return model.home
        }
        #endif
        guard let school = live.school else {
            return model.home
        }
        return model.home(near: school.place)
    }

    /// Behind a panel: the school at its marker's point, or what a hand has moved the map to, or the whole country
    /// where the page has no point for a marker or the school's place is not known yet. From the country to the school it
    /// flies, and the country itself makes room for the keyboard as smoothly; in a window of another
    /// size it is set there at once. A camera asked for already is left to get there: a page just made
    /// hears its safe area a moment after its window, and says again where the map stands. A flight back to the school goes on
    /// to where its point is now.
    private func stand(sameSize: Bool) {
        guard let map = map, let model = model else {
            return
        }
        let flies: Bool = (atCountry || (goesBack && flight != nil)) && sameSize && mayFly
        let camera: MapView
        if let point = marker, let school = schoolAt {
            if atCountry, countryMoved != nil {
                // The school's place has come while a hand had the country: the map stays, and the button back takes it there.
                moved = MapMoved(MapHostWatch.sight(of: map, at: MapHostWatch.camera(of: map)), x: Double(point.x), y: Double(point.y))
                countryMoved = nil
                Task { @MainActor [weak self] in
                    self?.track.isMoved = self?.moved != nil
                }
            }
            atCountry = false
            camera = moved.map { place in model.again(place, x: Double(point.x), y: Double(point.y)) }
                ?? model.placing(school, x: Double(point.x), y: Double(point.y), columns: columns)
        } else {
            atCountry = true
            camera = mode == MapHandMode.country ? home(of: countryMoved, on: model) : model.home
        }
        letHand(at: atCountry ? nil : schoolAt, on: map, model)
        if sameSize && camera == heading {
            return
        }
        heading = camera
        move(map, to: camera, animated: flies)
        leaveZoom()
    }

    /// The whole country as a hand has left it, or as it opens.
    private func home(of moved: MapMoved?, on model: MapModel) -> MapView {
        guard let moved = moved, let layout = applied else {
            return model.home
        }
        let middle = MapHostWatch.middle(of: layout)
        return model.constrained(model.again(moved, x: middle.x, y: middle.y))
    }

    /// The middle of the room the window's insets leave.
    private static func middle(of layout: MapLayout) -> (x: Double, y: Double) {
        return (x: (layout.leading + layout.width - layout.trailing) / 2, y: (layout.top + layout.height - layout.bottom) / 2)
    }

    /// Behind a panel, lets a hand move the map at a school, within the Map tab's limits where that map goes
    /// there; and the whole country, nil, where its page says so.
    private func letHand(at school: MapPlace?, on map: MLNMapView, _ model: MapModel) {
        let takes: Bool = school != nil || mode == MapHandMode.country
        if takesHand != takes {
            takesHand = takes
            heedHand(on: map)
        }
        let isKept: Bool = school.map { place in model.limitsHand(at: place) } ?? takes
        let wanted: MapModel? = isKept ? model : nil
        guard wanted != limited else {
            return
        }
        limited = wanted
        if let model = wanted {
            limit(map, to: model)
        } else {
            map.minimumZoomLevel = 0
            map.maximumZoomLevel = model.limits.maxZoom
            map.maximumScreenBounds = MLNCoordinateBounds(
                sw: CLLocationCoordinate2D(latitude: -85, longitude: -180),
                ne: CLLocationCoordinate2D(latitude: 85, longitude: 180)
            )
        }
    }

    /// Whether the map is still to be taken from the finger that has it.
    private var waitsForHand = false

    /// The engine's own gestures, on or off. Switched off under a finger, the engine would never again tell that a move
    /// begins or ends, until the app is opened anew: then they stay on until it has told the end of that drag (`handIsUp`).
    private func heedHand(on map: MLNMapView) {
        waitsForHand = !takesHand && isHeld
        if waitsForHand {
            letGo()
        } else {
            map.isScrollEnabled = takesHand
            map.isZoomEnabled = takesHand
        }
    }

    /// Takes the map out of the fingers that drag or pinch it: they are done with it, and move nothing more until they
    /// come down anew. The engine hears it as the end of that drag.
    private func letGo() {
        MainActor.assumeIsolated {
            for ear in ears where ear.state == UIGestureRecognizer.State.began || ear.state == UIGestureRecognizer.State.changed {
                ear.isEnabled = false
                ear.isEnabled = true
            }
        }
        hasLetDown = false
    }

    /// The finger that had the map as it was taken away is up: the gestures go off now, and the map to where its page has it.
    private func handIsUp(from map: MLNMapView) {
        guard waitsForHand, !isHeld else {
            return
        }
        heedHand(on: map)
        if let camera = heading {
            move(map, to: camera, animated: false)
        }
    }

    /// Behind a panel, what the map shows is where a hand has moved it to: the camera is kept as its page's own,
    /// so that the same word said again leaves the map, and a finger on it, be.
    private func keep(_ camera: MapView, on map: MLNMapView) {
        guard place == MapHost.Place.panel, takesHand, let model = model else {
            return
        }
        if atCountry {
            guard let layout = applied else {
                return
            }
            let middle = MapHostWatch.middle(of: layout)
            let place = MapMoved(MapHostWatch.sight(of: map, at: camera), x: middle.x, y: middle.y)
            countryMoved = place
            heading = home(of: place, on: model)
            return
        }
        guard let point = marker else {
            return
        }
        let x = Double(point.x)
        let y = Double(point.y)
        let place = MapMoved(MapHostWatch.sight(of: map, at: camera), x: x, y: y)
        moved = place
        heading = model.again(place, x: x, y: y)
        if !track.isMoved {
            track.isMoved = true
        }
    }

    /// Behind a panel, back to the school from where a hand has moved the map; and out of the hand, or a finger still on it
    /// would take it away again under the page.
    func goBack() {
        letGo()
        guard let map = map, let model = model, let point = marker, let school = schoolAt, moved != nil else {
            return
        }
        moved = nil
        track.isMoved = false
        let camera = model.placing(school, x: Double(point.x), y: Double(point.y), columns: columns)
        heading = camera
        move(map, to: camera, animated: mayFly)
        tellTrack(map)
    }

    /// Behind a panel, all of the country again, from where a hand has moved it.
    func showCountry() {
        guard atCountry, let map = map, let model = model, countryMoved != nil else {
            return
        }
        countryMoved = nil
        heading = model.home
        move(map, to: model.home, animated: mayFly)
    }

    /// Behind a panel, another school is made home, or the page is left. A page may be laid out just now, when nothing may be
    /// published: the page hears of it right after.
    func forgetMove() {
        letGo()
        countryMoved = nil
        guard moved != nil else {
            return
        }
        moved = nil
        flight = nil
        if marker != nil {
            stand(sameSize: true)
        }
        Task { @MainActor [weak self] in
            guard let self = self, self.moved == nil else {
                return
            }
            self.track.isMoved = false
            self.track.tell(nil)
        }
    }

    /// On the Map tab, the place it opens at from now on, also where its window is not measured yet.
    func open(at middle: MapPlace, zoom: Double) {
        asked = (middle: middle, zoom: zoom)
        hand.moved()
        guard let map = map, let model = model else {
            return
        }
        guard let there = model.opening(at: middle, zoom: zoom) else {
            asked = nil
            return
        }
        move(map, to: there, animated: false)
    }

    /// Zooms in toward the schools a tap could mean. On the Map tab, and behind a panel at the school, it is as if
    /// a hand had moved the map; on the country behind a panel the map stays there until its page has it stand
    /// elsewhere, or again (`standAgain`).
    func zoomIn(to view: MapView) -> MapZoomed? {
        guard let map = map else {
            return nil
        }
        guard place == MapHost.Place.panel else {
            asked = nil
            hand.moved()
            move(map, to: view, animated: mayFly)
            return nil
        }
        if takesHand {
            keep(view, on: map)
            move(map, to: view, animated: mayFly)
            return nil
        }
        guard let from = heading else {
            return nil
        }
        isZoomed = true
        move(map, to: view, animated: mayFly)
        return MapZoomed(from: from, to: view)
    }

    /// Behind a panel, back to where its page has the map stand, from where a tap has zoomed it in to.
    func standAgain() {
        guard isZoomed, let map = map, let camera = heading else {
            return
        }
        move(map, to: camera, animated: mayFly)
        leaveZoom()
    }

    private func leaveZoom() {
        if isZoomed {
            isZoomed = false
            cameBack?()
        }
    }

    /// Not where the person asked for less motion, nor on a launch of the picture tour, whose
    /// pictures stand still.
    private var mayFly: Bool {
        #if DEBUG
        if Tour.makesMap {
            return false
        }
        #endif
        return !isStill
    }

    /// From so many steps of zoom on, the way there is the engine's flight, which slides and zooms along one curve and
    /// keeps the place it goes to in the window. Its plain move does the two apart: over many steps the school swung
    /// out of the window and came back at the end.
    private static let farSteps = 0.5

    /// How long a flight over so many steps of zoom takes, in seconds: the plain move's 0.3, and longer the farther.
    private static func flightTime(_ steps: Double) -> TimeInterval {
        min(0.9, 0.3 + 0.08 * steps)
    }

    /// Sets the camera. The engine tells of a flight frame by frame, but not of a jump until it is over, so
    /// the move is timed here too. And it ends the flight before this one, and tells of that, before it
    /// starts: what is kept of this one is kept after.
    private func move(_ map: MLNMapView, to camera: MapView, animated: Bool) {
        isMoving = true
        let middle = CLLocationCoordinate2D(latitude: camera.lat, longitude: camera.lon)
        let steps: Double = abs(camera.zoom - map.zoomLevel)
        if animated && steps >= MapHostWatch.farSteps {
            let height: CLLocationDistance = MLNAltitudeForZoomLevel(camera.zoom, 0, camera.lat, map.frame.size)
            let there = MLNMapCamera(lookingAtCenter: middle, altitude: height, pitch: 0, heading: 0)
            map.fly(to: there, withDuration: MapHostWatch.flightTime(steps))
        } else {
            map.setCenter(middle, zoomLevel: camera.zoom, animated: animated)
        }
        isMoving = false
        movedAt = DeviceClock.forward()
        flight = animated && (place == MapHost.Place.tab || takesHand) ? camera : nil
        goesBack = atCountry ? countryMoved == nil : moved == nil
    }

    /// Has the flight a touch has stopped go on to where it was going: also back to the school, where the touch
    /// had the button back come again.
    func flyOn() {
        guard let map = map, let camera = flight else {
            return
        }
        if place == MapHost.Place.panel {
            guard (atCountry ? countryMoved : moved) != nil else {
                return
            }
            if goesBack {
                atCountry ? showCountry() : goBack()
                return
            }
            keep(camera, on: map)
        }
        move(map, to: camera, animated: mayFly)
    }

    /// The camera the map shows.
    private static func camera(of map: MLNMapView) -> MapView {
        MapView(lat: map.centerCoordinate.latitude, lon: map.centerCoordinate.longitude, zoom: map.zoomLevel)
    }

    /// A camera, and the map's own size.
    private static func sight(of map: MLNMapView, at camera: MapView) -> MapSight {
        MapSight(camera: camera, width: Double(map.bounds.width), height: Double(map.bounds.height))
    }

    /// Back to the home view.
    func goHome(animated: Bool) {
        guard let map = map, let model = model else {
            return
        }
        asked = nil
        // A glide still running ends within this call, and is no move away from there.
        hand.goesHome {
            move(map, to: home(of: model), animated: animated)
        }
    }

    /// Behind a panel, where the school chosen is: a page that shows its marker has the map there at once.
    func expect(_ place: MapPlace) {
        schoolAt = place
        if marker != nil {
            stand(sameSize: true)
        }
        if let map = map {
            carry(map)
        }
    }

    /// What the live files put on the map, from now on.
    func show(_ next: MapLive) {
        let lights = next.lights != live.lights || next.chances != live.chances
        let school = next.school != live.school
        live = next
        if lights {
            fillLights()
        }
        if school {
            fillSchool()
        }
        // A school's place moved by its record: what is drawn there goes to it, once the map has gone too.
        defer {
            if school, let map = map {
                carry(map)
            }
        }
        if place == MapHost.Place.panel {
            // No place is no news here either: the map stays where it is.
            if school, let found = next.school?.place {
                schoolAt = found
                if marker != nil {
                    stand(sameSize: true)
                }
            }
            return
        }
        // No place is no news: the same school's is not had for a moment while a new edition of
        // the directory is read, and the map stays where it is.
        guard let found = next.school?.place, found != stood else {
            return
        }
        // Another school is chosen: the map goes to it, wherever a person had moved it. The first one
        // found moves it only where nobody has.
        let isAnother: Bool = stood != nil
        stood = found
        guard isAnother || !hand.hasMoved else {
            return
        }
        asked = nil
        hand.goesHome {
            if let map = map, let model = model {
                move(map, to: home(of: model), animated: false)
            }
        }
    }

    // The live sources --------------------------------------------------------------------

    /// Another style has loaded, its live sources empty.
    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
        fill()
    }

    /// Fills the live sources of the style now loaded, and the ring's.
    func fill() {
        fillLights()
        fillSchool()
        fillRing()
        unseen = []
        drawRoads()
        fillDots()
    }

    /// Where every school is, from now on: another list only with another edition of the directory.
    func know(_ points: SchoolPoints) {
        guard points != self.points else {
            return
        }
        self.points = points
        fillDots()
    }

    /// Every school's dot, once their source is made. Another style loaded meanwhile asks again, for itself.
    private func fillDots() {
        dotting?.cancel()
        guard let points = points, map?.style != nil else {
            return
        }
        dotting = Task { @MainActor [weak self] in
            let source = await SchoolDots.source(of: points)
            guard !Task.isCancelled, let style = self?.map?.style else {
                return
            }
            SchoolDots.put(source, in: style)
            #if DEBUG
            if self?.isPictured == true {
                Tour.noteMapDots()
            }
            #endif
        }
    }

    /// The ring round the school of the open card, from now on.
    func ring(_ place: MapPlace?) {
        ringed = place
        fillRing()
    }

    private func fillRing() {
        guard let source = liveSource(MapNames.tappedSchool) else {
            return
        }
        var shapes: [MLNShape & MLNFeature] = []
        if let place = ringed {
            let point = MLNPointFeature()
            point.coordinate = CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
            shapes.append(point)
        }
        source.shape = MLNShapeCollectionFeature(shapes: shapes)
    }

    /// Moves the map up by what the ringed school lacks to stand clear of the card, as far as the map goes. The
    /// pages with a floating panel do not ask for it: their card has its own room.
    func keepClear(above top: CGFloat) {
        guard place == MapHost.Place.tab || takesHand, let map = map, let model = model, let school = ringed else {
            return
        }
        let at: CGPoint = map.convert(CLLocationCoordinate2D(latitude: school.lat, longitude: school.lon), toPointTo: map)
        let over: CGFloat = at.y - (top - CGFloat(MapCardPlace.clear))
        guard over > 0 else {
            return
        }
        let middle = CGPoint(x: map.bounds.midX, y: map.bounds.midY + over)
        let center: CLLocationCoordinate2D = map.convert(middle, toCoordinateFrom: map)
        let camera = model.constrained(MapView(lat: center.latitude, lon: center.longitude, zoom: map.zoomLevel))
        keep(camera, on: map)
        move(map, to: camera, animated: mayFly)
    }

    /// The closings file's code of a status (the style's colors are written by it).
    private static func code(_ status: StatusKey?) -> Int {
        switch status {
        case .some(.closed):
            return 0
        case .some(.delayed):
            return 1
        case .some(.remote):
            return 2
        case .some(.earlyDismissal):
            return 3
        case .none:
            return -1
        }
    }

    /// The source of a name in the style now loaded.
    private func liveSource(_ name: String) -> MLNShapeSource? {
        map?.style?.source(withIdentifier: name) as? MLNShapeSource
    }

    /// The lights: one point collection a status, in the order they are drawn.
    private func fillLights() {
        guard let source = liveSource(MapNames.lights) else {
            return
        }
        var shapes: [MLNShape & MLNFeature] = []
        for group in live.chances {
            shapes.append(MapHostWatch.lights(at: group.places, code: group.code))
        }
        for group in live.lights {
            shapes.append(MapHostWatch.lights(at: group.places, code: MapHostWatch.code(group.status)))
        }
        source.shape = MLNShapeCollectionFeature(shapes: shapes)
    }

    private static func lights(at places: [MapPlace], code: Int) -> MLNPointCollectionFeature {
        let spots: [CLLocationCoordinate2D] = places.map { place in
            CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon)
        }
        let shape: MLNPointCollectionFeature = MLNPointCollectionFeature(coordinates: spots, count: UInt(spots.count))
        shape.attributes = [MapNames.light: NSNumber(value: code)]
        return shape
    }

    // The roads ----------------------------------------------------------------------------

    /// Whether the roads and their names are drawn; the layers of the style now loaded that are hidden for it, which the
    /// style itself has in sight.
    private var hasRoads = true
    private var unseen: [String] = []

    func roads(_ shown: Bool) {
        if shown != hasRoads {
            hasRoads = shown
            drawRoads()
        }
    }

    private func drawRoads() {
        guard let style = map?.style else {
            return
        }
        if hasRoads {
            for name in unseen {
                style.layer(withIdentifier: name)?.isVisible = true
            }
            unseen = []
            return
        }
        for name in MapNames.roadLayers {
            if let layer = style.layer(withIdentifier: name), layer.isVisible {
                layer.isVisible = false
                unseen.append(name)
            }
        }
    }

    /// The chosen school's point. Behind My School its marker is drawn by the page instead
    /// (MySchool/MapWindow.swift).
    private func fillSchool() {
        guard place == MapHost.Place.tab, let source = liveSource(MapNames.chosenSchool) else {
            return
        }
        var shapes: [MLNShape & MLNFeature] = []
        if let school = live.school {
            let point = MLNPointFeature()
            point.coordinate = CLLocationCoordinate2D(latitude: school.place.lat, longitude: school.place.lon)
            point.attributes = [MapNames.light: NSNumber(value: MapHostWatch.code(school.status))]
            shapes.append(point)
        }
        source.shape = MLNShapeCollectionFeature(shapes: shapes)
    }

    // The map's own news ------------------------------------------------------------------

    /// Whether a person's gesture is among the engine's reasons for a new camera. A view given
    /// another size has none of them, and the app's own word may be left over beside a gesture's
    /// (setCenter to the camera the map is already at says it and changes nothing).
    private static func byHand(_ reason: MLNCameraChangeReason) -> Bool {
        let gestures: [MLNCameraChangeReason] = [
            MLNCameraChangeReason.gesturePan,
            MLNCameraChangeReason.gesturePinch,
            MLNCameraChangeReason.gestureZoomIn,
            MLNCameraChangeReason.gestureZoomOut,
            MLNCameraChangeReason.gestureOneFingerZoom,
        ]
        return gestures.contains { gesture in reason.contains(gesture) }
    }

    func mapView(_ mapView: MLNMapView, regionWillChangeWith reason: MLNCameraChangeReason, animated: Bool) {
        // Any other change is a jump, over at once: the app's own, or a view that is given another size, as under a finger
        // that lets the panel down.
        if animated || MapHostWatch.byHand(reason) {
            pace(mapView, moves: true)
        }
    }

    /// While the camera moves, frame by frame.
    func mapView(_ mapView: MLNMapView, regionIsChangingWith reason: MLNCameraChangeReason) {
        movedAt = DeviceClock.forward()
        if MapHostWatch.byHand(reason) {
            pace(mapView, moves: true)
            flight = nil
            asked = nil
            keep(MapHostWatch.camera(of: mapView), on: mapView)
            if !hasLetDown, let act = letsDown {
                hasLetDown = true
                Task { @MainActor in
                    act()
                }
            }
        }
    }

    /// A frame is about to be drawn, on the main thread, with the camera the map has now: what goes with the map goes to
    /// where that frame has the school, and is shown with it.
    func mapViewWillStartRenderingFrame(_ mapView: MLNMapView) {
        carry(mapView)
    }

    /// When a flight is over: it is there, unless the engine says that a touch, or the next move, stopped
    /// it. And when a gesture ends: the nearest allowed camera, if the map is not at it. A flight behind a panel that
    /// a touch has stopped leaves the map where it is, away from the school, with the button back.
    func mapView(_ mapView: MLNMapView, regionDidChangeWith reason: MLNCameraChangeReason, animated: Bool) {
        // The app may set the map under a finger: that drag goes on.
        if !isMoving && !isHeld {
            pace(mapView, moves: false)
        }
        let byHand: Bool = MapHostWatch.byHand(reason)
        hasLetDown = false
        defer {
            handIsUp(from: mapView)
        }
        if byHand || !reason.contains(MLNCameraChangeReason.transitionCancelled) {
            flight = nil
        }
        tellCountry(mapView)
        #if DEBUG
        if let model = model, place == MapHost.Place.tab || takesHand {
            Tour.noteMapRest(mapView, byHand: byHand, isWhole: model.showsWholeCountry(MapHostWatch.camera(of: mapView)))
        }
        #endif
        let seen = MapHostWatch.camera(of: mapView)
        if place == MapHost.Place.panel, !byHand, !isMoving, flight != nil {
            keep(seen, on: mapView)
        }
        defer {
            tellTrack(mapView)
        }
        guard byHand, let model = model, place == MapHost.Place.tab || (takesHand && !isMoving) else {
            return
        }
        hand.moved()
        let isFree: Bool = place == MapHost.Place.panel && limited == nil
        let allowed = isFree ? seen : model.constrained(seen)
        keep(allowed, on: mapView)
        if allowed != seen {
            move(mapView, to: allowed, animated: true)
        }
    }

    /// The map has all it needs and draws no more. The first time, it draws once again a second later: its last frame can
    /// get lost on the way to a busy screen, and a map at rest would stay half drawn until a finger moves it.
    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {
        // The end of a move has said it already, but the engine tells of none where the map was taken from a finger (`letHand`).
        if !isHeld {
            pace(mapView, moves: false)
            handIsUp(from: mapView)
        }
        #if DEBUG
        if isPictured {
            Tour.noteMapIdle()
        }
        #endif
        guard !hasRested else {
            return
        }
        hasRested = true
        Task { @MainActor [weak mapView] in
            try? await Task.sleep(for: .seconds(1))
            mapView?.triggerRepaint()
        }
    }

    #if DEBUG
    /// On a launch that asks for it, moves the map as a finger would, once it stands at the school: right after the
    /// page is laid out, as the page is then told of it.
    private func moveForThePicture() {
        guard takesHand, moved == nil, let way = Tour.mapWay else {
            return
        }
        Task { @MainActor [weak self] in
            guard let self = self, self.moved == nil, let map = self.map, let model = self.model else {
                return
            }
            let middle = CGPoint(x: map.bounds.midX - way.width, y: map.bounds.midY - way.height)
            let there: CLLocationCoordinate2D = map.convert(middle, toCoordinateFrom: map)
            let camera = model.constrained(MapView(lat: there.latitude, lon: there.longitude, zoom: map.zoomLevel))
            self.keep(camera, on: map)
            self.move(map, to: camera, animated: false)
            Tour.noteMapCamera(map, model: model)
        }
    }

    /// Whether this is the one map the picture tour looks at: the Map tab's, or on a launch that
    /// pictures the whole country behind a panel, that one.
    var isPictured: Bool {
        Tour.makesPanelMap ? place == MapHost.Place.panel : place == MapHost.Place.tab
    }

    func mapViewDidFinishRenderingMap(_ mapView: MLNMapView, fullyRendered: Bool) {
        if isPictured {
            Tour.noteMapRendered(fully: fullyRendered)
        }
    }

    func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
        if isPictured {
            Tour.noteMapFailed(error)
        }
    }
    #endif
}
