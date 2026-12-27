// A small "?" after a short line, and the bubble it opens with the whole of what the line says in few words. Its words are
// the model's.

import SnowlightCore
import SwiftUI

struct MoreWords: View {
    /// What VoiceOver calls it: "What friends see", "More about alerts".
    let name: ShownText
    let words: [ShownText]

    @State private var isOpen = false
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        Button {
            isOpen = true
        } label: {
            HelpMark()
        }
        .buttonStyle(.plain)
        .fixedSize()
        .accessibilityLabel(name.text)
        .popover(isPresented: $isOpen) {
            if textSize.isAccessibilitySize {
                // The largest words have no room in a bubble.
                ScrollView {
                    whole
                        .padding(.top, 16)
                }
                .presentationDetents([PresentationDetent.medium, PresentationDetent.large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Color.token(.page))
                .presentationCompactAdaptation(.sheet)
            } else {
                whole
                    .frame(width: 280, alignment: .leading)
                    .presentationCompactAdaptation(.popover)
            }
        }
    }

    private var whole: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(words.indices, id: \.self) { at in
                ShownLabel(words[at])
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
    }
}
