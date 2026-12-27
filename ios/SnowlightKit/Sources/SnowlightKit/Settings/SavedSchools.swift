// Settings' Saved schools, as approved draft 3 draws the section (settings-light.html): the
// heading with how many are saved beside it, a row for each school with the home school first,
// marked with the app's own school glyph, and "Add a school" with how many more there is room
// for. The draft's school logos are left out: the app holds none.
//
// The rows are the system's own list, so that they move and go as in every other app: held and
// dragged, a school changes its place, and the first is the home school; swiped, it offers the
// system's own Delete. A tap opens the school's page (Schools/SchoolPageSheet.swift), or My School for
// the home school, and changes no school (lead ruling R39); the page has the button that makes it the home
// school, for a hand or a VoiceOver user that cannot drag. "Add a school" opens the search tab. A school
// the site's directory no longer has keeps its place and says so; a tap has it looked for again.
//
// The schools' days are not here, as the drawing has none: the Map tab's sheet lists the same schools with
// them (Schools/SavedDaysList.swift).

import SnowlightCore
import SwiftUI

/// What the section's rows ask for.
struct SavedSchoolsActions {
    /// Opens a school's page, or My School for the home school.
    let open: (HomeSchool) -> Void
    let remove: (HomeSchool) -> Void
    let move: (IndexSet, Int) -> Void
    /// "Add a school".
    let add: () -> Void
    /// "Pick your school", with none picked yet.
    let pick: () -> Void
}

struct SavedSchoolsList: View {
    let section: SavedSchoolsSection
    let actions: SavedSchoolsActions

    @Environment(\.onGlass) private var onGlass

    /// A row's height at the standard text size, as drawn; it grows with the text.
    @ScaledMetric(relativeTo: .headline) private var drawnHeight: CGFloat = 58
    @Environment(\.dynamicTypeSize) private var textSize

    /// How tall each school's words are, as the accessibility text sizes lay them out.
    @State private var words: [HomeSchool: CGFloat] = [:]

    /// A row's height now: as drawn, or at the accessibility text sizes, where the name and the line under
    /// it take all the lines they need (SavedSchoolLabel), what they take and 8 over and under them. The list
    /// does not scroll, so its own height is the sum. Half as high again until they are laid out.
    private func height(of row: SavedSchoolRow) -> CGFloat {
        guard textSize.isAccessibilitySize else {
            return drawnHeight
        }
        return max(drawnHeight, words[row.school].map { tall in tall + 16 } ?? drawnHeight * 1.5)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading
            List {
                ForEach(section.rows, id: \.school) { row in
                    HStack(alignment: .center, spacing: 0) {
                        RowPicture(school: row.school)
                        Button {
                            actions.open(row.school)
                        } label: {
                            SavedSchoolLabel(row: row)
                                .onGeometryChange(for: CGFloat.self) { room in
                                    room.size.height
                                } action: { tall in
                                    words[row.school] = tall
                                }
                                .frame(height: height(of: row))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(row.isHome ? .isSelected : [])
                        PicturePicker(school: row.school)
                        SymbolName.grip.image
                            .font(.system(size: 14, weight: .regular))
                            .foregroundStyle(Color.token(.ring))
                            .accessibilityHidden(true)
                    }
                    .overlay(alignment: .top) {
                        if row.school != section.rows.first?.school {
                            Hairline()
                        }
                    }
                    .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                    .listRowSeparator(Visibility.hidden)
                    .listRowBackground(onGlass ? Color.clear : Color.token(.page))
                }
                .onMove { places, target in
                    actions.move(places, target)
                }
                .onDelete { places in
                    // Read before the first goes: the places are the list's as it is shown.
                    let gone: [HomeSchool] = places.map { place in section.rows[place].school }
                    for school in gone {
                        actions.remove(school)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(Visibility.hidden)
            .scrollDisabled(true)
            .environment(\.defaultMinListRowHeight, 1)
            .frame(height: section.rows.reduce(CGFloat(0)) { sum, row in sum + height(of: row) })
            if let title = section.add {
                AddSchoolRow(title: title, left: section.left, height: 52, add: actions.add)
                    .padding(.horizontal, 20)
            }
        }
    }

    private var heading: some View {
        SectionHeading(title: section.heading, aside: section.aside)
            .padding(.horizontal, 20)
            .padding(.top, 13)
            .padding(.bottom, 2)
    }
}

/// "Add a school" and how many more there is room for, under a list of the saved schools; and "Pick your school"
/// in Settings while none is picked.
struct AddSchoolRow: View {
    let title: ShownText
    let left: ShownText?
    /// The row's least height, as its list's drawing has it.
    let height: CGFloat
    /// Whether it stands under other rows, which its line parts it from.
    var isUnderRows: Bool = true
    let add: () -> Void

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        Button {
            add()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                SymbolName.plus.image
                    .font(.system(size: 14, weight: .semibold))
                    .frame(width: 34, height: 34)
                    .background {
                        Circle()
                            .fill(Color.panelFill(onGlass: onGlass))
                    }
                    .accessibilityHidden(true)
                // Side by side, as drawn; how many are left goes under at the accessibility sizes.
                WordsAndValue(alignment: VerticalAlignment.center) {
                    ShownLabel(title)
                        .typeStyle(.textStrong)
                } value: {
                    if let left = left {
                        ShownLabel(left)
                            .typeStyle(.meta)
                            .foregroundStyle(Color.token(.ink3))
                    }
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: height)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .top) {
            if isUnderRows {
                Hairline()
            }
        }
    }
}

/// One saved school: its name, the home school's glyph beside it, its line and its grip.
struct SavedSchoolLabel: View {
    let row: SavedSchoolRow

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 6) {
                    if let name = row.name {
                        // One line, as drawn; all of it at the accessibility text sizes, whose rows
                        // are as high as it is, as the line under it.
                        ShownLabel(name)
                            .typeStyle(.textStrong)
                            .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if row.isHome {
                        GlyphName.schoolFill.decorative
                            .resizable()
                            .scaledToFit()
                            .frame(width: 16, height: 16)
                    }
                }
                .foregroundStyle(Color.token(.ink))
                if let line = row.line {
                    ShownLabel(line)
                        .typeStyle(.sub)
                        .foregroundStyle(Color.token(.ink2))
                        .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .contentShape(Rectangle())
    }
}
