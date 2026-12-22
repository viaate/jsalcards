// The one place that turns a ShownText into drawn text.
//
// Every string the app draws goes through one of the four things in this file. It is the
// only file in SnowlightKit or the app that makes a text view, and the only one that
// reads a ShownText's characters, so no other view can draw words of its own or hand
// characters to a control that takes a plain string: controls are given the text view
// below, or a label built from ShownLabel, and a UIKit view is given its VoiceOver label
// by the function at the end (the map view's, M3 2.4).

import SnowlightCore
import SwiftUI
import UIKit

/// Draws one `ShownText`.
struct ShownLabel: View {
    private let shown: ShownText

    init(_ text: ShownText) {
        shown = text
    }

    var body: some View {
        shown.text
    }
}

extension ShownText {
    /// For the system calls that want a text view: a search prompt, a navigation title,
    /// a tab's label, an accessibility label, value or hint.
    var text: Text {
        Text(verbatim: drawnString)
    }
}

/// Draws a school's name on one line of text, stronger where it matched what was typed (Pick,
/// Search): approved draft 3 draws the matched letters at weight 600 and the rest at 400.
struct NameLabel: View {
    private let runs: [NameRun]

    init(_ runs: [NameRun]) {
        self.runs = runs
    }

    var body: some View {
        line
    }

    private var line: Text? {
        var drawn: Text?
        for run in runs {
            let piece: Text = run.text.text.fontWeight(run.strong ? Font.Weight.semibold : Font.Weight.regular)
            if let before = drawn {
                drawn = before + piece
            } else {
                drawn = piece
            }
        }
        return drawn
    }
}

/// Sets a UIKit view's VoiceOver label from a `ShownText`'s characters: the map view's,
/// from its screen model's label (Map/MapHost.swift). It takes any view, so this file names
/// no type of the map engine.
func giveVoiceOverLabel(to view: UIView, from text: ShownText) {
    view.accessibilityLabel = text.drawnString
}
