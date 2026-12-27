// "Pick your school": what the app opens to until a school is picked, as approved draft 3 draws
// it (onboarding-pick-light.html; on the closed iPhone Duo, duo/html/closed-pick-light.html):
// the wordmark over the map's ground, and over it a sheet with the title, the search field, "Use
// my location", the schools found and Continue, which makes the picked one the home school.
//
// Left out of the drawing, each as the lead ruled it (R36): the map picture and its pins (the
// ground is M1's plain one; the map engine is the Map tab's), the school logos and the grades; and
// the app's icon beside the wordmark, which no asset of the kit holds.
//
// On an iPhone Duo, Continue is the phone's own round glass button with the draft's chevron (the
// owner's ruling, duo/ROUND7-BRIEF.md 1), in place of the wide one at the sheet's foot: an item of
// the bottom bar of a navigation stack, which the system stands among its side controls, at their
// foot. The system draws an item there only with a symbol and a title (Apple, "Adjusting bar
// behavior on iPhone Duo"), so it is a label of both; its title, "Continue", is what VoiceOver
// reads, as on every other phone. The stack also has a navigation bar at the top, with nothing in
// it; the screen is laid out from the window's own top, as if it were not there. Open, the sheet is
// the panel that floats over the map (Panel/GlassPanel.swift), as every page there (duo/NOTES.md,
// "Open display: the other tabs"): the live map of the whole country, with the schools found on it
// and the wordmark over it (Pick/CountryMap.swift; lead ruling R36f). Closed, with Under the
// controls chosen, the sheet's ground runs on under the side controls, as My School's.
//
// The drawing shows no keyboard. While one is up, the sheet rises to the top of the screen and
// Continue steps out of its way, so the results have the room between the field and the keys; a
// tap on a school puts the keyboard away and brings both back (SnowlightCore's PickPlace). A finger
// takes the sheet there too, by its grabber or where the list has nothing to scroll, and Continue then
// stays: the list has more room. Pulled down it is as drawn again, and the keyboard goes
// (Panel/PanelDrag.swift). The panel of the open iPhone Duo has one height, which frames the
// country, and so no grabber.
//
// "Not now", in plain grey at the right of the title, goes on to the map with no school (lead, Dec 25, 2026). It
// is in the title's own line, so nothing under it moves, and stands in the sheet, so it is there while a name is
// typed too; where the two have no room beside each other, it has a line over the title.
//
// The screen covers the whole window, tab bar included (Shell/RootView.swift shows it over the
// tabs). It is laid out from the room the window gives and nothing about the device.

import SnowlightCore
import SwiftUI

struct PickScreen: View {
    @ObservedObject var search: SchoolSearch
    /// True where the screen is back because the school picked is no longer in the site's
    /// directory: the line under the title then says so.
    let isBack: Bool
    /// The country's map behind the panel on the open iPhone Duo, once there is one, and what the
    /// live files put on it.
    let country: MapHost?
    let live: MapLive
    /// Called with whether that map is seen: on the open Duo alone, and no more once it is folded
    /// or the screen is gone.
    let seesCountry: (Bool) -> Void
    /// Called when "Not now" is tapped.
    let notNow: () -> Void
    /// Called with the picked school when Continue is tapped.
    let choose: (PickRow) -> Void

