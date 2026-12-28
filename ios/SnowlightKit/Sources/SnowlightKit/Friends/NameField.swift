// The field a person types their name in, on each sheet that has one (Friends/FriendsSheets.swift). It starts with a made-up
// name, which is chosen whole as the keyboard comes up: the first key takes its place, and nobody has to delete it.
//
// It is a field that can be of two lines, since a name of twenty wide letters has no room on one beside the button. Such a
// field takes the keyboard's Done for a line's end: SnowlightCore says which change was that (`SearchQuery.isDone`), what
// stays of a long text that was put in, and that a letter too many is not taken (`asName`).

import SnowlightCore
import SwiftUI
import UIKit

struct NameField: View {
    let form: FriendsForm
    @Binding var query: SearchQuery
    /// Whether the name in it is a made-up one that nobody touched.
    let isUntouched: Bool
    let isTyping: Bool
    let done: () -> Void

    @State private var held = HeldField()

    var body: some View {
        TextField(text: $query.typed, prompt: form.given.words.text.foregroundStyle(Color.token(.ink4)), axis: Axis.vertical) {
            ShownLabel(form.yourName)
        }
        // A field that can be of two lines gives VoiceOver its text and not the name above.
        .accessibilityLabel(form.yourName.text)
        .typeStyle(.counts)
        .foregroundStyle(Color.token(.ink))
        .textInputAutocapitalization(TextInputAutocapitalization.words)
        .autocorrectionDisabled()
        // A nickname is what is asked for; without a word iOS may offer the person's full name.
        .textContentType(UITextContentType.nickname)
        .submitLabel(SubmitLabel.done)
        .onChange(of: query) { old, now in
            if now.isDone(after: old) {
                done()
            }
            let name = now.asName(after: old)
            if name != now {
                query = name
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UITextView.textDidBeginEditingNotification)) { note in
            begins(note.object as? UITextView)
        }
        .onReceive(NotificationCenter.default.publisher(for: UITextField.textDidBeginEditingNotification)) { note in
            begins(note.object as? UITextField)
        }
        .onChange(of: form.given) {
            if isTyping, isUntouched {
                held.choose()
            }
        }
    }

    private func begins(_ field: (any UITextInput)?) {
        held.field = field
        if isUntouched {
            held.choose()
        }
    }
}

/// iOS's own field under that one, while the keyboard is up for it.
@MainActor private final class HeldField {
    weak var field: (any UITextInput)?

    /// Chooses all that is in it, once iOS has put its mark where the finger was.
    func choose() {
        Task { @MainActor in
            guard let field = field else {
                return
            }
            field.selectedTextRange = field.textRange(from: field.beginningOfDocument, to: field.endOfDocument)
        }
    }
}
