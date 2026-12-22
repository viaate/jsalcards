// "Pick your school": what the app opens to until a school is picked, as approved draft 3 draws
// it (onboarding-pick-light.html; on the closed iPhone Duo, duo/html/closed-pick-light.html):
// the wordmark over the map's ground, and over it a sheet with the title, the search field, "Use
// my location", the schools found and Continue, which makes the picked one the home school.
//
// Left out of the drawing, each as the lead ruled it (R36): the map picture and its pins (the
// ground is M1's plain one; the map engine is the Map tab's), the school logos and the grades; and
// the app's icon beside the wordmark, which no asset of the kit holds. On
// the closed Duo, Continue stays at the sheet's foot: the drawing puts it among the system's own
// side controls, which the app does not draw.
//
// The drawing shows no keyboard. While one is up, the sheet rises to the top of the screen and
// Continue steps out of its way, so the results have the room between the field and the keys; a
// tap on a school puts the keyboard away and brings both back (SnowlightCore's PickPlace).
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
    /// Called with the picked school when Continue is tapped.
    let choose: (PickRow) -> Void

    @State private var query: SearchQuery
    @FocusState private var typing: Bool
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass

    /// `query` is what the field holds at first: nothing, but for a picture of the tour.
    init(search: SchoolSearch, query: SearchQuery = SearchQuery(), isBack: Bool = false, choose: @escaping (PickRow) -> Void) {
        self.search = search
        self.isBack = isBack
        self.choose = choose
        _query = State(initialValue: query)
    }

    var body: some View {
        let model = PickModel(search.state, gone: isBack)
        GeometryReader { room in
            let top = room.safeAreaInsets.top
            let height = room.size.height + top + room.safeAreaInsets.bottom
            let rest = PickPlace.rest(windowHeight: Double(height), topInset: Double(top), outside: isOutside, typing: typing)
            ZStack(alignment: .topLeading) {
                ground
                if !typing {
                    ShownLabel(model.brand)
                        .typeStyle(.wordmark)
                        .foregroundStyle(Color.token(.mapInk))
                        .padding(.leading, margin)
                        // The draft's wordmark is centred 75 down the window, and on the closed
                        // Duo 21 below the top inset.
                        .padding(.top, isOutside ? 10 : 2)
                }
                sheet(model)
                    .padding(.top, CGFloat(rest) - top)
            }
        }
        .animation(.easeOut(duration: 0.25), value: typing)
        .onChange(of: query) {
            search.ask(query)
        }
        .onAppear {
            search.open()
        }
        .onDisappear {
            search.close()
        }
    }

    /// The closed iPhone Duo's outer screen: a phone with one, in the compact width.
    private var isOutside: Bool {
        outsideScreen != nil && sizeClass != .regular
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

    private func sheet(_ model: PickModel) -> some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                ShownLabel(model.title)
                    .typeStyle(.titlePage)
                    .foregroundStyle(Color.token(.ink))
                    .accessibilityAddTraits(.isHeader)
                ShownLabel(model.lede)
                    .typeStyle(.text)
                    .foregroundStyle(Color.token(.ink2))
                    .padding(.top, 3)
                field(model)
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
            // The last row clears Continue and its fade.
            .padding(.bottom, typing ? 16 : 116)
            .readableColumn()
        }
        .scrollDismissesKeyboard(.interactively)
        .clipShape(outline)
        .background(alignment: .top) {
            sheetGround
        }
        .overlay(alignment: .top) {
            Capsule()
                .fill(Color.token(.grab))
                .frame(width: 36, height: 5)
                .padding(.top, 7)
                .accessibilityHidden(true)
        }
        .overlay(alignment: .bottom) {
            if !typing {
                goOn(model)
            }
        }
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

    /// The sheet's ground and its shadow, My School's panel's own, down to the window's edge.
    private var sheetGround: some View {
        PanelGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light)
            .ignoresSafeArea(.all, edges: Edge.Set.bottom)
    }

    /// The field: a glass, what is typed, and the button that empties it.
    private func field(_ model: PickModel) -> some View {
        HStack(alignment: .center, spacing: 8) {
            SymbolName.search.image
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(Color.token(.ink2))
                .accessibilityHidden(true)
            TextField(text: $query.typed, prompt: model.prompt.text) {
                ShownLabel(model.prompt)
            }
            .typeStyle(.text)
            .foregroundStyle(Color.token(.ink))
            .focused($typing)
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
                .fill(Color.token(.fill))
        }
    }

    /// "Use my location", and that it is never sent. The one tap that asks for it. Where the
    /// phone gives no place (the person said no, once or before), the field takes the keyboard:
    /// the other way to find a school, with no line about it, since none is approved.
    private func place(_ model: PickModel) -> some View {
        Button {
            typing = false
            search.askPlace {
                typing = true
            }
            query = SearchQuery()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                SymbolName.location.image
                    .font(.system(size: 17, weight: .medium))
                    .frame(width: 22)
                    .accessibilityHidden(true)
                // On one line, as drawn; one under the other where the text is too large for it.
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .center, spacing: 0) {
                        ShownLabel(model.useMyLocation)
                            .typeStyle(.textStrong)
                        Spacer(minLength: 20)
                        neverSent(model)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        ShownLabel(model.useMyLocation)
                            .typeStyle(.textStrong)
                        neverSent(model)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 8)
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .bottom) {
            Hairline()
        }
    }

    private func neverSent(_ model: PickModel) -> some View {
        HStack(alignment: .center, spacing: 5) {
            SymbolName.lock.image
                .font(.system(size: 11, weight: .semibold))
                .accessibilityHidden(true)
            ShownLabel(model.neverSent)
                .typeStyle(.sub)
        }
        .foregroundStyle(Color.token(.ink2))
    }

    /// Continue, over the fade the last rows run under. It waits for a school to be picked.
    private func goOn(_ model: PickModel) -> some View {
        let picked: PickRow? = search.state.chosen
        return Button {
            if let row = picked {
                choose(row)
            }
        } label: {
            ShownLabel(model.goOn)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(.onSolid))
                .frame(maxWidth: .infinity)
                .frame(minHeight: 56)
                .background {
                    Capsule()
                        .fill(Color.token(.solid))
                }
        }
        .buttonStyle(.plain)
        .disabled(picked == nil)
        .opacity(picked == nil ? 0.35 : 1)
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
