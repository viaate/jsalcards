// The schools found, as approved draft 3 draws them on "Pick your school"
// (onboarding-pick-light.html): the heading with the count beside it, then a row each, its name
// stronger where it matched, its town under it, and a ring at the right that fills with a tick
// when the school is taken. The draft's crests and grades are left out: the app holds no school
// logo, and the search index holds no grades. The Search tab draws the same rows.

import SnowlightCore
import SwiftUI

/// What is under a search field: nothing, one line, or the schools found.
struct PickResultsList: View {
    let results: PickResults
    /// Whether a school's ring is filled.
    let isOn: (PickRow) -> Bool
    /// A row was tapped.
    let tap: (PickRow) -> Void

    var body: some View {
        switch results {
        case .nothing:
            EmptyView()
        case .line(let line):
            ShownLabel(line)
                .typeStyle(.text)
                .foregroundStyle(Color.token(.ink2))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 18)
        case .found(let heading, let count, let rows):
            VStack(alignment: .leading, spacing: 0) {
                SectionHeading(title: heading, aside: count)
                    .padding(.top, 14)
                    .padding(.bottom, 4)
                ForEach(rows, id: \.school) { row in
                    Button {
                        tap(row)
                    } label: {
                        PickRowLabel(row: row, isOn: isOn(row), hasLine: row.school != rows.first?.school)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isOn(row) ? .isSelected : [])
                }
            }
        }
    }
}

/// One school: its name, its town, and the ring. The taken one lies on a soft ground that runs
/// 12 points past the column on each side, as drawn.
struct PickRowLabel: View {
    let row: PickRow
    let isOn: Bool
    /// The hairline above the row: every row but the first has it.
    let hasLine: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                NameLabel(row.name)
                    .typeStyle(.text)
                    .foregroundStyle(Color.token(.ink))
                    .lineLimit(1)
                if let place = row.place {
                    ShownLabel(place)
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            PickRing(isOn: isOn)
        }
        .frame(minHeight: 58)
        .background {
            if isOn {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Color.token(.fill))
                    .padding(.horizontal, -12)
            }
        }
        .overlay(alignment: .top) {
            if hasLine && !isOn {
                Hairline()
            }
        }
        .contentShape(Rectangle())
    }
}

/// The ring at a row's end, 24 round: empty, or filled with a tick.
struct PickRing: View {
    let isOn: Bool

    var body: some View {
        ZStack {
            if isOn {
                Circle()
                    .fill(Color.token(.solid))
                SymbolName.tick.image
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Color.token(.onSolid))
            } else {
                Circle()
                    .strokeBorder(Color.token(.ring), lineWidth: 2)
            }
        }
        .frame(width: 24, height: 24)
        .accessibilityHidden(true)
    }
}

/// The draft's half-point line between two rows.
struct Hairline: View {
    var body: some View {
        Rectangle()
            .fill(Color.token(.line))
            .frame(height: 0.5)
            .accessibilityHidden(true)
    }
}
