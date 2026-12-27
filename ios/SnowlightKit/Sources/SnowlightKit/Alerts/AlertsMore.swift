// The "?" of the section on alerts and of the offer on My School: what is longer than one line, for who asks.

import SnowlightCore
import SwiftUI

struct AlertsMore: View {
    let model: AlertsModel

    @State private var isOpen = false
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if !model.more.isEmpty {
            Button {
                isOpen = true
            } label: {
                SymbolName.more.image
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(Color.token(.ink2))
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(model.moreName.text)
            .padding(.trailing, -12)
            .popover(isPresented: $isOpen) {
                if textSize.isAccessibilitySize {
                    // The largest words have no room in a bubble.
                    ScrollView {
                        words
                            .padding(.top, 16)
                    }
                    .presentationDetents([.medium, .large])
                    .presentationDragIndicator(.visible)
                    .presentationBackground(Color.token(.page))
                    .presentationCompactAdaptation(.sheet)
                } else {
                    words
                        .frame(width: 280, alignment: .leading)
                        .presentationCompactAdaptation(.popover)
                }
            }
        }
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(model.more.indices, id: \.self) { at in
                ShownLabel(model.more[at])
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
    }
}
