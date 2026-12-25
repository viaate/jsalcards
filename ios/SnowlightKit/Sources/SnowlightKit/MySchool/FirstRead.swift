// My School's first read, the line that says its data cannot be reached, and its update line
// (route step 8), as sheet D draws them (design/app/sheet-d/html/d5-loading-light.html "D5",
// d5-cant-reach-light.html "D5R", d6-live-light.html "D6"), which copy approved draft 3's "My
// School, closed" (premium/d3t/myschool-closed-light.html) and its Duo mock-up. The owner
// approved all three (LEAD-RULINGS R28).
//
// - Loading (D5): the shape of what is coming, without words, as the site's skeleton is
//   (ui/DetailPanel.svelte:259-264, `aria-hidden`): in draft 3's places, the district line's
//   bone centred in the top row, 30% of the column wide and 18 high, then 9 below the row the
//   name's, 80% wide and 26 high, each rounded 6 and filled `fill` (D5:71-73, :85-86). It draws
//   no word; VoiceOver reads the two bones as one element, "Loading" (lead ruling R36d).
// - Can't reach (D5R): the owner's line in draft 3's page-title type (CSS:272 `.title`, 700
//   34/40), in `ink`, as the panel's first line (D5R:80), wrapping at its 40 point line box. Under it, which
//   no drawing has, what happens next and the button that has it tried at once, both as on Pick where the
//   phone refuses its place (Pick/PickRows.swift). While it tries, the system's spinner is in the word's place.
// - Slow: one line under the shapes once they have stood for 8 seconds, in the same grey line's type.
// - The update line (D6): one quiet line centred at the foot of the panel's content, in draft
//   3's tick type (500 12/15, `ink3`), 17 under what is above it (D6:74, :96), on every page
//   that draws the school.
//
// Every word is the model's (MySchoolModel), every length a band or a share of SnowlightCore's
// Bands.swift, every color a token.

import SnowlightCore
import SwiftUI

private struct TryAgainKey: EnvironmentKey {
    static let defaultValue: (() -> Void)? = nil
}

extension EnvironmentValues {
    /// Reads at once what is not had (Shell/RootView.swift); nil on a launch that reads nothing.
    var tryAgain: (() -> Void)? {
        get { self[TryAgainKey.self] }
        set { self[TryAgainKey.self] = newValue }
    }
}

/// The room over what stands under the line and under the shapes, and between the words and the button.
private enum WaitingLength {
    static let next: CGFloat = 8
    static let button: CGFloat = 12
    static let slow: CGFloat = 14
}

/// My School while it waits (Screens/WaitingModel.swift): D5's own page where nothing of the school is
/// had, and with its name had, the name in its place on every page, and under it the shape of what is to
/// lead, or D5R's line. Where only the chance is still to come the shape is its number's, and the update line
/// says how new the closings file is.
struct WaitingDay: View {
    let model: MySchoolModel
    /// The room kept free at the end of the top row (SchoolDay.swift).
    var corner: CGFloat = 0

    var body: some View {
        if let header = model.header {
            VStack(alignment: .leading, spacing: 0) {
                SchoolHeader(header: header, share: nil, corner: corner)
                // One column, so the gap over it is over its first line alone.
                VStack(alignment: .leading, spacing: 0) {
                    if let line = cantReach {
                        told(line)
                    } else if let freshness = model.freshness {
                        NumberBones()
                        slow
                        UpdateLine(line: freshness)
                    } else {
                        NextBones()
                        slow
                    }
                }
                .padding(.top, CGFloat(Bands.length(Band.chanceHeroGap)))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let line = cantReach {
                    told(line)
                } else {
                    LoadingBones()
                    slow
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// The line that says the data cannot be reached, and what stands under it.
    @ViewBuilder
    private func told(_ line: ShownText) -> some View {
        CantReachLine(line: line)
        if let retry = model.retry {
            TryAgainBlock(line: line, retry: retry)
        }
    }

    /// That it is still loading, under the shapes.
    @ViewBuilder
    private var slow: some View {
        if let line = model.slow {
            QuietLine(line: line)
                .padding(.top, WaitingLength.slow)
        }
    }

    /// The line that says the data cannot be reached, where it leads.
    private var cantReach: ShownText? {
        if case .cantReach(let line) = model.lead {
            return line
        }
        return nil
    }
}

/// The shape of what is to lead under a name already drawn: D5's two bones, the long one first, where a
/// status's word and its day stand. VoiceOver reads them as "Loading".
private struct NextBones: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            LoadingBone(share: BandShare.boneName, height: CGFloat(Bands.length(Band.boneNameHeight)))
            LoadingBone(share: BandShare.boneShort, height: CGFloat(Bands.length(Band.boneShortHeight)))
                .padding(.top, CGFloat(Bands.length(Band.nameGap)))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(MySchoolModel.loading.text)
    }
}

/// The loading bones (D5): a drawing, which VoiceOver reads as "Loading".
struct LoadingBones: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The district line's bone, centred in the top row (D5:69, CSS .toprow).
            LoadingBone(share: BandShare.boneShort, height: CGFloat(Bands.length(Band.boneShortHeight)))
                .frame(maxWidth: .infinity, minHeight: CGFloat(Bands.length(Band.topRow)), alignment: .leading)
            LoadingBone(share: BandShare.boneName, height: CGFloat(Bands.length(Band.boneNameHeight)))
                .padding(.top, CGFloat(Bands.length(Band.nameGap)))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(MySchoolModel.loading.text)
    }
}

