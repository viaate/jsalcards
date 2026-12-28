// The row that asks where the phone is: the arrow, its words, and at the right the lock and that the place
// is never sent, as approved draft 3 draws it on "Pick your school" (onboarding-pick-light.html). Search has
// it too while nothing is typed, as "Schools near you" (Shell/SearchStartList.swift). It asks for nothing by
// itself: what a tap does is the page's to say (Pick/SchoolSearch.swift, `askPlace`).

import SnowlightCore
import SwiftUI

struct PlaceRow: View {
    let title: ShownText
    let neverSent: ShownText
    /// The hairline under the row.
    let hasLine: Bool
    let ask: () -> Void

    var body: some View {
        Button(action: ask) {
            HStack(alignment: .center, spacing: 12) {
                SymbolName.location.image
                    .font(.system(size: 17, weight: .medium))
                    .frame(width: 22)
                    .accessibilityHidden(true)
                // On one line, as drawn; one under the other where the text is too large for it.
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .center, spacing: 0) {
                        ShownLabel(title)
                            .typeStyle(.textStrong)
                        Spacer(minLength: 20)
                        promise
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        ShownLabel(title)
                            .typeStyle(.textStrong)
                        promise
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 8)
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .bottom) {
            if hasLine {
                Hairline()
            }
        }
    }

    private var promise: some View {
        HStack(alignment: .center, spacing: 5) {
            SymbolName.lock.image
                .font(.system(size: 11, weight: .semibold))
                .accessibilityHidden(true)
            ShownLabel(neverSent)
                .typeStyle(.sub)
        }
        .foregroundStyle(Color.token(.ink2))
    }
}
