// A map view and what it shows (M3 2.4). A host makes its one map view, once, with
// init(frame:styleJSON:) and the style text of Map/MapStyles.swift, and hands it to the slot
// that shows it: MapSlot below is a small container that adds that same view as its subview,
// filling the slot. The view is never made again: not on a tab switch, a look switch or a
// fold.
//
// The app holds two (Map/MapFeed.swift): the Map tab's, which a person moves, and the one
// behind My School's panel and Call it's (MySchool/MapWindow.swift), which takes no touch and
// stands where the school's marker is drawn. Those two pages each have a slot for it, and the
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
// sources: a look switch, or the school archive's address.
//
// A tap (Map/MapTaps.swift). The view hears one finger's one tap, and tells what the map shows under
// it, how close the map is and the model of its window; what that does is SnowlightCore's to say
// (Screens/MapTap.swift), and the card is Map/MapCards.swift's. A third source holds the ring round
// the school of the open card. The map behind the panels takes no other touch: it is not moved by
// hand, and only the open iPhone Duo's pages let a touch through to it.
//
// A tap that could mean several schools zooms the map in toward them (`zoomIn`; lead ruling R38), by
// the same flight as every other of the app's, or at once where the person asked for less motion. On the
// Map tab that counts as the person's own move, so nothing the app hears later takes it back but
// another school chosen. Behind a panel, where no hand can move the map back, it goes back to where its
// page has it stand by a tap where no school is, by leaving the page, and by whatever moves the map
// there anyway: another window, the keyboard, another school. The same place said again leaves it be.
//
// The engine stops a flight at any touch of a map that a hand can move, so on the Map tab the camera a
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
    /// Where the home school stands on the Map tab's map.
    var homeSpot: HomeSpot {
        watch.homeSpot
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
        // Its style is loaded already (MLNMapView's setStyleJSON: reads it before it returns),
        // before there was a delegate to hear it.
        watch.fill()
        holder.addSubview(map)
        guard place == Place.tab else {
            // A picture behind the panel: the marker and the panel over it say what it shows. No
            // hand moves it; a tap on it is heard where the page lets one through.
            map.isScrollEnabled = false
            map.isZoomEnabled = false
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
        Tour.noteMapMade(map, element: element)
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
struct MapStand: Equatable {
    let layout: MapLayout
    let marker: CGPoint?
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
    /// The app's look, resolved, whose style is loaded.
    var appearance = ResolvedAppearance.dark
    /// The window and insets last measured.
    var wanted: MapLayout?
    /// Behind a panel, the point the school's marker stands at; nil for the whole country.
    var marker: CGPoint?
    /// Behind a panel, whether the map is the strip over it or fills the window.
    var columns = Columns.two
    /// Behind a panel, where the school shown is, as last heard: its record's place, or the place
    /// kept with it since it was picked.
    private var schoolAt: MapPlace?
    /// Whether the person asked for less motion.
    var isStill = false
    /// When the camera last moved, by a hand, a glide after one or the app, on the clock that only
    /// moves forward; nil until it has.
    private(set) var movedAt: Int64?
    /// On the Map tab, the camera the app's last flight goes to, until the map is there or a hand has moved
    /// it: while there is one, the map flies there or a touch has stopped it on the way.
    private var flight: MapView?
    /// Where the school of the open card is.
    private var ringed: MapPlace?
    /// What the live files put on the map.
    private var live = MapLive.empty
    /// The window and insets the map was last set for, the point and the view's own size too, and
    /// the model made for them.
    private var applied: MapLayout?
    private var appliedMarker: CGPoint?
    private var appliedColumns = Columns.two
    private var appliedSize = CGSize.zero
    private(set) var model: MapModel?
    /// Whether a person has moved the map since it last stood at its home view.
    private let hand = MapHand()
    /// Whether the whole country is in view, on the Map tab.
    let wholeCountry = WholeCountry()
    /// Where the home school stands in the window, on the Map tab.
    let homeSpot = HomeSpot()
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
        if layout == applied && marker == appliedMarker && columns == appliedColumns && size == appliedSize {
            return
        }
        let made = mapModel(MapInput(appearance: appearance, pairing: Pairing.standard, layout: layout))
        let sameSize: Bool = size == appliedSize
        applied = layout
        appliedMarker = marker
        appliedColumns = columns
        appliedSize = size
        model = made
        guard place == MapHost.Place.tab else {
            if isZoomed {
                // Another window, or another place in it: also where the camera asked for is the same.
                heading = nil
            }
            stand(sameSize: sameSize)
            #if DEBUG
            if isPictured {
                Tour.noteMapCamera(map, model: made)
            }
            #endif
            return
        }
        map.minimumZoomLevel = made.limits.minZoom
        map.maximumZoomLevel = made.limits.maxZoom
        map.maximumScreenBounds = MLNCoordinateBounds(
            sw: CLLocationCoordinate2D(latitude: made.area.south, longitude: made.area.west),
            ne: CLLocationCoordinate2D(latitude: made.area.north, longitude: made.area.east)
        )
        if hand.hasMoved {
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
        tellSpot(map, isLater: true)
        #if DEBUG
        Tour.noteMapCamera(map, model: made)
        #endif
    }

    /// Says where the home school stands in the window (Map/MapHomeName.swift).
    private func tellSpot(_ map: MLNMapView, isLater: Bool) {
        guard place == MapHost.Place.tab else {
            return
        }
        let at: CGPoint? = live.school.map { school in
            map.convert(CLLocationCoordinate2D(latitude: school.place.lat, longitude: school.place.lon), toPointTo: map)
        }
        homeSpot.tell(at, isLater: isLater)
    }

    /// Says whether the whole country is in view, where the camera now rests.
    private func tellCountry(_ map: MLNMapView) {
        guard place == MapHost.Place.tab, let model = model else {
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

    /// Behind a panel: the school at its marker's point, or the whole country where the page has no
    /// point for a marker or the school's place is not known yet. From the country to the school it
    /// flies, and the country itself makes room for the keyboard as smoothly; in a window of another
    /// size it is set there at once. A camera asked for already is left to get there: a page just made
    /// hears its safe area a moment after its window, and says again where the map stands.
    private func stand(sameSize: Bool) {
        guard let map = map, let model = model else {
            return
        }
        let flies: Bool = atCountry && sameSize && mayFly
        let camera: MapView
        if let point = marker, let school = schoolAt {
            atCountry = false
            camera = model.placing(school, x: Double(point.x), y: Double(point.y), columns: columns)
        } else {
            atCountry = true
            camera = model.home
        }
        if sameSize && camera == heading {
            return
        }
        heading = camera
        move(map, to: camera, animated: flies)
        leaveZoom()
    }

    /// Zooms in toward the schools a tap could mean. On the Map tab it is as if a hand had moved the
    /// map; behind a panel the map stays there until its page has it stand elsewhere, or again
    /// (`standAgain`).
    func zoomIn(to view: MapView) -> MapZoomed? {
        guard let map = map else {
            return nil
        }
        guard place == MapHost.Place.panel else {
            hand.moved()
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

    /// Sets the camera. The engine tells of a flight frame by frame, but not of a jump until it is over, so
    /// the move is timed here too. And it ends the flight before this one, and tells of that, before it
    /// starts: what is kept of this one is kept after.
    private func move(_ map: MLNMapView, to camera: MapView, animated: Bool) {
        map.setCenter(CLLocationCoordinate2D(latitude: camera.lat, longitude: camera.lon), zoomLevel: camera.zoom, animated: animated)
        movedAt = DeviceClock.forward()
        flight = animated && place == MapHost.Place.tab ? camera : nil
    }

    /// Has the flight a touch has stopped go on to where it was going. Behind a panel the engine hears no
    /// touch, and stops none.
    func flyOn() {
        guard let map = map, let camera = flight else {
            return
        }
        move(map, to: camera, animated: mayFly)
    }

    /// The camera the map shows.
    private static func camera(of map: MLNMapView) -> MapView {
        MapView(lat: map.centerCoordinate.latitude, lon: map.centerCoordinate.longitude, zoom: map.zoomLevel)
    }

    /// Back to the home view.
    func goHome(animated: Bool) {
        guard let map = map, let model = model else {
            return
        }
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
            if let map = map {
                tellSpot(map, isLater: true)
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

    /// Moves the Map tab's map up by what the ringed school lacks to stand clear of the card, as far
    /// as the map goes. Behind a panel the map stays: the home school's marker stands on it.
    func keepClear(above top: CGFloat) {
        guard place == MapHost.Place.tab, let map = map, let model = model, let school = ringed else {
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

    /// The chosen school's point. Behind My School its marker is drawn over the map instead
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

    /// While the camera moves, frame by frame.
    func mapView(_ mapView: MLNMapView, regionIsChangingWith reason: MLNCameraChangeReason) {
        movedAt = DeviceClock.forward()
        tellSpot(mapView, isLater: false)
        if MapHostWatch.byHand(reason) {
            flight = nil
        }
    }

    /// When a flight is over: it is there, unless the engine says that a touch, or the next move, stopped
    /// it. And when a gesture ends: the nearest allowed camera, if the map is not at it.
    func mapView(_ mapView: MLNMapView, regionDidChangeWith reason: MLNCameraChangeReason, animated: Bool) {
        let byHand: Bool = MapHostWatch.byHand(reason)
        if byHand || !reason.contains(MLNCameraChangeReason.transitionCancelled) {
            flight = nil
        }
        tellCountry(mapView)
        tellSpot(mapView, isLater: true)
        #if DEBUG
        if place == MapHost.Place.tab, let model = model {
            Tour.noteMapRest(mapView, byHand: byHand, isWhole: model.showsWholeCountry(MapHostWatch.camera(of: mapView)))
        }
        #endif
        guard byHand, place == MapHost.Place.tab, let model = model else {
            return
        }
        hand.moved()
        let seen = MapHostWatch.camera(of: mapView)
        let allowed = model.constrained(seen)
        if allowed != seen {
            move(mapView, to: allowed, animated: true)
        }
    }

    #if DEBUG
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

    func mapViewDidBecomeIdle(_ mapView: MLNMapView) {
        if isPictured {
            Tour.noteMapIdle()
        }
    }

    func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
        if isPictured {
            Tour.noteMapFailed(error)
        }
    }
    #endif
}
