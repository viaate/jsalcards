// Friends on the Call it page, under the question (the owner-approved draft 3's "Friends", design/app/premium/d3t/
// callit-light.html): without a group one row that starts one, "Play with friends"; in one the friends by their streaks, with
// what each picked once that can be seen, the button that shows it, and at the foot "Invite a friend" and "Leave the group".
// A held row has a name of one's own, the report, and for whom made the group the way to take somebody out.
//
// Every word is the model's (SnowlightCore's FriendsModel); what is sent is Friends/FriendsStore.swift's.

import SnowlightCore
import SwiftUI

struct FriendsPart: View {
    /// Nil where there is nothing to show: no group, and no game to start one for.
    let model: FriendsModel?

    @Environment(\.appDesk) private var desk

    var body: some View {
        if let desk = desk, let shown = model {
            FriendsList(model: shown, desk: desk, game: desk.callIt)
        }
    }
}

private struct FriendsList: View {
    let model: FriendsModel
    let desk: AppDesk
    @ObservedObject var game: CallItStore

    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.onGlass) private var onGlass
    @Environment(\.openURL) private var openURL

    /// Since when the page is shown, on the clock the group is asked by.
    @State private var openedAt: Int64 = 0
    @State private var isBusy = false
    @State private var asksAge = false
    @State private var sheet: FriendsMake?
    @State private var asksLeave = false
    /// The friend a small window is about: a name of one's own, taking them out, and a report where no app writes a mail.
    @State private var renamed: FriendRef?
    @State private var removed: FriendRef?
    @State private var reported: FriendRef?
    @State private var typed = SearchQuery()
    @State private var problem: FriendsProblem?

    private let asks = FriendsAsks()

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let play = model.play {
                start(play)
            } else {
                group
            }
        }
        // From the start with a group, and again once there is one.
        .task(id: scenePhase == ScenePhase.active && friends.book.isIn) {
            await keepAsking()
        }
        // A pick, a changed side, a day that was told: the friends' server hears of it at once.
        .onChange(of: game.model) {
            Task {
                await friends.refresh(game, openedAt: openedAt)
            }
        }
        .asksAge(isAsking: $asksAge) { answer in
            friends.isTooYoung = answer == AgeAnswer.young
            if answer == AgeAnswer.old, let own = game.friendsGame, let face = FriendFace.byChance() {
                sheet = FriendsMake(game: own, face: face)
            }
        }
        #if DEBUG
        .onAppear {
            sheet = TourFriends.sheet(for: game.friendsGame)
        }
        #endif
        .sheet(item: $sheet) { make in
            FriendsMakeSheet(make: make)
        }
        .alert(asks.rename.text, isPresented: $renamed.isThere, presenting: renamed) { friend in
            TextField(text: $typed.typed) {
                ShownLabel(asks.rename)
            }
            Button {
                friends.name(friend, typed)
            } label: {
                ShownLabel(asks.save)
            }
            Button(role: .cancel) {
            } label: {
                ShownLabel(asks.notNow)
            }
        }
        .alert(asks.remove.text, isPresented: $removed.isThere, presenting: removed) { friend in
            Button(role: .destructive) {
                act {
                    await friends.remove(friend, at: DeviceClock.wall())
                }
            } label: {
                ShownLabel(asks.remove)
            }
            Button(role: .cancel) {
            } label: {
                ShownLabel(asks.notNow)
            }
        } message: { _ in
            ShownLabel(asks.removes)
        }
        .alert(asks.report.text, isPresented: $reported.isThere, presenting: reported) { _ in
            Button {
            } label: {
                ShownLabel(asks.done)
            }
        } message: { friend in
            ShownLabel(asks.write(about: friend))
        }
        .modifier(SaysProblem(problem: $problem))
    }

    // With no group -------------------------------------------------------------------------------

    private func start(_ play: ShownText) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                asksAge = true
            } label: {
                FriendsRow(symbol: SymbolName.friends, title: play, under: model.upTo)
            }
            .buttonStyle(.plain)
            if let note = model.note {
                grey(note)
                    .padding(.bottom, CallItLength.lineGap)
            }
        }
        .padding(.top, CallItLength.lineGap)
    }

    // In a group ----------------------------------------------------------------------------------

    @ViewBuilder private var group: some View {
        HStack(alignment: .firstTextBaseline, spacing: CallItLength.rowGap) {
            if let title = model.title {
                ShownLabel(title)
                    .typeStyle(.titleSection)
                    .foregroundStyle(Color.token(.ink))
                    .accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 0)
            if let streak = model.streak {
                ShownLabel(streak)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .accessibilityHidden(true)
            }
        }
        .padding(.top, CallItLength.listGap)
        if let line = model.line {
            grey(line)
                .padding(.top, CallItLength.payGap)
        }
        if let elsewhere = model.elsewhere {
            grey(elsewhere.text)
                .padding(.top, CallItLength.payGap)
            if let words = elsewhere.button {
                CardButton(words: words) {
                    desk.schools.choose(elsewhere.school)
                }
                .padding(.top, CallItLength.goGap)
            }
        }
        if case .offered(let words, let under) = model.look {
            CardButton(words: words) {
                act {
                    await friends.look(game, openedAt: openedAt)
                }
            }
            .disabled(isBusy)
            .padding(.top, CallItLength.goGap)
            if let line = under {
                grey(line)
                    .padding(.top, CallItLength.losesGap)
            }
        }
        VStack(spacing: 0) {
            ForEach(model.rows) { row in
                FriendRow(row: row, last: model.rows.last?.place ?? row.place, ruled: isRuled(row))
                    // iOS lifts a held row and may move it over the next one: it has the panel's own ground, so that
                    // nothing shows through it. On glass there is no such color.
                    .padding(.horizontal, FriendLength.own)
                    .background(onGlass ? Color.clear : Color.panelGround(onGlass: false))
                    .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.continuous))
                    .contextMenu {
                        held(row)
                    }
                    .padding(.horizontal, -FriendLength.own)
            }
        }
        .padding(.top, CallItLength.payGap)
        if let updated = model.updated {
            grey(updated)
                .padding(.top, CallItLength.lineGap)
        }
        if let seen = model.seenAs {
            grey(seen)
                .padding(.top, CallItLength.lineGap)
        }
        foot
    }

    /// A hairline over a row, but over the first, over the person's own, whose ground parts it, and under that.
    private func isRuled(_ row: FriendsModel.Row) -> Bool {
        guard let at = model.rows.firstIndex(where: { one in one.id == row.id }), at > 0 else {
            return false
        }
        return !row.face.isMe && !model.rows[at - 1].face.isMe
    }

    @ViewBuilder private func held(_ row: FriendsModel.Row) -> some View {
        if let friend = row.friend {
            if let words = model.rename {
                Button {
                    typed = friends.book.ownName(of: friend)
                    renamed = friend
                } label: {
                    ShownLabel(words)
                }
            }
            if let words = model.report {
                Button {
                    report(friend)
                } label: {
                    ShownLabel(words)
                }
            }
            if let words = model.remove {
                Button(role: .destructive) {
                    removed = friend
                } label: {
                    ShownLabel(words)
                }
            }
        }
    }

    @ViewBuilder private var foot: some View {
        if let invite = model.invite {
            if let link = model.link {
                ShareSheetButton(link) {
                    FriendsRow(symbol: SymbolName.share, title: invite, under: nil)
                }
                .buttonStyle(.plain)
            } else {
                // The code has ended: a new one is asked for, and its sheet has the button that sends it.
                Button {
                    act {
                        let problem = await friends.invite()
                        if problem == nil {
                            sheet = FriendsMake(game: nil, face: nil)
                        }
                        return problem
                    }
                } label: {
                    FriendsRow(symbol: SymbolName.share, title: invite, under: nil)
                }
                .buttonStyle(.plain)
                .disabled(isBusy)
            }
        }
        if let leave = model.leave {
            Button {
                asksLeave = true
            } label: {
                ShownLabel(leave)
                    .typeStyle(.counts)
                    .foregroundStyle(Color.token(.ink2))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.leading, CallItLength.rowMark + CallItLength.rowGap)
                    .frame(maxWidth: .infinity, minHeight: CallItLength.reach, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            // On the button itself: iOS stands the question beside what it is on.
            .modifier(AsksToLeave(isAsking: $asksLeave))
        }
    }

    private func grey(_ line: ShownText) -> some View {
        ShownLabel(line)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
    }

    // What is asked and done ------------------------------------------------------------------------

    /// While the page is shown and the app in front: the group is asked about, and again after a while.
    private func keepAsking() async {
        guard scenePhase == ScenePhase.active, friends.book.isIn else {
            return
        }
        openedAt = game.friendsMoment
        while !Task.isCancelled {
            await friends.refresh(game, openedAt: openedAt)
            do {
                try await Task.sleep(for: Duration.milliseconds(friends.wait(game, openedAt: openedAt)))
            } catch {
                return
            }
        }
    }

    private func act(_ work: @escaping () async -> FriendsProblem?) {
        guard !isBusy else {
            return
        }
        isBusy = true
        Task {
            problem = await work()
            isBusy = false
        }
    }

    /// A mail to us with the server's name for the friend; where no app here writes one, what to write by hand.
    private func report(_ friend: FriendRef) {
        guard let mail = asks.mail(about: friend) else {
            return
        }
        openURL(mail.address) { accepted in
            if !accepted {
                reported = friend
            }
        }
    }
}

