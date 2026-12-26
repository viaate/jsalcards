// The one question about a person's age, for alerts and for friends, which are for people of 13 and older.
//
// iOS is asked first, where it has an answer to give (Apple's Declared Age Range, which hands over a range and no date, and
// asks the person or a parent itself). Where it says nothing, the app asks "When were you born?", a month and a year, with
// nothing picked at first and no word of why it matters. The answer alone is kept, yes or no; the month and the year are
// let go. Once there is an answer nobody is asked again: a second try would only teach what to say.
//
// A view that turns such a thing on has `.asksAge(isAsking: $asks) { answer in ... }`. It hears `unknown` where the person
// closed the question, and may ask again another time.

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
    @State private var question: AgeQuestion?
    @State private var showsQuestion = false
    /// What the person said on the sheet, told once it has gone, so that what comes next can open.
    @State private var said = AgeAnswer.unknown

    func body(content: Content) -> some View {
        content
            .task(id: isAsking) {
                if isAsking {
                    await ask()
                }
            }
            .sheet(isPresented: $showsQuestion) {
                end(said)
            } content: {
                if let asked = question {
                    AgeSheet(question: asked) { answer in
                        said = answer
                        showsQuestion = false
                    }
                }
            }
    }

    private func ask() async {
        var answer = Ages.answer
        if answer == AgeAnswer.unknown, AsksAge.asksThePhone {
            answer = await PhonesAge(request: request).ask()
        }
        guard answer == AgeAnswer.unknown, let next = AgeQuestion(at: DeviceClock.wall(), zone: DeviceClock.zone()) else {
            end(answer)
            return
        }
        said = AgeAnswer.unknown
        question = next
        showsQuestion = true
    }

    private func end(_ answer: AgeAnswer) {
        Ages.keep(answer)
        isAsking = false
        done(answer)
    }

    /// Every launch but the picture tour's, whose pictures are the app's own.
    private static var asksThePhone: Bool {
        #if DEBUG
        return TourPlan.ofThisLaunch == nil
        #else
        return true
        #endif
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
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.token(.page))
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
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

    private var go: some View {
        Button {
            answered(AgeAnswer(month: month, year: year, at: DeviceClock.wall(), zone: DeviceClock.zone()))
        } label: {
            ShownLabel(question.go)
                .typeStyle(.textStrong)
                .foregroundStyle(Color.token(.onSolid))
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background {
                    Capsule()
                        .fill(Color.token(.solid))
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .opacity(isPicked ? 1 : 0.35)
        .disabled(!isPicked)
    }
}
