// The sheets by which a person comes into a group of friends: what is sent stands on them before anything is (SnowlightCore's
// FriendsForm) in one line, and whole behind its "?", with the field for the person's name, which starts with a made-up one
// (Friends/NameField.swift); and once a group is made, its link, which the phone's own share sheet sends. The same field
// stands on the sheet by which they change the name, from Settings. And two small windows that Settings and the Call it page
// share: the question before a person leaves, and what went wrong.

import SnowlightCore
import SwiftUI

/// The sheet that is open: a group to be made for a game, or with neither the link of the one there is.
struct FriendsMake: Identifiable {
    let game: FriendsGame?
    let face: FriendFace?

    var id: Bool {
        game == nil
    }
}

/// The name a person asks for on one of the three sheets, and what came of it.
@MainActor private final class NameAsk: ObservableObject {
    @Published var face: FriendFace?
    @Published var problem: FriendsProblem?
    @Published var isBusy = false

    init(_ face: FriendFace?, problem: FriendsProblem? = nil) {
        self.face = face
        self.problem = problem
    }

    /// Asks for it, and says whether it was given. Until then what is in the field stays, but for a made-up name in whose place
    /// the next was asked for. After a yes the sheet is busy until it says otherwise.
    func send(_ ask: @MainActor (FriendFace) async -> FriendsProblem?) async -> Bool {
        guard let shown = face, !isBusy else {
            return false
        }
        isBusy = true
        let said = await shown.asked(ask)
        problem = said.problem
        guard let why = said.problem else {
            return true
        }
        if said.face != shown {
            face = said.face
        }
        if let words = FriendsAsks().problem(why) {
            sayAloud(words)
        }
        isBusy = false
        return false
    }
}

struct FriendsMakeSheet: View {
    private let game: FriendsGame?

    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.dismiss) private var dismiss
    @StateObject private var name: NameAsk

    init(make: FriendsMake) {
        game = make.game
        _name = StateObject(wrappedValue: NameAsk(make.face))
    }

    var body: some View {
        FriendsSheet {
            if let ready = FriendsReady(friends.book, at: game.map { own in own.now } ?? DeviceClock.wall()) {
                FriendsReadyView(ready: ready) {
                    dismiss()
                }
            } else if let own = game, let shown = name.face, let face = Binding($name.face) {
                FriendsFormView(form: FriendsForm(making: shown, problem: name.problem), face: face, problem: $name.problem, isBusy: name.isBusy) {
                    make(own)
                } notNow: {
                    dismiss()
                }
            }
        }
        .interactiveDismissDisabled(name.isBusy)
    }

    private func make(_ own: FriendsGame) {
        Task {
            guard await name.send({ face in await friends.make(own, as: face) }) else {
                return
            }
            name.isBusy = false
            if FriendsReady(friends.book, at: own.now) == nil {
                dismiss()
            }
        }
    }
}

struct FriendsJoinSheet: View {
    let link: JoinLink
    let desk: AppDesk

    @ObservedObject private var schools: SchoolStore
    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.dismiss) private var dismiss
    @StateObject private var name: NameAsk
    @State private var record: SchoolRecord?
    @State private var isLost = false

    init(link: JoinLink, desk: AppDesk) {
        self.link = link
        self.desk = desk
        schools = desk.schools
        _name = StateObject(wrappedValue: FriendsJoinSheet.asks(for: link))
    }

    private static func asks(for link: JoinLink) -> NameAsk {
        #if DEBUG
        if TourFriends.invitation == link {
            return NameAsk(TourFriends.face, problem: TourFriends.problem)
        }
        #endif
        return NameAsk(FriendFace.byChance())
    }

    var body: some View {
        FriendsSheet {
            if let shown = name.face, let face = Binding($name.face) {
                let form = FriendsForm(
                    joining: link, record, isLost: isLost, isIn: friends.book.isIn && !name.isBusy, as: shown, schools.chosen, problem: name.problem
                )
                FriendsFormView(form: form, face: face, problem: $name.problem, isBusy: name.isBusy) {
                    join(form.row)
                } notNow: {
                    dismiss()
                }
            }
        }
        .interactiveDismissDisabled(name.isBusy)
        .task {
            record = await desk.record(link.school)
            isLost = record == nil
        }
    }

    private func join(_ row: PickRow?) {
        Task {
            guard await name.send({ face in await friends.join(link, as: face) }) else {
                return
            }
            if let school = row {
                desk.schools.add(school)
            }
            dismiss()
        }
    }
}