/// The shape of the chance under a name: its number's bone in the number's place (ChanceBlock), as wide as the
/// district line's of D5, and one for the line under it. VoiceOver reads them as "Loading".
private struct NumberBones: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            LoadingBone(share: BandShare.boneShort, height: CGFloat(Bands.length(Band.chanceNumberLine)))
                .padding(.top, CGFloat(Bands.length(Band.chanceNumberGap)))
            LoadingBone(share: BandShare.boneName, height: CGFloat(Bands.length(Band.boneShortHeight)))
                .padding(.top, CGFloat(Bands.length(Band.chanceLineGap)))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(MySchoolModel.loading.text)
    }
}

/// One bone: a share of the column's width, rounded, in `fill`.
private struct LoadingBone: View {
    let share: BandShare
    let height: CGFloat

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        GeometryReader { column in
            RoundedRectangle(cornerRadius: CGFloat(Bands.length(Band.boneRadius)), style: RoundedCornerStyle.circular)
                .fill(Color.panelFill(onGlass: onGlass))
                .frame(width: column.size.width * CGFloat(Bands.share(share)), height: height)
        }
        .frame(height: height)
    }
}

/// The line that says the data cannot be reached (D5R).
struct CantReachLine: View {
    let line: ShownText

    var body: some View {
        ShownLabel(line)
            .typeStyle(.cantReach)
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A grey line under the page's own.
private struct QuietLine: View {
    let line: ShownText

    var body: some View {
        ShownLabel(line)
            .typeStyle(.text)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// What happens next, and the button that has it tried at once. The button waits while it tries, with its place
/// and its size kept, and VoiceOver hears that it loads and, where nothing came, the page's line again.
private struct TryAgainBlock: View {
    let line: ShownText
    let retry: MySchoolModel.Retry

    @Environment(\.tryAgain) private var tryAgain
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: WaitingLength.button) {
            QuietLine(line: retry.next)
            Button {
                tryAgain?()
            } label: {
                ShownLabel(retry.again)
                    .typeStyle(.subStrong)
                    .foregroundStyle(Color.token(.ink))
                    .opacity(retry.isTrying ? 0 : 1)
                    .overlay {
                        if retry.isTrying {
                            ProgressView()
                        }
                    }
                    .padding(.horizontal, 16)
                    .frame(minHeight: 44)
                    .background {
                        Capsule()
                            .fill(Color.panelFill(onGlass: onGlass))
                    }
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(retry.isTrying)
            .accessibilityLabel(retry.isTrying ? MySchoolModel.loading.text : retry.again.text)
        }
        .padding(.top, WaitingLength.next)
        .onChange(of: retry.isTrying) {
            sayAloud(retry.isTrying ? MySchoolModel.loading : line)
        }
    }
}

/// The update line at the foot of the panel (D6).
struct UpdateLine: View {
    let line: ShownText

    var body: some View {
        ShownLabel(line)
            .typeStyle(.updateLine)
            .foregroundStyle(Color.token(.ink3))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .center)
            .padding(.top, CGFloat(Bands.length(Band.updateGap)))
    }
}