/// A row with a sign in its disc, as "Send to a friend" is one.
struct FriendsRow: View {
    let symbol: SymbolName
    let title: ShownText
    let under: ShownText?

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        HStack(spacing: CallItLength.rowGap) {
            symbol.image
                .font(.system(size: CallItLength.sendMark, weight: .semibold))
                .frame(width: CallItLength.rowMark, height: CallItLength.rowMark)
                .background {
                    Circle()
                        .fill(Color.panelFill(onGlass: onGlass))
                }
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                ShownLabel(title)
                    .typeStyle(.counts)
                if let line = under {
                    ShownLabel(line)
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.token(.ink))
        .frame(maxWidth: .infinity, minHeight: CallItLength.row, alignment: .leading)
        .contentShape(Rectangle())
    }
}

/// A friend: the place, the letter with the side picked, the name, what they picked and their flakes, and the streak, which
/// is grey until they have picked for the day. The person's own row stands on a ground of its own.
struct FriendRow: View {
    let row: FriendsModel.Row
    /// The last row's place, the widest: every row has the room for it, so that the letters stand under each other.
    let last: ShownText
    /// A hairline over it, from the words' edge.
    let ruled: Bool

    @Environment(\.onGlass) private var onGlass
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: CallItLength.rowGap) {
            room
                .overlay {
                    place(row.place)
                }
            FriendLetter(mark: row.face, size: CallItLength.rowMark, ground: ground)
            WordsAndValue(alignment: VerticalAlignment.center) {
                VStack(alignment: .leading, spacing: FriendLength.lines) {
                    ShownLabel(row.name)
                        .typeStyle(.counts)
                        .foregroundStyle(Color.token(.ink))
                        .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
                    pick
                }
            } value: {
                if let streak = row.streak {
                    HStack(spacing: FriendLength.flameGap) {
                        GlyphName.flame.decorative
                            .resizable()
                            .frame(width: FriendLength.flame, height: FriendLength.flame)
                            .foregroundStyle(Color.token(row.isFresh ? Token.flame : Token.ink4))
                        ShownLabel(streak)
                            .typeStyle(.counts)
                            .foregroundStyle(Color.token(row.isFresh ? Token.ink : Token.ink2))
                            .monospacedDigit()
                    }
                }
            }
        }
        .padding(.vertical, FriendLength.lines)
        .frame(minHeight: CallItLength.row)
        .background {
            if row.face.isMe {
                RoundedRectangle(cornerRadius: CallItLength.tileRadius, style: RoundedCornerStyle.continuous)
                    .fill(Color.panelFill(onGlass: onGlass))
                    .padding(.horizontal, -FriendLength.own)
            }
        }
        .overlay(alignment: .top) {
            if ruled {
                HStack(spacing: CallItLength.rowGap) {
                    room
                        .frame(height: CallItLength.rule)
                    Color.clear
                        .frame(width: CallItLength.rowMark, height: CallItLength.rule)
                    Rectangle()
                        .fill(Color.token(.line))
                        .frame(height: CallItLength.rule)
                }
                .accessibilityHidden(true)
            }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.said.words.text)
    }

    /// A place's number, its digits all of one width.
    private func place(_ number: ShownText) -> some View {
        ShownLabel(number)
            .modifier(CallItType(15, Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
            .monospacedDigit()
            .foregroundStyle(Color.token(.ink2))
            .lineLimit(1)
            .fixedSize()
    }

    /// The room every row keeps for its number.
    private var room: some View {
        place(last)
            .hidden()
            .frame(minWidth: FriendLength.place)
    }

    private var ground: Color {
        row.face.isMe ? Color.token(.fill2) : Color.panelGround(onGlass: onGlass)
    }

    /// "Picked Closed", the side's word stronger, Closed in its blue, and the flakes after a dot.
    private var pick: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: FriendLength.pieces) {
                words
                    .fixedSize()
                if let flakes = row.flakes {
                    Circle()
                        .fill(Color.token(.ink2))
                        .frame(width: FriendLength.dot, height: FriendLength.dot)
                    count(flakes)
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                words
                    .fixedSize(horizontal: false, vertical: true)
                if let flakes = row.flakes {
                    count(flakes)
                }
            }
        }
        .typeStyle(.sub)
        .foregroundStyle(Color.token(.ink2))
    }

    private var words: Text {
        guard let side = row.side else {
            return row.pick.text
        }
        let color: Token = row.face.side == CallSide.closed ? Token.closedInk : Token.ink2
        return row.pick.text + side.text.fontWeight(.semibold).foregroundStyle(Color.token(color))
    }

    private func count(_ flakes: ShownText) -> some View {
        HStack(spacing: FriendLength.flameGap) {
            SymbolName.snow.image
                .font(.system(size: FriendLength.flake, weight: .semibold))
            ShownLabel(flakes)
                .lineLimit(1)
                .fixedSize()
        }
    }
}