/// Another name for somebody in a group, from Settings. The keyboard is up as it opens, since that is what it is for.
struct FriendsNameSheet: View {
    @ObservedObject private var friends = FriendsStore.shared
    @Environment(\.dismiss) private var dismiss
    @StateObject private var name = NameAsk(FriendFace(of: FriendsStore.shared.book))

    var body: some View {
        FriendsSheet {
            if let shown = name.face, let face = Binding($name.face) {
                FriendsFormView(
                    form: FriendsForm(changing: shown, problem: name.problem), face: face, problem: $name.problem, isBusy: name.isBusy, startsTyping: startsTyping
                ) {
                    save()
                } notNow: {
                    dismiss()
                }
            }
        }
        .interactiveDismissDisabled(name.isBusy)
    }

    private var startsTyping: Bool {
        #if DEBUG
        // The tour's picture is of the sheet alone.
        return !TourFriends.changesName
        #else
        return true
        #endif
    }

    private func save() {
        Task {
            if await name.send({ face in await friends.rename(as: face, at: DeviceClock.wall()) }) {
                dismiss()
            }
        }
    }
}

/// The form of these sheets, that of the question about a person's age (Age/AgeSheet.swift).
private struct FriendsSheet<Content: View>: View {
    private let content: Content

    @Environment(\.dynamicTypeSize) private var typeSize
    /// How high the words and buttons are, once they are drawn: the sheet is as high.
    @State private var height: CGFloat?

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                content
            }
            .padding(.horizontal, 24)
            .padding(.top, 32)
            .padding(.bottom, 12)
            .frame(maxWidth: CGFloat(ContentLayout.readableLimit))
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGFloat.self) { page in
                page.size.height
            } action: { now in
                height = now
            }
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.token(.page))
        .presentationDetents(detents)
        .presentationDragIndicator(.visible)
    }

    private var detents: Set<PresentationDetent> {
        guard let fits = height, !typeSize.isAccessibilitySize else {
            return [PresentationDetent.large]
        }
        return [PresentationDetent.height(fits)]
    }
}

/// What a sheet says before anything is sent, the field with the person's name and the button for a made-up one, and the two
/// answers. A name the server turned down stays in the field, with one line under it until something is typed.
struct FriendsFormView: View {
    let form: FriendsForm
    @Binding var face: FriendFace
    @Binding var problem: FriendsProblem?
    let isBusy: Bool
    var startsTyping = false
    let go: () -> Void
    let notNow: () -> Void

    @FocusState private var isTyping: Bool

