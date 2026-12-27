// "Turn on alerts" on My School, under the day's status, until they are on or a person said not now. Under the button stands in
// one short line what the server keeps for it, before iOS or anybody else is asked anything; the whole of it is behind the "?".

import SnowlightCore
import SwiftUI

struct AlertsOffer: View {
    @ObservedObject private var desk = AlertsDesk.shared
    @State private var asksAge = false
    @Environment(\.onGlass) private var onGlass
    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if desk.isOffered {
            VStack(alignment: .leading, spacing: 0) {
                if let line = desk.model.line {
                    AlertsLine(text: line)
                        .padding(.bottom, 8)
                }
                buttons {
                    if let title = desk.model.turnOn {
                        turnOn(title)
                    } else if let title = desk.model.openSettings {
                        opensSettings(title)
                    }
                    Button {
                        desk.putOff()
                    } label: {
                        ShownLabel(desk.model.notNow)
                            .typeStyle(.subStrong)
                            .foregroundStyle(Color.token(.ink2))
                            .padding(.horizontal, (desk.model.turnOn == nil && desk.model.openSettings == nil) || textSize.isAccessibilitySize ? 0 : 12)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                if let note = desk.model.note {
                    HStack(alignment: .center, spacing: 0) {
                        AlertsLine(text: note)
                        if !desk.model.more.isEmpty {
                            MoreWords(name: desk.model.moreName, words: desk.model.more)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, CGFloat(Bands.length(Band.cardGap)))
            .asksAge(isAsking: $asksAge) { answer in
                desk.turnOn(answer)
            }
        }
    }

    /// Side by side; the largest words stand under each other, or they would break inside a word.
    private var buttons: AnyLayout {
        if textSize.isAccessibilitySize {
            return AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
        }
        return AnyLayout(HStackLayout(spacing: 4))
    }

    private func turnOn(_ title: ShownText) -> some View {
        Button {
            asksAge = true
        } label: {
            pill(HStack(spacing: 7) {
                if asksAge || desk.model.stage == AlertsModel.Stage.asking {
                    ProgressView()
                        .controlSize(.small)
                        .accessibilityHidden(true)
                } else {
                    SymbolName.bell.image
                        .font(.system(.footnote, weight: .semibold))
                }
                ShownLabel(title)
                    .typeStyle(.subStrong)
                    .fixedSize(horizontal: false, vertical: true)
            })
        }
        .buttonStyle(.plain)
        .disabled(asksAge || desk.model.stage == AlertsModel.Stage.asking)
    }

    /// "Open Settings", where iOS shows no alerts of the app: in the first button's place, as it is what helps.
    private func opensSettings(_ title: ShownText) -> some View {
        Button {
            if let page = PhoneSettings.page {
                openURL(page)
            }
        } label: {
            pill(
                ShownLabel(title)
                    .typeStyle(.subStrong)
                    .fixedSize(horizontal: false, vertical: true)
            )
        }
        .buttonStyle(.plain)
    }

    /// The first button's look, 36 points high.
    private func pill(_ words: some View) -> some View {
        words
            .foregroundStyle(Color.token(.ink))
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .frame(minHeight: 36)
            .background {
                Capsule()
                    .fill(Color.panelFill(onGlass: onGlass))
            }
            // A finger's height around the drawn 36.
            .padding(.vertical, 4)
            .contentShape(Rectangle())
    }
}
