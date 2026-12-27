// "Turn on alerts" on My School, under the day's status, until they are on or a person said not now. Under the button stands in
// one short line what the server keeps for it, before iOS or anybody else is asked anything; the whole of it is behind the "?".

import SnowlightCore
import SwiftUI

struct AlertsOffer: View {
    @ObservedObject private var desk = AlertsDesk.shared
    @State private var asksAge = false
    @Environment(\.onGlass) private var onGlass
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
                    }
                    Button {
                        desk.putOff()
                    } label: {
                        ShownLabel(desk.model.notNow)
                            .typeStyle(.subStrong)
                            .foregroundStyle(Color.token(.ink2))
                            .padding(.horizontal, desk.model.turnOn == nil || textSize.isAccessibilitySize ? 0 : 12)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                if let note = desk.model.note {
                    HStack(alignment: .center, spacing: 0) {
                        AlertsLine(text: note)
                        AlertsMore(model: desk.model)
                    }
                }
                if let settings = desk.model.openSettings {
                    OpensSettings(title: settings)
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
            HStack(spacing: 7) {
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
            }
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
        .buttonStyle(.plain)
        .disabled(asksAge || desk.model.stage == AlertsModel.Stage.asking)
    }
}
