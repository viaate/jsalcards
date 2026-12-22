// The schools found, as approved draft 3 draws them on "Pick your school"
// (onboarding-pick-light.html): the heading with the count beside it, then a row each, its name
// stronger where it matched, its town under it, and a ring at the right that fills with a tick
// when the school is taken. The draft's crests and grades are left out: the app holds no school
// logo, and the search index holds no grades. The Search tab draws the same rows.
//
// A name keeps to one line, as drawn, up to the largest of the ordinary text sizes; at the
// accessibility sizes it takes the lines it needs, since a line there holds only a word or two
// and two schools of a town would read the same.

import SnowlightCore
import SwiftUI

/// What a tap on a school does.
enum PickTap {
    /// It takes the school: the Pick screen, whose Continue makes the one taken the home school.
    case takes((PickRow) -> Void)
    /// It offers what can be done with the school: the Search tab.
    case offers(PickOffers)
}

/// What the Search tab offers for a school, in the system's own dialog at the row tapped: to
/// make it the home school, or to save it while there is room. For the home school there is
/// nothing to choose, so a tap on it is `makeHome` at once, which opens My School.
struct PickOffers {
    let schools: ChosenSchools
    /// Called with a school to make the home school.
    let makeHome: (PickRow) -> Void
    /// Called with a school to save.
    let save: (PickRow) -> Void
}

/// What is under a search field: nothing, one line, or the schools found.
struct PickResultsList: View {
    let results: PickResults
    /// Whether a school's ring is filled.
    let isOn: (PickRow) -> Bool
    /// What a tap on a row does.
    let tap: PickTap

    var body: some View {
        switch results {
        case .nothing:
            EmptyView()
        case .unseen(let line):
            // Where the line would be drawn: an empty place for VoiceOver to stop at. It takes no
            // room, so the panel on the open iPhone Duo, which is as tall as what it holds, has no
            // empty glass at its foot and keeps its height as the list comes.
            Color.clear
                .frame(height: 0)
                .overlay(alignment: .top) {
                    Color.clear
                        .frame(height: 44)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(line.text)
                }
        case .line(let line):
            ShownLabel(line)
                .typeStyle(.text)
                .foregroundStyle(Color.token(.ink2))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 18)
        case .refused(let line, let open):
            RefusedPlace(line: line, open: open)
                .padding(.top, 18)
        case .found(let heading, let count, let rows):
            VStack(alignment: .leading, spacing: 0) {
                SectionHeading(title: heading, aside: count)
                    .padding(.top, 14)
                    .padding(.bottom, 4)
                ForEach(rows, id: \.school) { row in
                    PickRowButton(row: row, isOn: isOn(row), hasLine: hasLine(row, in: rows), tap: tap)
                }
            }
        }
    }

    /// The hairline above a row: none above the first, and none on either side of a taken one,
    /// whose own ground sets it apart (`.sr.on + .sr::before, .sr.on::before`).
    private func hasLine(_ row: PickRow, in rows: [PickRow]) -> Bool {
        guard let at = rows.firstIndex(where: { one in one.school == row.school }), at > 0 else {
            return false
        }
        return !isOn(row) && !isOn(rows[at - 1])
    }
}

/// The line that says the phone does not let the app know where it is, and the button that opens the
/// app's own page in iOS Settings, where that can be changed (lead R37; no drawing has it). VoiceOver
/// says the line as it comes: it answers the tap before it.
private struct RefusedPlace: View {
    let line: ShownText
    let open: ShownText

    @Environment(\.openURL) private var openURL
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ShownLabel(line)
                .typeStyle(.text)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
            Button {
                if let page = PhoneSettings.page {
                    openURL(page)
                }
            } label: {
                ShownLabel(open)
                    .typeStyle(.subStrong)
                    .foregroundStyle(Color.token(.ink))
                    .padding(.horizontal, 16)
                    .frame(minHeight: 44)
                    .background {
                        Capsule()
                            .fill(Color.panelFill(onGlass: onGlass))
                    }
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onAppear {
            sayAloud(line)
        }
    }
}

/// One row and its tap.
struct PickRowButton: View {
    let row: PickRow
    let isOn: Bool
    let hasLine: Bool
    let tap: PickTap

    /// What can be done with the school is offered now.
    @State private var isOffered = false

    var body: some View {
        switch tap {
        case .takes(let take):
            button {
                take(row)
            }
        case .offers(let offers):
            button {
                if row.school == offers.schools.home {
                    // All it can be already: the tap opens it.
                    offers.makeHome(row)
                } else {
                    isOffered = true
                }
            }
            // On the row and not on the list: from iOS 26 the system shows the dialog at the
            // view it is set on.
            .confirmationDialog(row.whole.text, isPresented: $isOffered, titleVisibility: Visibility.visible) {
                Button {
                    offers.makeHome(row)
                } label: {
                    ShownLabel(SearchModel.asHome)
                }
                if !offers.schools.holds(row.school) && !offers.schools.isFull {
                    Button {
                        offers.save(row)
                    } label: {
                        ShownLabel(SearchModel.asSaved)
                    }
                }
            }
        }
    }

    private func button(_ act: @escaping () -> Void) -> some View {
        Button {
            act()
        } label: {
            PickRowLabel(row: row, isOn: isOn, hasLine: hasLine)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

/// One school: its name, its town, and the ring. The taken one lies on a soft ground that runs
/// 12 points past the column on each side, as drawn.
struct PickRowLabel: View {
    let row: PickRow
    let isOn: Bool
    /// The hairline above the row.
    let hasLine: Bool

    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.onGlass) private var onGlass

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                NameLabel(row.name)
                    .typeStyle(.text)
                    .foregroundStyle(Color.token(.ink))
                    .lineLimit(lines)
                if let place = row.place {
                    ShownLabel(place)
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                        .lineLimit(lines)
                }
            }
            .padding(.vertical, textSize.isAccessibilitySize ? 8 : 0)
            Spacer(minLength: 0)
            PickRing(isOn: isOn)
        }
        .frame(minHeight: 58)
        .background {
            if isOn {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Color.panelFill(onGlass: onGlass))
                    .padding(.horizontal, -12)
            }
        }
        .overlay(alignment: .top) {
            if hasLine {
                Hairline()
            }
        }
        .contentShape(Rectangle())
    }

    /// One line, as drawn; as many as it takes at the accessibility text sizes.
    private var lines: Int? {
        return textSize.isAccessibilitySize ? nil : 1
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