/// A person's letter on their color, white-edged, with the side they picked at its foot where that can be seen, and an edge
/// of ink round the person's own.
struct FriendLetter: View {
    let mark: FriendMark
    let size: CGFloat
    /// What it stands on: its side's mark is cut out of that.
    let ground: Color

    var body: some View {
        ShownLabel(mark.letter)
            .font(.system(size: size * FriendLength.letter, weight: .semibold, design: .rounded))
            .foregroundStyle(Color.token(.onSolid, in: ResolvedAppearance.light))
            .lineLimit(1)
            .fixedSize()
            .frame(width: size, height: size)
            .background {
                Circle()
                    .fill(Color.fixed(mark.color))
            }
            .overlay(alignment: .bottomTrailing) {
                if let side = mark.side {
                    PickMark(side: side, onSolid: false)
                        .frame(width: FriendLength.side, height: FriendLength.side)
                        .padding(FriendLength.edge)
                        .background {
                            Circle()
                                .fill(ground)
                        }
                        .offset(x: FriendLength.edge + 1, y: FriendLength.edge + 1)
                }
            }
            .accessibilityHidden(true)
    }
}

/// The friends round their school on the map, each in a seat of a fixed ring: where nobody is, and never said to be.
struct FriendsRing: View {
    let ring: [FriendMark]
    /// The school's marker, and the room under it before the panel.
    let at: CGPoint
    let room: CGFloat

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(Array(ring.prefix(FriendLength.seats.count).enumerated()), id: \.offset) { seat, mark in
                let place = FriendLength.seats[seat]
                FriendLetter(mark: mark, size: FriendLength.onMap, ground: Color.token(.sheet))
                    .background {
                        Circle()
                            .fill(Color.token(.onSolid, in: ResolvedAppearance.light))
                            .padding(-FriendLength.edge)
                            .background {
                                if mark.isMe {
                                    Circle()
                                        .fill(Color.token(.ink))
                                        .padding(-2 * FriendLength.edge)
                                }
                            }
                    }
                    .shadow(color: Color.fixed(FriendColors.shadow), radius: 3, y: 1)
                    .position(x: at.x + place.width, y: at.y + (place.height > 0 ? place.height * squeeze : place.height))
            }
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    /// Where the panel is nearer than the lowest seat, the seats under the school come up to it.
    private var squeeze: CGFloat {
        let lowest = FriendLength.seats.map(\.height).max() ?? 1
        return min(1, max(0, (room - FriendLength.onMap / 2 - 2 * FriendLength.edge - 4) / lowest))
    }
}

