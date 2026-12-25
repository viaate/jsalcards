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
}

struct SavedSchoolsList: View {
    let section: SavedSchoolsSection
    let actions: SavedSchoolsActions

    @Environment(\.onGlass) private var onGlass

    /// A row's height at the standard text size, as drawn; it grows with the text.
    @ScaledMetric(relativeTo: .headline) private var drawnHeight: CGFloat = 58
    @Environment(\.dynamicTypeSize) private var textSize

    /// A row's height now: half as high again at the accessibility text sizes, where the name and
    /// the line under it take two lines each (SavedSchoolLabel).
    private var rowHeight: CGFloat {
        textSize.isAccessibilitySize ? drawnHeight * 1.5 : drawnHeight
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            heading
            List {
                ForEach(section.rows, id: \.school) { row in
                    Button {
                        actions.open(row.school)
                    } label: {
                        SavedSchoolLabel(row: row)
                            .frame(height: rowHeight)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(row.isHome ? .isSelected : [])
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
            .frame(height: rowHeight * CGFloat(section.rows.count))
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

/// "Add a school" and how many more there is room for, under a list of the saved schools.
struct AddSchoolRow: View {
    let title: ShownText
    let left: ShownText?
    /// The row's least height, as its list's drawing has it.
    let height: CGFloat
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
            Hairline()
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
                        // One line, as drawn; two at the accessibility text sizes, whose rows
                        // have the height for them, as the line under it.
                        ShownLabel(name)
                            .typeStyle(.textStrong)
                            .lineLimit(textSize.isAccessibilitySize ? 2 : 1)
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
                        .lineLimit(textSize.isAccessibilitySize ? 2 : 1)
                }
            }
            Spacer(minLength: 0)
            SymbolName.grip.image
                .font(.system(size: 14, weight: .regular))
                .foregroundStyle(Color.token(.ring))
                .accessibilityHidden(true)
        }
        .contentShape(Rectangle())
    }
}
