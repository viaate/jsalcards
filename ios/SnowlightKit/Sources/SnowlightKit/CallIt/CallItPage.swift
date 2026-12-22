// The Call it tab (R36, lane CALLIT): the owner-approved draft 3's "Call it"
// (design/app/premium/d3t/callit-light.html, "C" below) for one person: the panel over the map
// with the title, the flakes and the streak, the question with its chance and its two tiles,
// and the school's last picks where the draft has Friends. The other players on the map and
// the crest are left out.
//
// The panel, the map's window and the school's marker and callout are My School's own
// (Panel/Panel.swift, MySchool/MapWindow.swift), placed as under the chance (PanelPlace; the
// draft rests this panel 14 points lower). The content scrolls over the map where it is longer
// than the room. Every word is the model's (SnowlightCore's CallItModel); the lengths are the
// draft's, each beside its line.
//
// With no school the game has no model, and the tab is the plain one.

import SnowlightCore
import SwiftUI

struct CallItPage: View {
    @ObservedObject var game: CallItStore
    /// The plain tab, shown with no school.
    let plain: PlainScreenModel

    var body: some View {
        if let model = game.model {
            CallItScreen(model: model, plain: plain) { side in
                game.pick(side)
            }
            // Looked at again each time the tab is shown: the wait below runs only while it is,
            // so 9 PM may have struck since the game was last told anything.
            .onAppear {
                game.look()
            }
            // Shown again when the clock alone may change it: picks close at 9 PM.
            .task(id: model.nextLook) {
                while let wait = game.model?.nextLook {
                    do {
                        try await Task.sleep(for: Duration.milliseconds(wait))
                    } catch {
                        return
                    }
                    game.look()
                }
            }
        } else {
            EmptyTab(model: plain)
        }
    }
}

