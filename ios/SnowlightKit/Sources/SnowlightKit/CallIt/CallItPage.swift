// The Call it tab (R36, lane CALLIT): the owner-approved draft 3's "Call it"
// (design/app/premium/d3t/callit-light.html, "C" below) for one person: the panel over the map
// with the title, the flakes and the streak, the question with its chance and its two tiles,
// and the school's last picks where the draft has Friends. The other players on the map and
// the crest are left out. Ours are the card under the title that says how the last pick went, while it
// is news, the record, one or two grey lines between the list's title and its rows, and How it works, four
// lines in the list's place until a person's first pick has settled, and "Send to a friend" (the Friends
// pictures the owner said yes to): a row under the fine print once a pick is made, and a small button on that
// card. Both open the phone's own share sheet; the app sends nothing itself. Without them the page is as drawn. A
// tap on a tile leaves that card where it is until the tab is left (`CallItStore.open`), so the tiles stay
// under the finger.
//
// The panel, the map's window and the school's marker and callout are My School's own
// (Panel/PanelStage.swift, MySchool/MapWindow.swift), placed as under the chance (PanelPlace; the
// draft rests this panel 14 points lower), and on the open iPhone Duo floating over the map as
// My School's does. The content scrolls over the map where it is longer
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
            CallItScreen(
                model: model,
                plain: plain,
                pick: { side in game.pick(side) },
                sayClosed: { game.sayClosed() }
            )
            // Looked at again each time the tab is shown: the wait below runs only while it is,
            // so 9 PM may have struck since the game was last told anything.
            .onAppear {
                game.open()
            }
            // Shown again when the clock alone may change it: picks open at 3:30 PM and close at 9 PM.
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
    /// Called when the button under a wrong Closed was tapped.
    let sayClosed: () -> Void

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// How far the page is scrolled, kept over a fold.
    @State private var kept = KeptScroll()

    var body: some View {
        WindowRoom { size, insets in
            let shape = panelShape(outsideScreen: outsideScreen, widthClass: widthClass)
            if let place = placed(shape: shape, size: size, insets: insets) {
                PanelStage(
                    place: place,
                    shape: shape,
                    size: size,
                    insets: insets,
                    callout: model.callout,
                    marker: model.callout?.form,
                    kept: kept,
                    foot: CallItLength.foot
                ) {
                    content
                }
            } else {
                EmptyTab(model: plain)
                    .safeAreaPadding(insets)
            }
        }
    }

    /// Where the panel goes in the window, as My School's.
    private func placed(shape: PanelShape, size: CGSize, insets: EdgeInsets) -> PanelPlace? {
        if let floating = floatingPanel(sizeClass: sizeClass, window: size, insets: insets) {
            return floating
        }
        return panelPlace(
            shape: shape,
            rest: MySchoolModel.PanelRest.chance,
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom),
            safeWidth: Double(size.width - insets.leading - insets.trailing)
        )?.clear(ofTop: Double(insets.top))
    }

    private var widthClass: WidthClass {
        sizeClass == .regular ? WidthClass.regular : WidthClass.compact
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            CallItHead(model: model)
            if let result = model.result {
                CallItResult(result: result, sayClosed: sayClosed)
                    .padding(.top, CallItLength.schoolGap)
            }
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
                heading(title)
                ForEach(model.record.indices, id: \.self) { index in
                    under(model.record[index])
                }
                ForEach(model.rows.indices, id: \.self) { index in
                    CallItRow(row: model.rows[index], ruled: index > 0)
                }
            }
            if let works = model.howItWorks {
                heading(works.title)
                ForEach(works.lines.indices, id: \.self) { index in
                    under(works.lines[index])
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    /// The title over the picks, and over How it works.
    private func heading(_ title: ShownText) -> some View {
        ShownLabel(title)
            .typeStyle(.titleSection)
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
            .padding(.top, CallItLength.listGap)
    }

    /// A line under a title: the record's, and How it works' four.
    private func under(_ line: ShownText) -> some View {
        ShownLabel(line)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, CallItLength.lineGap)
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
    /// The result's card (ours): between its words and its buttons, and under the buttons, whose finger's
    /// reach goes 5 past their drawing above and below; the card's other edges are a tile's side.
    static let resultCut: CGFloat = 3
    static let resultFoot: CGFloat = 9
    static let reach: CGFloat = 44
    /// The share mark's type size, on the card's button and in the row's disc, as on My School's share button.
    static let pillMark: CGFloat = 13
    static let sendMark: CGFloat = 16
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
    /// Over each line under a title: the record's, and How it works' (ours).
    static let lineGap: CGFloat = 8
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
