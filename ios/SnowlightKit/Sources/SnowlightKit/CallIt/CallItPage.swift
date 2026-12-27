// The Call it tab (R36, lane CALLIT) with almost no words, as drawn on December 26, 2026: a state shows one question or one
// result, the numbers, and at most one short line. The panel over the map has the title with a small "?", the flakes
// and the streak; under them the card that says how the last pick went, while it is news, or asks the person about a day
// nothing was found for; the question with its two tiles and the line under them; the friends (Friends/FriendsPart.swift),
// who stand round the school on the map too; and, where no pick can be made, the school's last picks. All else is behind the "?" (CallIt/CallItHelp.swift), which never opens by itself.
//
// The school is named by the callout on the map. Where that cannot be seen, its name stands as one small line under the
// title: always at the largest text sizes and on the closed iPhone Duo, and elsewhere for as long as the page is
// scrolled over the callout, in the gap that is there, so that nothing moves for it.
//
// A tap on the page leaves the card of the last pick where it is until the tab is left (`CallItStore.open`), so the tiles
// stay under the finger. What a tap brings under the tiles may end under the tab bar: the page then goes up until all of
// it is seen (`pageShows`), the line that says what a wrong pick loses too.
//
// The panel, the map's window and the school's marker and callout are My School's own (Panel/PanelStage.swift,
// MySchool/MapWindow.swift), and on the open iPhone Duo the panel floats over the map as My School's does. Every word is
// the model's (SnowlightCore's CallItModel); the lengths are the drawing's, each in `CallItLength`.
//
// With no school the game has no model, and the root view shows the page that says so (Shell/NoSchoolTab.swift) in this
// one's place.

import SnowlightCore
import SwiftUI

/// What is open or chosen on the page as it opens: nothing, but on a picture of the tour's.
struct CallItStart {
    var chosen: Int?
    /// What the "?" has opened; nil for the page alone.
    var help: CallItHelpPage?
    var showsDetail = false
}

