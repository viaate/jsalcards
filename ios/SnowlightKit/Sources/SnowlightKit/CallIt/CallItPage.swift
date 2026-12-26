// The Call it tab (R36, lane CALLIT): the owner-approved draft 3's "Call it"
// (design/app/premium/d3t/callit-light.html, "C" below): the panel over the map
// with the title, the flakes and the streak, the question with its chance and its two tiles,
// the friends (Friends/FriendsPart.swift), and under them the school's last picks. The other players on the map stand
// round the school, and only a group's own; the crest is left out. Ours are the card under the title that says how the last pick went, while it
// is news, or asks the person about a day nothing was found for, the record, one or two grey lines between
// the list's title and its rows, and How it works, six lines in the list's place until a person's first pick
// has settled, and "Send to a friend" (the Friends
// pictures the owner said yes to): a row under the fine print once a pick is made, and a small button on that
// card. Both open the phone's own share sheet; the app sends nothing itself. Without them the page is as drawn. A
// tap on the page leaves that card where it is until the tab is left (`CallItStore.open`), so the tiles stay
// under the finger.
//
// On an evening when flakes can go on a pick a second card stands under the tiles once a side is picked (`CallItFlakes`,
// the pictures with flakes of December 25, 2026). It comes and grows with a tap, so where it would then end under the tab
// bar the page goes up until all of it is seen (`pageShows`), and the page as a whole ends at the bar's top edge.
//
// The panel, the map's window and the school's marker and callout are My School's own
// (Panel/PanelStage.swift, MySchool/MapWindow.swift), placed as under the chance (PanelPlace; the
// draft rests this panel 14 points lower), and on the open iPhone Duo floating over the map as
// My School's does. The content scrolls over the map where it is longer
// than the room. Every word is the model's (SnowlightCore's CallItModel); the lengths are the
// draft's, each beside its line.
//
// With no school the game has no model, and the root view shows the page that says so
// (Shell/NoSchoolTab.swift) in this one's place.

import SnowlightCore
import SwiftUI

struct CallItPage: View {
    @ObservedObject var game: CallItStore
    /// The plain tab, for the moment before the game has its model, and where its panel has no room.
    let plain: PlainScreenModel
    /// The amount of flakes chosen as the page opens: a picture of the tour's alone has one.
    let chosen: Int?

    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.appDesk) private var desk
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        if let model = game.model {
            CallItScreen(
                model: model,
                friends: desk.flatMap { desk in friends.model(game.friendsGame, desk.schools.chosen) },
                plain: plain,
                chosen: chosen,
                pick: { side in game.pick(side) },
                put: { amount in game.put(amount.flakes, for: amount.wins) },
                sell: { sale in game.sell(for: sale.price) },
                answer: { asks, noSchool in game.answer(noSchool: noSchool, for: asks) },
                sayClosed: { game.sayClosed() }
            )
            // Looked at again each time the tab is shown: the wait below runs only while it is,
            // so 9 PM may have struck since the game was last told anything.
            .onAppear {
                game.open()
            }
            // Put away with the tab on the screen, the app comes back to it as to one shown anew: a day still to be asked
            // about is asked then.
            .onChange(of: scenePhase) {
                if scenePhase == ScenePhase.background {
                    game.open()
                }
            }
            // Shown again when the clock alone may change it: picks open at 3:30 PM and close at 9 PM, and a price
            // stands for no longer than its file is live.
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
    private let model: CallItModel
    /// The person's friends, or the row that starts a group; nil where there is neither.
    private let friends: FriendsModel?
    private let plain: PlainScreenModel
    /// Called with the tile that was tapped.
    private let pick: (CallSide) -> Void
    /// Called with the amount on the card's button, and with the price on the one that sells.
    private let put: (CallItModel.Put) -> Void
    private let sell: (CallItModel.Sale) -> Void
    /// Called with what the person said of the day they were asked about: closed or remote, or not.
    private let answer: (CallItModel.Ask, Bool) -> Void
    /// Called when the button under a wrong Closed was tapped.
    private let sayClosed: () -> Void

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// How far the page is scrolled, kept over a fold.
    @State private var kept = KeptScroll()
    /// The amount of flakes chosen and not put on: the page's own, which the game never hears of. What it changes on the
    /// page is SnowlightCore's (`CallItModel.choosing`).
    @State private var chosen: Int?
    /// Counts the taps that bring the card with the flakes, or make it longer: it is to be seen whole over the tab bar.
    @State private var shows = 0

    init(
        model: CallItModel,
        friends: FriendsModel?,
        plain: PlainScreenModel,
        chosen: Int?,
        pick: @escaping (CallSide) -> Void,
        put: @escaping (CallItModel.Put) -> Void,
        sell: @escaping (CallItModel.Sale) -> Void,
        answer: @escaping (CallItModel.Ask, Bool) -> Void,
        sayClosed: @escaping () -> Void
    ) {
        // Once two friends' sides are seen, the words over the school say how many picked one.
        self.model = model.over(friends?.count)
        self.friends = friends
        self.plain = plain
        self.pick = pick
        self.put = put
        self.sell = sell
        self.answer = answer
        self.sayClosed = sayClosed
        _chosen = State(initialValue: chosen)
    }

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
                    foot: CallItLength.foot,
                    endsAtBar: true
                ) {
                    content(model.choosing(chosen))
                }
            } else {
                EmptyTab(model: plain)
                    .safeAreaPadding(insets)
            }
        }
        .environment(\.pageShows, shows)
        .environment(\.friendsRing, friends?.ring ?? [])
        // An amount is chosen for one side, at one chance and with so many flakes: with another it is chosen no more.
        .onChange(of: model.question?.card?.amounts) {
            chosen = nil
        }
        .onChange(of: model.flakes) {
            chosen = nil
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

    /// The page, with the amount chosen on it.
    private func content(_ model: CallItModel) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CallItHead(model: model)
            if let asks = model.asks {
                CallItAsks(asks: asks, answer: answer)
                    .padding(.top, CallItLength.schoolGap)
            } else if let result = model.result {
                CallItResult(result: result, sayClosed: sayClosed)
                    .padding(.top, CallItLength.schoolGap)
            }
            if let line = model.elsewhere {
                under(line)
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
                CallItQuestion(
                    question: question,
                    kept: kept,
                    pick: { side in
                        pick(side)
                        shows += 1
                    },
                    choose: { amount in
                        chosen = amount.flakes
                        shows += 1
                    },
                    put: put,
                    sell: sell
                )
            } else if let line = model.line {
                ShownLabel(line)
                    .typeStyle(.day)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CallItLength.askGap)
                if let next = model.next {
                    under(next)
                }
            }
            FriendsPart(model: friends)
            if let send = model.question?.send {
                SendRow(send: send)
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

    /// A line under a title, the record's and How it works' six, and under the one that says the data cannot be
    /// reached.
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
    /// The next are the pictures' with flakes (December 25, 2026). A tile that can't be picked now but says how it can.
    static let outOpacity: Double = 0.45
    /// The card with the flakes: 13 over and under what is in it; its amounts 40 high, 8 apart and 9 under its title, the
    /// chosen one's ring 2; its button 46 high, 10 under what is over it, and the line under that 8 down.
    static let cardSide: CGFloat = 13
    static let amount: CGFloat = 40
    static let amountCut: CGFloat = 8
    static let amountsGap: CGFloat = 9
    static let ring: CGFloat = 2
    static let go: CGFloat = 46
    static let goGap: CGFloat = 10
    static let losesGap: CGFloat = 8
    /// The least "Yes" and "No" are wide (ours, no picture has them).
    static let answer: CGFloat = 64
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