    @State private var query: SearchQuery
    @FocusState private var typing: Bool
    @Environment(\.windowDots) private var dots
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.scenePhase) private var scenePhase
    /// Whether the sheet was taken up by hand, and where a finger has its top edge; nil while none does.
    @State private var isUp = false
    @State private var dragged: CGFloat?
    /// How tall Continue is with its fade: 102 as drawn, taller where its word is.
    @State private var goOnHeight: CGFloat = 102
    /// How far the results are scrolled, kept over a fold.
    @State private var kept = KeptScroll()
    /// The safe area's top on an iPhone Duo, without the navigation stack's own bar.
    @State private var clearTop: CGFloat = 0
    /// The height of what the panel that floats over the map holds, once it is laid out.
    @State private var holds: CGFloat?

    /// `query` is what the field holds at first: nothing, but for a picture of the tour.
    init(
        search: SchoolSearch,
        query: SearchQuery = SearchQuery(),
        isBack: Bool = false,
        country: MapHost?,
        live: MapLive,
        seesCountry: @escaping (Bool) -> Void,
        notNow: @escaping () -> Void,
        choose: @escaping (PickRow) -> Void
    ) {
        self.search = search
        self.isBack = isBack
        self.country = country
        self.live = live
        self.seesCountry = seesCountry
        self.notNow = notNow
        self.choose = choose
        _query = State(initialValue: query)
    }

    var body: some View {
        stage
            .animation(.easeOut(duration: 0.25), value: typing)
            .onChange(of: query) {
                search.ask(query)
            }
            .onAppear {
                search.open()
            }
            .onChange(of: scenePhase) {
                if scenePhase == ScenePhase.active {
                    search.lookAgain()
                }
            }
            .onDisappear {
                search.close()
                seesCountry(false)
            }
    }

    /// On an iPhone Duo, open or closed, the screen is in a navigation stack, whose bar holds
    /// Continue; on any other phone it stands alone. A phone never goes from one to the other.
    @ViewBuilder private var stage: some View {
        if hasSideControls {
            NavigationStack {
                screen
                    // From the window's top edge: the stack's bar has nothing in it (on the closed
                    // Duo it is 54 high, from 24 down: the search tab's, duo job of run 50971930374).
                    .ignoresSafeArea(.container, edges: Edge.Set.top)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: PickScreen.goOnPlace) {
                            goOnAtTheSide(PickModel(search.state, gone: isBack))
                        }
                    }
            }
            .tint(Color.token(.mapInk))
            .background {
                // Outside the stack and in the safe area: its top is the window's own.
                Color.clear
                    .accessibilityHidden(true)
                    .onGeometryChange(for: CGFloat.self) { room in
                        room.frame(in: .global).minY
                    } action: { top in
                        clearTop = top
                    }
            }
        } else {
            screen
        }
    }

    /// The bar the system stands among an iPhone Duo's side controls. In the picture tour's room of the
    /// open Duo, on a phone that would stand it at the window's foot, the bar at the top.
    private static var goOnPlace: ToolbarItemPlacement {
        #if DEBUG
        if Tour.opensRoom {
            return ToolbarItemPlacement.topBarTrailing
        }
        #endif
        return ToolbarItemPlacement.bottomBar
    }

    private var screen: some View {
        let model = PickModel(search.state, gone: isBack)
        return GeometryReader { room in
            // How far down the window this room starts, and where the window's safe area does.
            let start = room.safeAreaInsets.top
            let top = hasSideControls ? clearTop : start
            let foot = room.safeAreaInsets.bottom
            let height = room.size.height + start + foot
            // The draft's wordmark is centred 75 down the window, and on the closed Duo, whose safe
            // area starts at its top edge, 37.
            let brand: CGFloat = top - start + (isOutside ? 26 : 2)
            let panel: FloatingPlace? = floats(in: room.size, top: top, foot: foot)
            ZStack(alignment: .topLeading) {
                if let floating = panel {
                    CountryMap(
                        host: country,
                        live: live,
                        state: search.state,
                        floating: floating,
                        holds: holds,
                        top: top,
                        trailing: room.safeAreaInsets.trailing,
                        foot: start + room.size.height,
                        brand: model.brand
                    )
                    GlassPanel(floating: floating, kept: kept, moves: false, holds: { tall in holds = tall }) {
                        column(model)
                            .padding(.bottom, CGFloat(FloatingPlace.foot))
                    }
                    .scrollDismissesKeyboard(.interactively)
                } else {
                    ground
                    if !typing && !isUp {
                        ShownLabel(model.brand)
                            .typeStyle(.wordmark)
                            .foregroundStyle(Color.token(.mapInk))
                            .padding(.leading, max(margin, dots))
                            .padding(.top, brand)
                    }
                    let heights = PanelHeights.picking(windowHeight: Double(height), topInset: Double(top), outside: isOutside)
                    let rest = PickPlace.rest(
                        windowHeight: Double(height),
                        topInset: Double(top),
                        outside: isOutside,
                        typing: typing || (isUp && heights.moves)
                    )
                    sheet(model, foot: foot, heights: heights)
                        .modifier(
                            MovesPanel(
                                heights: heights,
                                standing: CGFloat(rest),
                                kept: kept,
                                holdsGrabber: true,
                                dragged: $dragged,
                                settle: { height in stand(height, in: heights) }
                            )
                        )
                        .padding(.top, (dragged ?? CGFloat(rest)) - start)
                }
            }
            .onChange(of: panel != nil, initial: true) {
                seesCountry(panel != nil)
            }
        }
    }

    /// Stands the sheet at a height: up, or as drawn, where nothing is being typed.
    private func stand(_ height: Double, in heights: PanelHeights) {
        if height > heights.highest {
            isUp = false
            typing = false
        } else if !typing {
            isUp = heights.moves
        }
    }

    /// Where the panel floats on the open Duo, in a room that starts at the window's top edge and
    /// stops at the side controls: down to the window's foot or, while a name is typed, to the
    /// keyboard; nil on the closed Duo and on every other phone.
    private func floats(in room: CGSize, top: CGFloat, foot: CGFloat) -> FloatingPlace? {
        if !hasSideControls {
            return nil
        }
        return floatingPlace(
            widthClass: sizeClass == .regular ? WidthClass.regular : WidthClass.compact,
            windowWidth: Double(room.width),
            windowHeight: Double(typing ? room.height : room.height + foot),
            top: Double(top),
            leading: 0,
            trailing: 0
        )
    }

    /// An iPhone Duo, whose controls the system stands at the side of its screens.
    private var hasSideControls: Bool {
        outsideScreen != nil
    }

    /// The closed iPhone Duo's outer screen: a phone with one, in the compact width.
    private var isOutside: Bool {
        hasSideControls && sizeClass != .regular
    }

    /// The column's margin: 20, and 16 on the closed Duo, as drawn.
    private var margin: CGFloat {
        isOutside ? 16 : 20
    }

    /// The map's plain ground, calmed at its top as drawn (`.mapfade`).
    private var ground: some View {
        ZStack(alignment: .top) {
            Color.token(.mapBg)
            LinearGradient(
                colors: [Color.token(.mapFade), Color.token(.mapFade0)],
                startPoint: UnitPoint.top,
                endPoint: UnitPoint.bottom
            )
            .frame(height: 150)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }

    /// The sheet's words, its field, the schools found and their rings, on the column's margin.
    private func column(_ model: PickModel) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            titleLine(model)
            ShownLabel(model.lede)
                .typeStyle(.text)
                .foregroundStyle(Color.token(.ink2))
                .padding(.top, 3)
            PickField(query: $query, typing: $typing, prompt: model.prompt)
                .padding(.top, 14)
            place(model)
            PickResultsList(
                results: model.results,
                isOn: { row in
                    row.school == search.state.chosen?.school
                },
                tap: PickTap.takes { row in
                    search.choose(row)
                    typing = false
                }
            )
        }
        .padding(.horizontal, margin)
        .padding(.top, 24)
    }

    /// The title, and "Not now" at its right; or over it, where the title needs the whole line.
    private func titleLine(_ model: PickModel) -> some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                title(model)
                    .fixedSize()
                Spacer(minLength: 0)
                notNowButton(model)
            }
            VStack(alignment: .trailing, spacing: 0) {
                notNowButton(model)
                    .padding(.top, -10)
                title(model)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func title(_ model: PickModel) -> some View {
        ShownLabel(model.title)
            .typeStyle(.titlePage)
            .foregroundStyle(Color.token(.ink))
            .accessibilityAddTraits(.isHeader)
    }

    /// A word and no more, with 44 points to touch, which take no room of the line: under them is the title's own
    /// ground and the sheet's.
    private func notNowButton(_ model: PickModel) -> some View {
        Button(action: notNow) {
            ShownLabel(model.notNow)
                .typeStyle(.text)
                .foregroundStyle(Color.token(.ink2))
                .lineLimit(1)
                .fixedSize()
                .padding(.vertical, 12)
                .padding(.horizontal, 8)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.vertical, -12)
        .padding(.horizontal, -8)
    }

    /// The room under the last row: it clears Continue and its fade, where Continue lies over the
    /// sheet; at the side, only the window's foot, which the sheet runs on to.
    private func under(foot: CGFloat) -> CGFloat {
        if typing {
            return 16
        }
        return hasSideControls ? 16 + foot : goOnHeight + 14
    }

    private func sheet(_ model: PickModel, foot: CGFloat, heights: PanelHeights) -> some View {
        ScrollView(.vertical) {
            column(model)
                .padding(.bottom, under(foot: foot))
                .readableColumn()
        }
        .modifier(KeepsScroll(kept))
        .scrollDismissesKeyboard(.interactively)
        .clipShape(outline)
        .background(alignment: .top) {
            sheetGround
        }
        .overlay(alignment: .top) {
            if heights.moves {
                let stands: Bool = typing || isUp
                PanelGripButton(lowers: stands, kept: kept, turn: { stand(stands ? heights.lowest : heights.highest, in: heights) }) {
                    Capsule()
                        .fill(Color.token(.grab))
                        .frame(width: 36, height: 5)
                        .padding(.top, 7)
                }
            }
        }
        .overlay(alignment: .bottom) {
            if !typing && !hasSideControls {
                goOn(model)
                    .onGeometryChange(for: CGFloat.self) { room in
                        room.size.height
                    } action: { tall in
                        goOnHeight = tall
                    }
            }
        }
        // At the side Continue leaves the sheet's foot free, so the rows run on to the window's.
        // Last, on the whole sheet: a clip set after it would cut the rows at the safe area.
        .ignoresSafeArea(.container, edges: hasSideControls ? Edge.Set.bottom : [])
    }

    /// The sheet's shape: its two top corners rounded 38, as My School's panel's.
    private var outline: UnevenRoundedRectangle {
        UnevenRoundedRectangle(
            topLeadingRadius: 38,
            bottomLeadingRadius: 0,
            bottomTrailingRadius: 0,
            topTrailingRadius: 38,
            style: RoundedCornerStyle.circular
        )
    }

    /// The sheet's ground and its shadow, My School's panel's own, down to the window's edge; and
    /// on the closed Duo with Under the controls chosen, out to it under the side controls.
    private var sheetGround: some View {
        let isUnder: Bool = isOutside && outsideScreen == OutsideScreenChoice.underTheControls
        return PanelGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light)
            .ignoresSafeArea(.all, edges: isUnder ? [Edge.Set.bottom, Edge.Set.trailing] : Edge.Set.bottom)
    }

    /// "Use my location", and that it is never sent (Pick/PlaceRow.swift). The one tap that asks for it.
    /// Where the phone cannot say where it is, the field takes the keyboard: the other way to find a school.
    /// Where the app may not have it, a line says so, with a button to the app's page in iOS Settings
    /// (Pick/PickRows.swift); the field is as it was, a tap away.
    private func place(_ model: PickModel) -> some View {
        // Between it and what is found, a line: with nothing there, none.
        PlaceRow(title: model.useMyLocation, neverSent: model.neverSent, hasLine: model.results.isDrawn) {
            typing = false
            search.askPlace {
                typing = true
            }
            query = SearchQuery()
        }
    }

    /// Continue on an iPhone Duo: the system's own round button among its side controls.
    private func goOnAtTheSide(_ model: PickModel) -> some View {
        let picked: PickRow? = search.state.chosen
        return Button {
            if let row = picked {
                choose(row)
            }
        } label: {
            Label {
                model.goOn.text
            } icon: {
                SymbolName.onward.image
            }
        }
        .accessibilityLabel(model.goOn.text)
        .disabled(picked == nil)
    }

    /// Continue, over the fade the last rows run under. It waits for a school to be picked, in grey
    /// on grey and still to be read: paled as a whole, its word had been all but lost in its capsule.
    private func goOn(_ model: PickModel) -> some View {
        let picked: PickRow? = search.state.chosen
        let word: Token = picked == nil ? .ink3 : .onSolid
        let ground: Token = picked == nil ? .fill2 : .solid
        return Button {
            if let row = picked {
                choose(row)
            }
        } label: {
            ShownLabel(model.goOn)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(word))
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 56)
                .background {
                    Capsule()
                        .fill(Color.token(ground))
                }
        }
        .buttonStyle(AsDrawnButtonStyle())
        .disabled(picked == nil)
        .padding(.horizontal, margin)
        // As wide as the column over it: on every iPhone and the closed Duo, the whole sheet.
        .readableColumn()
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 40)
        .padding(.bottom, 6)
        .background {
            LinearGradient(
                stops: [
                    Gradient.Stop(color: Color.token(.sheet).opacity(0), location: 0),
                    Gradient.Stop(color: Color.token(.sheet), location: 0.4),
                ],
                startPoint: UnitPoint.top,
                endPoint: UnitPoint.bottom
            )
            .ignoresSafeArea(.all, edges: Edge.Set.bottom)
            .allowsHitTesting(false)
        }
    }
}

