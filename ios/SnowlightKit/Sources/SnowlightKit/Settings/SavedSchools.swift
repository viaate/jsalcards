// Settings' Saved schools, as approved draft 3 draws the section (settings-light.html): the
// heading with how many are saved beside it, a row for each school with the home school first,
// marked with the app's own school glyph, and "Add a school" with how many more there is room
// for. The draft's school logos are left out: the app holds none.
//
// The rows are the system's own list, so that they move and go as in every other app: held and
// dragged, a school changes its place, and the first is the home school; swiped, it offers the
// system's own Delete. A tap makes a school the home school, for a hand or a VoiceOver user that
// cannot drag. "Add a school" opens the search tab. A school the site's directory no longer has keeps
// its place and says so; a tap has it looked for again, and a tap on the home school after it puts
// that one first.
//
// On the open iPhone Duo the Map tab shows the same section in a short panel over the map
// (duo/html/land-map-light.html), its heading then the panel's own title. The drawing's status and
// weather of each school are left out there: the app reads the home school's day alone.

import SnowlightCore
import SwiftUI

/// What the section's rows ask for.
struct SavedSchoolsActions {
    let makeHome: (HomeSchool) -> Void
    let remove: (HomeSchool) -> Void
    let move: (IndexSet, Int) -> Void
    /// "Add a school".
    let add: () -> Void
}

struct SavedSchoolsList: View {
    let section: SavedSchoolsSection
    let actions: SavedSchoolsActions
    /// True where the section is a panel of its own: its heading is then the panel's title.
    var asPage: Bool = false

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
                        // The home school too: it may stand after one that is no longer listed.
                        actions.makeHome(row.school)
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
                addRow(title)
                    .padding(.horizontal, 20)
            }
        }
    }

    @ViewBuilder private var heading: some View {
        if asPage {
            // On one line, as drawn; the count goes under the title where the text is too large for it.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    pageTitle
                    Spacer(minLength: 12)
                    pageCount
                }
                VStack(alignment: .leading, spacing: 0) {
                    pageTitle
                    pageCount
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 20)
            .padding(.top, CGFloat(Bands.length(Band.contentTop)))
            .padding(.bottom, 8)
        } else {
            SectionHeading(title: section.heading, aside: section.aside)
                .padding(.horizontal, 20)
                .padding(.top, 13)
                .padding(.bottom, 2)
        }
    }

    private var pageTitle: some View {
        ShownLabel(section.heading)
            .typeStyle(.titlePage)
            .foregroundStyle(Color.token(.ink))
            .accessibilityAddTraits(.isHeader)
    }

    private var pageCount: some View {
        ShownLabel(section.aside)
            .typeStyle(.meta)
            .foregroundStyle(Color.token(.ink2))
    }

    private func addRow(_ title: ShownText) -> some View {
        Button {
            actions.add()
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
                    if let left = section.left {
                        ShownLabel(left)
                            .typeStyle(.meta)
                            .foregroundStyle(Color.token(.ink3))
                    }
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: 52)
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
