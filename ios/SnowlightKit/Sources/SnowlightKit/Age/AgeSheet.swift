// The one question about a person's age, for alerts and for friends, which are for people of 13 and older.
//
// iOS is asked first, where it has an answer to give (Apple's Declared Age Range, which hands over a range and no date, and
// asks the person or a parent itself). Where it says nothing, or gives no answer for a while (SnowlightCore's AgeTalk), the app
// asks "When were you born?", a month and a year, with nothing picked at first and no word of why it matters. The answer alone
// is kept, yes or no; the month and the year are let go. Once there is an answer nobody is asked again: a second try would only
// teach what to say.
//
// A view that turns such a thing on has `.asksAge(isAsking: $asks) { answer in ... }`. It hears `unknown` where the person closed
// the question, and may ask again another time. It may hear `young` once more after another answer, where iOS said so late: what
// was turned on then goes off again.

import DeclaredAgeRange
import Foundation
import SnowlightCore
import SwiftUI

/// What can say whether someone is 13 or older.
protocol AgeTool {
    @MainActor func ask() async -> AgeAnswer
}

/// iOS's own answer; unknown where the person, the account, the region or this copy of the app has none to give.
struct PhonesAge: AgeTool {
    let request: DeclaredAgeRangeAction

    @MainActor func ask() async -> AgeAnswer {
        guard let response = try? await request(ageGates: AgeAnswer.least) else {
            return AgeAnswer.unknown
        }
        switch response {
        case .sharing(let range):
            return AgeAnswer(from: range.lowerBound, to: range.upperBound)
        case .declinedSharing:
            return AgeAnswer.unknown
        @unknown default:
            return AgeAnswer.unknown
        }
    }
}

/// The answer kept on this phone.
@MainActor enum Ages {
    static var answer: AgeAnswer {
        AgeAnswer.kept(in: store)
    }

    static func keep(_ answer: AgeAnswer) {
        answer.keep(in: store)
    }

    private static let store: UserDefaults = .standard
}

extension View {
    /// Asks, once `isAsking` is true, and tells the answer: at once where it is kept. `isAsking` is false again by then.
    func asksAge(isAsking: Binding<Bool>, done: @escaping (AgeAnswer) -> Void) -> some View {
        modifier(AsksAge(isAsking: isAsking, done: done))
    }
}

private struct AsksAge: ViewModifier {
    @Binding var isAsking: Bool
    let done: (AgeAnswer) -> Void

    @Environment(\.requestAgeRange) private var request
    @State private var talk = AgeTalk()
    @State private var question: AgeQuestion?
    @State private var showsQuestion = false

    func body(content: Content) -> some View {
        content
            .task(id: isAsking) {
                if isAsking, !showsQuestion {
                    await ask()
                }
            }
            .sheet(isPresented: $showsQuestion) {
                go(on: talk.gone())
            } content: {
                if let asked = question {
                    AgeSheet(question: asked) { answer in
                        go(on: talk.hear(person: answer))
                    }
                }
            }
    }

    private func ask() async {
        guard Ages.answer == AgeAnswer.unknown else {
            end(Ages.answer)
            return
        }
        talk = AgeTalk()
        guard let asked = tool else {
            go(on: talk.hear(phone: AgeAnswer.unknown))
            return
        }
        let wait = AgeWait()
        // iOS is heard whenever it answers, also long after the app asked itself.
        Task {
            let answer: AgeAnswer = await asked.ask()
            go(on: talk.hear(phone: answer))
        }
        while talk.isWaiting {
            guard (try? await Task.sleep(for: Duration.milliseconds(AgeTalk.quarterMs))) != nil else {
                return
            }
            go(on: talk.waited(isCovered: wait.isCovered))
        }
    }

