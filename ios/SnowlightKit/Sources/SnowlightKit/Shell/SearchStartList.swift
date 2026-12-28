// What the Search tab has while nothing is typed (SnowlightCore's Screens/SearchStart.swift): the saved
// schools with their days, in the rows they have in the Map tab's sheet and at My School's foot
// (Schools/SavedDaysList.swift); the schools last opened from Search in the same rows, with their towns; and
// Pick's row that asks where the phone is (Pick/PlaceRow.swift). No drawing has the page.
//
// Every word is the model's.

import SnowlightCore
import SwiftUI

struct SearchStartList: View {
    let start: SearchStart
    /// Called with the school of a row tapped.
    let open: (HomeSchool) -> Void
    /// Empties the list of the schools last searched.
    let clear: () -> Void
    /// Asks where the phone is.
    let askPlace: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let saved = start.saved {
                SectionHeading(title: saved.heading, aside: nil)
                    .padding(.top, 20)
                    .padding(.bottom, 2)
                SavedDaysList(rows: saved.rows, open: open)
            }
            if let recent = start.recent {
                ClearHeading(title: recent.heading, clear: clear)
                SavedDaysList(rows: recent.rows, open: open)
            }
            PlaceRow(title: start.near, neverSent: start.neverSent, hasLine: false, ask: askPlace)
                .padding(.top, 12)
        }
    }
}

/// A section's heading with a quiet "Clear" at the right, or under it at the accessibility text sizes, where
/// a line holds a word or two. The button is 44 high for a finger, which with the air over it stands the
/// heading as far under what is above as one without it.
struct ClearHeading: View {
    let title: ShownText
    let clear: () -> Void

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 0) {
                heading
                button(at: Alignment.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 20)
        } else {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                heading
                    .layoutPriority(1)
                Spacer(minLength: 12)
                button(at: Alignment.trailing)
            }
            .padding(.top, 12)
        }
    }

    private var heading: some View {
        ShownLabel(title)
            .typeStyle(.titleSection)
            .foregroundStyle(Color.token(.ink))
            .accessibilityAddTraits(.isHeader)
    }

    private func button(at side: Alignment) -> some View {
        Button(action: clear) {
            ShownLabel(SearchStart.clear)
                .typeStyle(.meta)
                .foregroundStyle(Color.token(.ink2))
                .frame(minWidth: 44, minHeight: 44, alignment: side)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(SearchStart.clears(title).text)
    }
}