/// The field: a glass, what is typed, and the button that empties it. Search has it too on an iPhone
/// Duo, open and closed (Shell/SearchTab.swift).
struct PickField: View {
    @Binding var query: SearchQuery
    var typing: FocusState<Bool>.Binding
    let prompt: ShownText

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            SymbolName.search.image
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(Color.token(.ink2))
                .accessibilityHidden(true)
            // The system's own grey for an empty field's words is nearly invisible on this ground.
            TextField(text: $query.typed, prompt: prompt.text.foregroundStyle(Color.token(.ink2))) {
                ShownLabel(prompt)
            }
            .typeStyle(.text)
            .foregroundStyle(Color.token(.ink))
            .focused(typing)
            .autocorrectionDisabled()
            .submitLabel(.search)
            if query != SearchQuery() {
                Button {
                    query = SearchQuery()
                } label: {
                    SymbolName.clear.image
                        .font(.system(size: 17, weight: .regular))
                        .foregroundStyle(Color.token(.ink4))
                        .frame(width: 30, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(PickModel.clear.text)
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .frame(minHeight: 46)
        .background {
            Capsule()
                .fill(Color.panelFill(onGlass: onGlass))
        }
    }
}

/// A label as it is drawn, a little paler only while a finger is on it: the plain style also pales
/// the whole of a button that waits, whose own colors already say so.
struct AsDrawnButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}