    private func go(on step: AgeTalk.Step) {
        switch step {
        case .nothing:
            break
        case .opens:
            question = AgeQuestion(at: DeviceClock.wall(), zone: DeviceClock.zone())
            if question == nil {
                go(on: talk.gone())
            } else {
                showsQuestion = true
            }
        case .closes:
            showsQuestion = false
        case .tells(let answer):
            end(answer)
        }
    }

    private func end(_ answer: AgeAnswer) {
        Ages.keep(answer)
        isAsking = false
        done(answer)
    }

    /// iOS, on every launch but the picture tour's, whose pictures are the app's own.
    private var tool: (any AgeTool)? {
        #if DEBUG
        guard TourPlan.ofThisLaunch == nil else {
            return TourAge.tool
        }
        #endif
        return PhonesAge(request: request)
    }
}

/// "When were you born?": two wheels, with neither picked at first.
struct AgeSheet: View {
    let question: AgeQuestion
    /// Called with the answer, or unknown where the question was put off.
    let answered: (AgeAnswer) -> Void

    /// 1 for January; 0 for none picked.
    @State private var month = 0
    /// 0 for none picked.
    @State private var year = 0

    /// The whole question's own height, "Not now" too, which the sheet takes: half of a small iPhone is less.
    @State private var tall: CGFloat?
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ShownLabel(question.title)
                    .typeStyle(.schoolName)
                    .foregroundStyle(Color.token(.ink))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                ShownLabel(question.note)
                    .typeStyle(.meta)
                    .foregroundStyle(Color.token(.ink2))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
                HStack(spacing: 0) {
                    wheel(question.month, $month) {
                        ForEach(question.months.indices, id: \.self) { index in
                            ShownLabel(question.months[index]).tag(index + 1)
                        }
                    }
                    wheel(question.year, $year) {
                        ForEach(question.years, id: \.number) { one in
                            ShownLabel(one.text).tag(one.number)
                        }
                    }
                }
                .padding(.top, 12)
                go
                    .padding(.top, 16)
                Button {
                    answered(AgeAnswer.unknown)
                } label: {
                    ShownLabel(question.notNow)
                        .typeStyle(.textStrong)
                        .foregroundStyle(Color.token(.ink2))
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.top, 4)
            }
            .padding(.horizontal, 24)
            .padding(.top, 32)
            .padding(.bottom, 12)
            .frame(maxWidth: CGFloat(ContentLayout.readableLimit))
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGFloat.self) { proxy in
                proxy.size.height
            } action: { height in
                tall = height
            }
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.token(.page))
        .presentationDetents(heights)
        .presentationDragIndicator(.visible)
    }

    private var heights: Set<PresentationDetent> {
        if textSize.isAccessibilitySize {
            return [.large]
        }
        guard let height = tall else {
            return [.medium, .large]
        }
        return [.height(height), .large]
    }

    private func wheel(_ name: ShownText, _ picked: Binding<Int>, @ViewBuilder rows: () -> some View) -> some View {
        Picker(selection: picked) {
            // Nothing is picked until a person picks it.
            ShownLabel(name)
                .foregroundStyle(Color.token(.ink3))
                .tag(0)
            rows()
        } label: {
            ShownLabel(name)
        }
        .pickerStyle(.wheel)
        .frame(maxWidth: .infinity)
        .frame(height: 160)
        .clipped()
    }

    private var isPicked: Bool {
        month != 0 && year != 0
    }

    /// Until both are picked it is grey on grey and still to be read, as Pick's own.
    private var go: some View {
        let word: Token = isPicked ? .onSolid : .ink3
        let ground: Token = isPicked ? .solid : .fill2
        return Button {
            answered(AgeAnswer(month: month, year: year, at: DeviceClock.wall(), zone: DeviceClock.zone()))
        } label: {
            ShownLabel(question.go)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(word))
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background {
                    Capsule()
                        .fill(Color.token(ground))
                }
                .contentShape(Capsule())
        }
        .buttonStyle(AsDrawnButtonStyle())
        .disabled(!isPicked)
    }
}