    var body: some View {
        ShownLabel(form.title)
            .typeStyle(.titleSection)
            .foregroundStyle(Color.token(.ink))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
        if let school = form.school {
            ShownLabel(school)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)
        }
        if let see = form.see {
            HStack(spacing: 0) {
                ShownLabel(see)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                if let more = form.more {
                    MoreWords(name: more.name, words: more.words)
                }
            }
        }
        person
            .padding(.top, 12)
            .onAppear {
                isTyping = startsTyping
            }
            // An empty field has the name again that it was given.
            .onChange(of: isTyping) {
                if !isTyping {
                    face = face.settled
                }
            }
        ShownLabel(form.nickname)
            .typeStyle(.sub)
            .foregroundStyle(Color.token(.ink2))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 8)
        if let problem = form.problem {
            ShownLabel(problem)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 12)
        }
        CardButton(shown: form.go, spoken: form.go, act: go)
            .opacity(form.canGo && !isBusy ? 1 : 0.35)
            .disabled(!form.canGo || isBusy)
            .padding(.top, 20)
        PlainAnswer(words: form.notNow, act: notNow)
            .disabled(isBusy)
    }

    /// What is typed. Why the last name was not taken goes with the first key; the keyboard's Done is none.
    private var field: Binding<SearchQuery> {
        Binding {
            face.field
        } set: { now in
            let old = face.field
            face.field = now
            if now != old, !now.isDone(after: old), !old.isDone(after: now) {
                problem = nil
            }
        }
    }

    private func another() {
        guard let name = FriendName.byChance() else {
            return
        }
        face = face.named(name)
        problem = nil
        if let words = FriendsForm.name(in: face.named(name)) {
            sayAloud(words)
        }
    }

    /// By which name and letter the others will know the person, and the button for a made-up one. A tap beside the name is one
    /// on it.
    private var person: some View {
        HStack(spacing: 12) {
            FriendLetter(mark: form.face, size: 44, ground: Color.token(.fill))
            WordsAndValue(alignment: VerticalAlignment.center) {
                VStack(alignment: .leading, spacing: 1) {
                    ShownLabel(form.yourName)
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                        .accessibilityHidden(true)
                    NameField(form: form, query: field, isUntouched: face.isUntouched, isTyping: isTyping) {
                        isTyping = false
                    }
                    .focused($isTyping)
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .layoutPriority(1)
            } value: {
                Button(action: another) {
                    CardPill(words: form.another)
                }
                .buttonStyle(.plain)
                .disabled(isBusy)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background {
            RoundedRectangle(cornerRadius: FriendLength.corner, style: RoundedCornerStyle.continuous)
                .fill(Color.token(.fill))
        }
        .contentShape(Rectangle())
        .onTapGesture {
            isTyping = true
        }
    }
}

/// A group is made: its link, to be sent.
struct FriendsReadyView: View {
    let ready: FriendsReady
    let done: () -> Void

    var body: some View {
        SymbolName.friends.image
            .font(.system(size: 30, weight: .semibold))
            .foregroundStyle(Color.token(.ink))
            .frame(width: 72, height: 72)
            .background {
                Circle()
                    .fill(Color.token(.fill))
            }
            .accessibilityHidden(true)
        ShownLabel(ready.title)
            .typeStyle(.titleSection)
            .foregroundStyle(Color.token(.ink))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
            .padding(.top, 16)
        EvenLines {
            ShownLabel(ready.text)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink2))
                .multilineTextAlignment(.center)
        }
        .padding(.top, 8)
        ShareSheetButton(ready.link) {
            CardButtonLabel(words: ready.link.button)
        }
        .buttonStyle(.plain)
        .padding(.top, 20)
        PlainAnswer(words: ready.done, act: done)
    }
}

/// The grey word under a sheet's button.
private struct PlainAnswer: View {
    let words: ShownText
    let act: () -> Void

    var body: some View {
        Button(action: act) {
            ShownLabel(words)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(.ink2))
                .frame(maxWidth: .infinity, minHeight: 48)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.top, 4)
    }
}

/// The question before a person leaves their group, and what went wrong where they could not.
struct AsksToLeave: ViewModifier {
    @Binding var isAsking: Bool

    @State private var problem: FriendsProblem?
    private let asks = FriendsAsks()

    func body(content: Content) -> some View {
        content
            .confirmationDialog(asks.leave.text, isPresented: $isAsking, titleVisibility: .visible) {
                Button(role: .destructive) {
                    Task {
                        problem = await FriendsStore.shared.leave()
                    }
                } label: {
                    ShownLabel(asks.leave)
                }
                Button(role: .cancel) {
                } label: {
                    ShownLabel(asks.notNow)
                }
            } message: {
                ShownLabel(asks.leaves)
            }
            .modifier(SaysProblem(problem: $problem))
    }
}

/// A small window that says why something was not done.
struct SaysProblem: ViewModifier {
    @Binding var problem: FriendsProblem?

    private let asks = FriendsAsks()

    func body(content: Content) -> some View {
        content
            .alert(asks.title.text, isPresented: $problem.isThere) {
                Button {
                } label: {
                    ShownLabel(asks.done)
                }
            } message: {
                if let words = problem.flatMap({ one in asks.problem(one) }) {
                    ShownLabel(words)
                }
            }
    }
}
