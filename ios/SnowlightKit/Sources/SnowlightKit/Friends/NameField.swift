// The field a person types their name in, on each sheet that has one (Friends/FriendsSheets.swift). It starts with a made-up
// name, which is chosen whole as the keyboard comes up: the first key takes its place, and nobody has to delete it.
//
// It is iOS's own text view and not SwiftUI's field, since a name of twenty wide letters has no room on one line beside the
// button, and SwiftUI's field of more than one line can only be put right after a letter was drawn: two quick keys later the
// field and the name were no longer the same (a Mac's try showed it twice). This one is asked before each key, and
// SnowlightCore answers (`SearchQuery.key`): nothing is written into the field while somebody types. What they typed goes to
// SnowlightCore and back into this field, and nowhere else.

import SnowlightCore
import SwiftUI
import UIKit

struct NameField: View {
    let form: FriendsForm
    @Binding var query: SearchQuery
    /// Whether the name in it is a made-up one that nobody touched.
    let isUntouched: Bool
    @Binding var isTyping: Bool

    @ScaledMetric private var size: CGFloat

    init(form: FriendsForm, query: Binding<SearchQuery>, isUntouched: Bool, isTyping: Binding<Bool>) {
        self.form = form
        _query = query
        self.isUntouched = isUntouched
        _isTyping = isTyping
        _size = ScaledMetric(wrappedValue: TypeStyle.counts.size, relativeTo: TypeStyle.counts.growsWith)
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            // An empty field shows the name it has again once the keyboard goes.
            if query.isBlank {
                ShownLabel(form.given.words)
                    .foregroundStyle(Color.token(.ink4))
                    .accessibilityHidden(true)
            }
            NameText(label: form.label, size: size, isUntouched: isUntouched, query: $query, letters: $query.typed, isTyping: $isTyping)
        }
        .typeStyle(.counts)
    }
}

private struct NameText: UIViewRepresentable {
    /// What VoiceOver calls the field.
    let label: ShownText
    let size: CGFloat
    let isUntouched: Bool
    @Binding var query: SearchQuery
    /// The same, for iOS's field alone.
    @Binding var letters: String
    @Binding var isTyping: Bool

    func makeCoordinator() -> NameKeys {
        NameKeys(self)
    }

    func makeUIView(context: Context) -> NameTextView {
        let view = NameTextView(frame: CGRect.zero, textContainer: nil)
        view.delegate = context.coordinator
        view.backgroundColor = UIColor.clear
        view.textColor = UIColor.token(.ink)
        view.tintColor = UIColor.token(.ink)
        view.textContainerInset = UIEdgeInsets.zero
        view.textContainer.lineFragmentPadding = 0
        view.isScrollEnabled = false
        view.autocapitalizationType = UITextAutocapitalizationType.words
        view.autocorrectionType = UITextAutocorrectionType.no
        view.spellCheckingType = UITextSpellCheckingType.no
        view.inlinePredictionType = UITextInlinePredictionType.no
        view.smartInsertDeleteType = UITextSmartInsertDeleteType.no
        view.writingToolsBehavior = UIWritingToolsBehavior.none
        // A nickname is what is asked for; without a word iOS may offer the person's full name.
        view.textContentType = UITextContentType.nickname
        view.returnKeyType = UIReturnKeyType.done
        // A long press on a chosen name is for Paste, and lifts nothing out of the field.
        view.textDragInteraction?.isEnabled = false
        giveVoiceOverLabel(to: view, from: label)
        return view
    }

    func updateUIView(_ view: NameTextView, context: Context) {
        let keys = context.coordinator
        keys.field = self
        if keys.size != size {
            keys.size = size
            view.font = UIFont.systemFont(ofSize: size, weight: TypeStyle.counts.fontWeight)
        }
        // Another name than the one typed: a made-up one, or the one the person has.
        if view.text != letters, view.markedTextRange == nil {
            view.text = letters
            if isUntouched, view.isFirstResponder {
                view.mark(view.whole)
            }
        }
        view.isWanted = isTyping
    }

    /// As wide as there is room, and as high as the name in it is.
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: NameTextView, context: Context) -> CGSize? {
        let room = proposal.width.map { max($0, 1) }
        let most = CGFloat.greatestFiniteMagnitude
        let fits = uiView.sizeThatFits(CGSize(width: min(room ?? most, most), height: most))
        return CGSize(width: room ?? fits.width, height: fits.height)
    }
}

/// Answers the field for each key, before it is written.
@MainActor private final class NameKeys: NSObject, UITextViewDelegate {
    var field: NameText
    var size: CGFloat?

    init(_ field: NameText) {
        self.field = field
    }

    func textView(_ view: UITextView, shouldChangeTextIn place: NSRange, replacementText put: String) -> Bool {
        switch field.query.key(Array(put.utf16), at: place.lowerBound..<place.upperBound) {
        case .taken:
            return true
        case .refused:
            return false
        case .done:
            field.isTyping = false
            return false
        case .part(let now, let end):
            field.query = now
            view.text = field.letters
            view.selectedRange = NSRange(location: end, length: 0)
            (view as? NameTextView)?.mark(view.selectedRange, again: true)
            return false
        }
    }

    func textViewDidChange(_ view: UITextView) {
        field.letters = view.text
        let name = field.query.asName
        // Letters that are still being put together, as those of Chinese are, are no name yet.
        if name != field.query, view.markedTextRange == nil {
            field.query = name
            view.text = field.letters
        }
    }

    func textViewDidBeginEditing(_ view: UITextView) {
        field.isTyping = true
        guard let view = view as? NameTextView else {
            return
        }
        // A made-up name is chosen whole, and one that was typed goes on at its end.
        view.mark(field.isUntouched ? view.whole : NSRange(location: view.whole.length, length: 0))
    }

    func textViewDidEndEditing(_ view: UITextView) {
        if field.isTyping {
            field.isTyping = false
        }
    }
}

private final class NameTextView: UITextView {
    /// Whether the keyboard is to be up for it.
    var isWanted = false {
        didSet {
            if isWanted != oldValue {
                follow()
            }
        }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        follow()
    }

    /// Once SwiftUI is through with what it is at.
    private func follow() {
        guard window != nil, isWanted != isFirstResponder else {
            return
        }
        Task { @MainActor [weak self] in
            guard let self, self.window != nil, self.isWanted != self.isFirstResponder else {
                return
            }
            if self.isWanted {
                self.becomeFirstResponder()
            } else {
                self.resignFirstResponder()
            }
        }
    }

    var whole: NSRange {
        NSRange(location: 0, length: text.utf16.count)
    }

    /// Puts its mark at a place, or chooses what stands there, once iOS is through with a tap or a paste: at the end of each it
    /// puts the mark where it thinks best, after a paste perhaps a moment later.
    func mark(_ place: NSRange, again: Bool = false) {
        let letters = text
        Task { @MainActor [weak self] in
            self?.put(place, in: letters)
            if again {
                try? await Task.sleep(for: .milliseconds(100))
                self?.put(place, in: letters)
            }
        }
    }

    /// Unless another key came since.
    private func put(_ place: NSRange, in letters: String?) {
        if text == letters, selectedRange != place {
            selectedRange = place
        }
    }
}