/// The lengths of a friend's row and letter, in points: the draft's row (C:53-64), and the page's own picture of the game.
enum FriendLength {
    static let place: CGFloat = 12
    static let lines: CGFloat = 2
    static let flame: CGFloat = 17
    static let flameGap: CGFloat = 4
    static let flake: CGFloat = 11
    static let pieces: CGFloat = 6
    static let dot: CGFloat = 2.5
    /// How far the ground of the person's own row goes past the words.
    static let own: CGFloat = 10
    /// The letter in its disc, a share of it.
    static let letter: CGFloat = 0.47
    static let side: CGFloat = 11
    static let edge: CGFloat = 2
    static let onMap: CGFloat = 34
    /// The seats round the school, from its marker, in the order they are taken: left and right in turn, clear of the
    /// marker, of the words over it, of the window's edge and of each other. Never where anybody is.
    static let seats: [CGSize] = [
        CGSize(width: -57, height: 13), CGSize(width: 57, height: 13), CGSize(width: -35, height: 61), CGSize(width: 35, height: 61),
        CGSize(width: -101, height: 36), CGSize(width: 101, height: 36), CGSize(width: -80, height: 82), CGSize(width: 80, height: 82),
        CGSize(width: 0, height: 98), CGSize(width: 146, height: 14),
    ]
}

private struct FriendsRingKey: EnvironmentKey {
    static var defaultValue: [FriendMark] { [] }
}

extension EnvironmentValues {
    /// The friends to stand round the school on the map behind a panel; none on every page but Call it.
    var friendsRing: [FriendMark] {
        get { self[FriendsRingKey.self] }
        set { self[FriendsRingKey.self] = newValue }
    }
}

extension Optional {
    /// Whether there is one; it is let go once it is said not to be.
    var isThere: Bool {
        get { self != nil }
        set {
            if !newValue {
                self = nil
            }
        }
    }
}
