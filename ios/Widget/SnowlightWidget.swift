// The proof of a widget (lead R39, V4 item 7): one Lock Screen widget that shows the app's name and
// nothing else, in an extension with an app group. It says no status, no chance and no school, reads
// nothing and writes nothing.
//
// It is here to find out one thing on the owner's own phone: whether a free Apple Account signs an
// extension and an app group. Only project-widget.yml builds it, and tools/phone.sh puts the app on the
// phone without it where it does not sign. The app itself never names it.
//
// tools/check-ios.mjs holds this folder to that (rule widget.proof). A Home Screen size waits for its
// drawing.

import SwiftUI
import WidgetKit

@main
struct SnowlightWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "snowlight.proof", provider: NameProvider()) { _ in
            Text(verbatim: "Snowlight")
                .containerBackground(for: .widget) {
                    Color.clear
                }
        }
        .configurationDisplayName(Text(verbatim: "Snowlight"))
        .supportedFamilies([.accessoryRectangular])
    }
}

/// The one entry there is: the name is the same at any time.
struct NameEntry: TimelineEntry {
    let date: Date
}

struct NameProvider: TimelineProvider {
    func placeholder(in context: Context) -> NameEntry {
        NameEntry(date: Date.distantPast)
    }

    func getSnapshot(in context: Context, completion: @escaping (NameEntry) -> Void) {
        completion(NameEntry(date: Date.distantPast))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NameEntry>) -> Void) {
        completion(Timeline(entries: [NameEntry(date: Date.distantPast)], policy: .never))
    }
}