struct CallItScreen: View {
    let model: CallItModel
    let plain: PlainScreenModel
    /// Called with the tile that was tapped.
    let pick: (CallSide) -> Void

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// The safe area, in the window's points, measured by a view that keeps to it (as
    /// MySchoolScreen does: the screen lays itself out over the whole window).
    @State private var safe = CGRect.zero

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
                .accessibilityHidden(true)
                .onGeometryChange(for: CGRect.self) { room in
                    room.frame(in: .global)
                } action: { rect in
                    safe = rect
                }
            GeometryReader { window in
                let insets = CallItScreen.insets(of: safe, in: window.size)
                let shape = panelShape(outsideScreen: outsideScreen, widthClass: widthClass)
                if let place = panelPlace(
                    shape: shape,
                    rest: MySchoolModel.PanelRest.chance,
                    windowHeight: Double(window.size.height),
                    bottomInset: Double(insets.bottom),
                    safeWidth: Double(window.size.width - insets.leading - insets.trailing)
                )?.clear(ofTop: Double(insets.top)) {
                    drawn(place: place, shape: shape, size: window.size, insets: insets)
                } else {
                    EmptyTab(model: plain)
                        .safeAreaPadding(insets)
                }
            }
            .ignoresSafeArea()
        }
    }

    private static func insets(of safe: CGRect, in window: CGSize) -> EdgeInsets {
        if safe.width <= 0 || safe.height <= 0 {
            return EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0)
        }
        return EdgeInsets(
            top: safe.minY,
            leading: safe.minX,
            bottom: max(0, window.height - safe.maxY),
            trailing: max(0, window.width - safe.maxX)
        )
    }

    private var widthClass: WidthClass {
        sizeClass == .regular ? WidthClass.regular : WidthClass.compact
    }

    private func drawn(place: PanelPlace, shape: PanelShape, size: CGSize, insets: EdgeInsets) -> some View {
        let rest = CGFloat(place.rest)
        // As on My School: the ground stops at the closed Duo's side column Beside the map.
        let width = shape == PanelShape.outsideBeside ? size.width - insets.trailing : size.width
        let trailing = width - (size.width - insets.trailing) + CGFloat(place.trailing)
        return ZStack(alignment: .topLeading) {
            MapWindow(place: place, callout: model.callout, marker: model.callout?.form)
            CallItScreen.panelBacking()
                .frame(width: width, height: max(0, size.height - rest))
                .padding(.top, rest)
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 0) {
                    Color.clear
                        .frame(height: rest)
                        .accessibilityHidden(true)
                    Panel(width: width, minHeight: size.height - rest, grabberCentre: CGFloat(place.grabberCentre)) {
                        content
                            .readableColumn()
                            .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                            .padding(.leading, insets.leading + CGFloat(place.margin))
                            .padding(.trailing, trailing)
                            .padding(.bottom, insets.bottom + CallItLength.foot)
                    }
                }
                .frame(width: size.width, alignment: .topLeading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .ignoresSafeArea()
        }
    }

    /// The panel's ground behind the scroll view, under the tab bar's edge, as My School's.
    private static func panelBacking() -> some View {
        let corner = CGFloat(Bands.length(Band.panelCorner))
        return UnevenRoundedRectangle(
            topLeadingRadius: corner,
            bottomLeadingRadius: 0,
            bottomTrailingRadius: 0,
            topTrailingRadius: corner,
            style: RoundedCornerStyle.circular
        )
        .fill(Color.token(.sheet))
        .accessibilityHidden(true)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            CallItHead(model: model)
            if let school = model.school {
                ShownLabel(school)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(minHeight: CallItLength.schoolLine)
                    .padding(.top, CallItLength.schoolGap)
            }
            if let question = model.question {
                CallItQuestion(question: question, pick: pick)
            } else if let line = model.line {
                ShownLabel(line)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CallItLength.askGap)
            }
            if let title = model.listTitle {
                ShownLabel(title)
                    .typeStyle(.titleSection)
                    .foregroundStyle(Color.token(.ink))
                    .accessibilityAddTraits(.isHeader)
                    .padding(.top, CallItLength.listGap)
                ForEach(model.rows.indices, id: \.self) { index in
                    CallItRow(row: model.rows[index], ruled: index > 0)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

/// The lengths of the draft's page, in points, each with its line.
enum CallItLength {
    /// Under the last row, above the tab bar: ours (the draft's rows run on under the bar).
    static let foot: CGFloat = 20
    /// C:24 .hd { gap: 8px }
    static let headGap: CGFloat = 8
    /// C:26 .hchip { height: 34px; gap: 6px; padding: 0 12px 0 9px }, its glyph 18 (C:27).
    static let chip: CGFloat = 34
    static let chipGap: CGFloat = 6
    static let chipLeading: CGFloat = 9
    static let chipTrailing: CGFloat = 12
    static let chipMark: CGFloat = 18
    /// C:29 .mkt { margin-top: 12px }; C:31 its line is the crest's 26 high.
    static let schoolGap: CGFloat = 12
    static let schoolLine: CGFloat = 26
    /// C:32 .mkt .q { margin-top: 6px }
    static let askGap: CGFloat = 6
    /// C:33-35 .split { margin-top: 12px; height: 8px; gap: 3px }, its ends rounded 4.
    static let barGap: CGFloat = 12
    static let bar: CGFloat = 8
    static let barCut: CGFloat = 3
    static let barRadius: CGFloat = 4
    /// C:36 .splitl { margin-top: 7px }
    static let shareGap: CGFloat = 7
    /// C:37 .picks { gap: 10px; margin-top: 12px }
    static let tilesGap: CGFloat = 12
    static let tileCut: CGFloat = 10
    /// C:38 .pick { height: 64px; border-radius: 18px; padding: 0 14px; gap: 10px }
    static let tile: CGFloat = 64
    static let tileRadius: CGFloat = 18
    static let tileSide: CGFloat = 14
    static let tileInside: CGFloat = 10
    /// C:40-42 the mark 12, 7 from its word; the payout 1 under it.
    static let mark: CGFloat = 12
    static let markGap: CGFloat = 7
    static let payGap: CGFloat = 1
    /// C:46 .pick.on .ck { width: 24px }, its tick 15 (C:49).
    static let tick: CGFloat = 24
    static let tickMark: CGFloat = 11
    /// C:50 .fine { margin-top: 9px }
    static let fineGap: CGFloat = 9
    /// C:52 .fh { margin-top: 18px }
    static let listGap: CGFloat = 18
    /// C:53-54 .fr { height: 58px; gap: 12px }, its avatar 36, the rule from the words' edge.
    static let row: CGFloat = 58
    static let rowGap: CGFloat = 12
    static let rowMark: CGFloat = 36
    static let rule: CGFloat = 0.5
}

/// A type style of the draft's page that My School's table does not hold: a size and a weight
/// that grow with one of the system's text styles.
struct CallItType: ViewModifier {
    private let weight: Font.Weight
    @ScaledMetric private var size: CGFloat

    init(_ size: CGFloat, _ weight: Font.Weight, growsWith style: Font.TextStyle) {
        self.weight = weight
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
    }

    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight))
    }
}