struct CallItPage: View {
    @ObservedObject var game: CallItStore
    /// The plain tab, for the moment before the game has its model, and where its panel has no room.
    let plain: PlainScreenModel
    let start: CallItStart

    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.appDesk) private var desk
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        if let model = game.model {
            CallItScreen(
                model: model,
                friends: desk.flatMap { desk in friends.model(game.friendsGame, desk.schools.chosen) },
                plain: plain,
                start: start,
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
    /// Counts the taps that put flakes on, and whether the last one was less than a second ago: a second tap in the same
    /// place finds the button that sells them, and is no wish to sell.
    @State private var puts = 0
    @State private var hasJustPut = false
    /// What the "?" has opened; nil for nothing.
    @State private var help: CallItHelpPage?
    /// Whether the page is scrolled over the map's callout.
    @State private var hidesCallout = false
    private let showsDetail: Bool

    /// How long after flakes went on a tap on the button that sells them does nothing.
    private static let sellsAfter = Duration.seconds(1)

    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        model: CallItModel,
        friends: FriendsModel?,
        plain: PlainScreenModel,
        start: CallItStart,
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
        showsDetail = start.showsDetail
        _chosen = State(initialValue: start.chosen)
        _help = State(initialValue: start.help)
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
                    content(model.choosing(chosen), shape: shape, place: place)
                }
            } else {
                EmptyTab(model: plain)
                    .safeAreaPadding(insets)
            }
        }
        .environment(\.pageShows, shows)
        .modifier(CallItHelpSheet(works: model.howItWorks, page: $help))
        .environment(\.friendsRing, friends?.ring ?? [])
        .task(id: puts) {
            guard hasJustPut, (try? await Task.sleep(for: CallItScreen.sellsAfter)) != nil else {
                return
            }
            hasJustPut = false
        }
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
    private func content(_ model: CallItModel, shape: PanelShape, place: PanelPlace) -> some View {
        // Where no callout is to be read, whatever the page is scrolled to.
        let isApart: Bool = typeSize.isAccessibilitySize || (shape != PanelShape.bottomBar && place.floating == nil)
        return VStack(alignment: .leading, spacing: 0) {
            CallItHead(model: model) {
                help = CallItHelpPage.steps
            }
            .onGeometryChange(for: Bool.self) { head in
                let panel = head.frame(in: .global).minY - CGFloat(Bands.length(Band.contentTop))
                return place.floating == nil && panel < CallItLength.calloutFoot(place)
            } action: { isOver in
                hidesCallout = isOver
            }
            .overlay(alignment: .bottomLeading) {
                if !isApart && hidesCallout, let school = model.school {
                    name(school)
                        .lineLimit(1)
                        .frame(height: 0, alignment: .top)
                        .offset(y: CallItLength.nameCut)
                        .transition(.opacity)
                }
            }
            .animation(reduceMotion ? nil : Animation.easeOut(duration: 0.15), value: hidesCallout)
            if isApart, let school = model.school {
                name(school)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CallItLength.headGap)
            }
            if let asks = model.asks {
                CallItAsks(asks: asks, answer: answer)
                    .padding(.top, CallItLength.cardGap)
            } else if let result = model.result {
                CallItResult(result: result, isOpen: showsDetail, sayClosed: sayClosed)
                    .padding(.top, CallItLength.cardGap)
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
                    put: { amount in
                        hasJustPut = true
                        puts += 1
                        put(amount)
                    },
                    sell: { sale in
                        if !hasJustPut {
                            sell(sale)
                        }
                    }
                )
                .padding(.top, CallItLength.askGap)
            }
            if model.noPick != nil || model.line != nil {
                CallItRest(title: model.noPick, line: model.line)
                    .padding(.top, model.asks == nil && model.result == nil ? CallItLength.restGap : CallItLength.cardGap)
            }
            // Under the tiles, and over the person's own picks.
            FriendsPart(model: friends)
            if let title = model.listTitle {
                CallItListHead(title: title, record: model.record)
                    .padding(.top, model.noPick == nil || friends != nil ? CallItLength.listGap : CallItLength.restFoot)
                ForEach(model.rows.indices, id: \.self) { index in
                    CallItRow(row: model.rows[index])
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    /// The school's name, small.
    private func name(_ school: ShownText) -> some View {
        ShownLabel(school)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
    }
}

/// The lengths of the drawing (December 26, 2026; its tiles as drawn again a day later, less tall and with a smaller percent),
/// in points.
enum CallItLength {
    /// Under the last row, above the tab bar.
    static let foot: CGFloat = 20
    /// The title, 8 from the "?", a circle 24 wide; 8 between the chips, each 34 high with its mark 18.
    static let headGap: CGFloat = 8
    static let help: CGFloat = 24
    static let helpMark: CGFloat = 12
    static let chip: CGFloat = 34
    static let chipGap: CGFloat = 6
    static let chipLeading: CGFloat = 9
    static let chipTrailing: CGFloat = 12
    static let chipMark: CGFloat = 18
    /// A finger's reach, past what is drawn.
    static let reach: CGFloat = 44
    /// The school's name in the gap under the title, while the map's callout is covered.
    static let nameCut: CGFloat = 2
    /// The question 26 under the title and its tiles 16 under it; a card 22 under the title.
    static let askGap: CGFloat = 26
    static let cardGap: CGFloat = 22
    static let tilesGap: CGFloat = 16
    static let tileCut: CGFloat = 10
    /// The corners of a card.
    static let radius: CGFloat = 24
    /// A tile: 92 high with a percent and 60 without, its corners 22, 16 inside at its sides and 14 over its word and under its
    /// percent.
    static let tile: CGFloat = 92
    static let bareTile: CGFloat = 60
    static let tileRadius: CGFloat = 22
    static let tileSide: CGFloat = 16
    static let tileTop: CGFloat = 14
    static let mark: CGFloat = 12
    static let markGap: CGFloat = 8
    /// The percent 6 under the word, and its sign 1 after the number.
    static let percentGap: CGFloat = 6
    static let signGap: CGFloat = 1
    /// The tick, 14 from the tile's corner.
    static let tick: CGFloat = 24
    static let tickMark: CGFloat = 11
    static let tickSide: CGFloat = 14
    /// The side that cannot be picked.
    static let outOpacity: Double = 0.4
    /// The line under them all.
    static let fineGap: CGFloat = 14
    static let lockMark: CGFloat = 12
    /// The amounts: 46 high, 8 apart, the chosen one's ring 2.5; what the flakes on it are, 22 under the tiles; the button, 54
    /// high and 12 under what is over it.
    static let amountsGap: CGFloat = 16
    static let amount: CGFloat = 46
    static let amountCut: CGFloat = 8
    static let ring: CGFloat = 2.5
    static let stakeGap: CGFloat = 22
    static let button: CGFloat = 54
    static let buttonGap: CGFloat = 12
    /// How far under their place the amounts begin as they slide in.
    static let slide: CGFloat = 14
    /// The card of a result: 18 inside, its share button 46.
    static let cardSide: CGFloat = 18
    static let cardCut: CGFloat = 4
    static let share: CGFloat = 46
    static let shareMark: CGFloat = 18
    static let detailGap: CGFloat = 14
    /// The share mark beside the question.
    static let send: CGFloat = 24
    static let sendMark: CGFloat = 17
    /// "No pick tonight", 64 under the title, and the picks after it.
    static let restGap: CGFloat = 64
    static let restCut: CGFloat = 6
    static let restFoot: CGFloat = 56
    /// The picks: their title 26 under what is over it, rows 52 high, 12 between the mark and the day.
    static let listGap: CGFloat = 26
    static let listCut: CGFloat = 4
    static let row: CGFloat = 52
    static let rowGap: CGFloat = 12
    static let rule: CGFloat = 0.5

    /// How far down the window the callout over the school's marker ends, less a sliver that still names it.
    static func calloutFoot(_ place: PanelPlace) -> CGFloat {
        CGFloat(place.markerY - Bands.length(Band.calloutLift) - Bands.length(Band.calloutHeight) / 2)
    }
}

/// A type style of the drawing that My School's table does not hold: a size and a weight that grow with one of the
/// system's text styles.
struct CallItType: ViewModifier {
    private let weight: Font.Weight
    private let tracking: CGFloat
    @ScaledMetric private var size: CGFloat

    init(_ size: CGFloat, _ weight: Font.Weight, tracking: CGFloat = 0, growsWith style: Font.TextStyle) {
        self.weight = weight
        self.tracking = tracking
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
    }

    func body(content: Content) -> some View {
        content
            .font(.system(size: size, weight: weight))
            .tracking(tracking)
    }
}
