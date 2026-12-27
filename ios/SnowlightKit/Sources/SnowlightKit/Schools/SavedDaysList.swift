// The saved schools, each with its day at a glance, as approved draft 3 draws them in the Map tab's sheet
// (premium/d3t/map-light.html:28-38, :62-82) and in the open iPhone Duo's panel
// (duo/html/land-map-light.html): the title with how many are saved beside it; a row for each school, 62
// high, its name at 17 points, semibold, and under it at 14 the status's shape, 9 across, and 6 beside it
// the site's line, semibold in the status's ink, with when it was posted after a dot in grey; and "Add a
// school" with how many more there is room for. The same rows, but the home school's, stand at My School's
// foot (lead ruling R39), and in Search while nothing is typed, where the schools last searched have them with
// their towns (Shell/SearchStartList.swift).
//
// At the row's end stands what is outside the school now, its sign and "28°", where that is known, in the middle of
// the row's height; under the day at the accessibility sizes.
//
// How they differ from the drawing: where a crest is
// drawn stands the picture a person added of their own (Picture/), and with none the name begins at the edge; a chance has its pie in the shape's place; and a line
// that is longer than its room, as a late start's, goes on under itself, so no word of a day is ever cut. So
// does a name, on a second line, and at the accessibility sizes on as many as it takes: it ends with the
// campus, by which alone two schools of one name differ.
//
// VoiceOver reads a row as one element: the name, the day, then "28 degrees, Snow in Sampleton". Every word is SnowlightCore's
// (Screens/SavedDays.swift).

import SnowlightCore
import SwiftUI

/// A part of the whole list whose height the Map tab's sheet stands by (SnowlightCore's MapSheetPlace).
enum SavedDaysPart: Hashable {
    case title
    case school(HomeSchool)
    case add
}

/// The rows.
struct SavedDaysList: View {
    let rows: [SavedDayRow]
    /// Called with the school of the row tapped.
    let open: (HomeSchool) -> Void
    /// Called with a row's height each time it changes.
    var measures: (SavedDaysPart, CGFloat) -> Void = { _, _ in }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(rows, id: \.school) { row in
                Button {
                    open(row.school)
                } label: {
                    SavedDayLabel(row: row)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(row.isHome ? .isSelected : [])
                .modifier(MeasuresPart(part: SavedDaysPart.school(row.school), measures: measures))
                .overlay(alignment: .top) {
                    if row.school != rows.first?.school {
                        Hairline()
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Tells the height a part of the list has.
private struct MeasuresPart: ViewModifier {
    let part: SavedDaysPart
    let measures: (SavedDaysPart, CGFloat) -> Void

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGFloat.self) { room in
                room.size.height
            } action: { height in
                measures(part, height)
            }
    }
}

/// One school and its day.
private struct SavedDayLabel: View {
    let row: SavedDayRow

    @Environment(\.dynamicTypeSize) private var textSize
    /// A row's height as drawn, which grows with the text.
    @ScaledMetric(relativeTo: .headline) private var height: CGFloat = CGFloat(MapSheetPlace.row)
    /// The line box of the day's first line, which its mark is centred on.
    @ScaledMetric(relativeTo: .footnote) private var lineBox: CGFloat = CGFloat(Bands.length(Band.bandLine))

    /// A person's own picture of the school.
    @ScaledMetric(relativeTo: .headline) private var picture: CGFloat = 34

    /// The side of the sign of what is outside.
    @ScaledMetric(relativeTo: .headline) private var sign: CGFloat = CGFloat(ClosedBands.rowWeatherSign)

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            SchoolPicture(school: row.school, size: picture, gap: 12)
            content
        }
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: height, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var content: some View {
        if let weather = row.weather {
            if textSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    told
                    outside(weather)
                }
            } else {
                HStack(alignment: .center, spacing: CGFloat(ClosedBands.weatherRoom)) {
                    told
                        .frame(maxWidth: .infinity, alignment: .leading)
                    outside(weather)
                        .fixedSize()
                }
            }
        } else {
            told
        }
    }

    /// The sign of what is outside now, and its degrees.
    private func outside(_ weather: MySchoolModel.Weather) -> some View {
        HStack(alignment: .center, spacing: CGFloat(ClosedBands.rowWeatherSignGap)) {
            weather.symbol.image
                .resizable()
                .scaledToFit()
                .frame(width: weather.signWidth(sign), height: sign)
                .accessibilityHidden(true)
            ShownLabel(weather.value)
                .typeStyle(.textStrong)
                .accessibilityLabel(weather.said.text)
        }
        .foregroundStyle(Color.token(.ink))
    }

    /// The name, and the day under it.
    private var told: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let name = row.name {
                // One line, as drawn, where it fits; the whole name at the accessibility text sizes. Nothing stands
                // beside it, for the home school neither: it is the first.
                ShownLabel(name)
                    .typeStyle(.textStrong)
                    .lineLimit(textSize.isAccessibilitySize ? nil : 2)
                    .foregroundStyle(Color.token(.ink))
            }
            day
        }
    }

    @ViewBuilder private var day: some View {
        switch row.day {
        case .posted(let status, let line, let rest):
            HStack(alignment: .top, spacing: CGFloat(Bands.length(Band.bandGap))) {
                StatusShape(status: status, side: CGFloat(Bands.length(Band.bandMark)))
                    .frame(height: lineBox)
                words(line, rest, ink: status.inkToken)
            }
        case .chance(let fraction, let line, let rest):
            HStack(alignment: .top, spacing: CGFloat(Bands.length(Band.bandGap))) {
                ChancePie(fraction: fraction)
                    .frame(width: CGFloat(Bands.length(Band.keyMark)), height: CGFloat(Bands.length(Band.keyMark)))
                    .frame(height: lineBox)
                words(line, rest, ink: Token.ink)
            }
        case .line(let line):
            ShownLabel(line)
                .typeStyle(.sub)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
        case .none:
            EmptyView()
        }
    }

    /// The line, and what is said of it after its dot, as two runs of one text.
    private func words(_ line: ShownText, _ rest: ShownText?, ink: Token) -> some View {
        var said: Text = line.text
        if let more = rest {
            said = said + more.text.fontWeight(.regular).foregroundStyle(Color.token(.ink2))
        }
        return said
            .typeStyle(.dayBand)
            .foregroundStyle(Color.token(ink))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The title over the rows, and how many are saved beside it, or under it where the text is too large.
struct SavedDaysTitle: View {
    let days: SavedDays

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                title
                Spacer(minLength: 12)
                count
            }
            VStack(alignment: .leading, spacing: 0) {
                title
                count
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
        .padding(.bottom, 4)
    }

    private var title: some View {
        ShownLabel(days.heading)
            .typeStyle(.titlePage)
            .foregroundStyle(Color.token(.ink))
            .accessibilityAddTraits(.isHeader)
    }

    private var count: some View {
        ShownLabel(days.aside)
            .typeStyle(.meta)
            .foregroundStyle(Color.token(.ink2))
    }
}

/// The whole of it: the title, the rows and "Add a school", without the margins of what holds it.
struct SavedDaysColumn: View {
    let days: SavedDays
    let open: (HomeSchool) -> Void
    let add: () -> Void
    /// Called with the height of a part of it each time that changes.
    var measures: (SavedDaysPart, CGFloat) -> Void = { _, _ in }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SavedDaysTitle(days: days)
                .modifier(MeasuresPart(part: SavedDaysPart.title, measures: measures))
            SavedDaysList(rows: days.rows, open: open, measures: measures)
            if let title = days.add {
                AddSchoolRow(title: title, left: days.left, height: CGFloat(MapSheetPlace.row), add: add)
                    .modifier(MeasuresPart(part: SavedDaysPart.add, measures: measures))
            }
        }
    }
}

/// The other saved schools and their days, for My School's foot: nothing with no other one saved, and
/// nothing on the page of another school, which is handed no list (`schoolPages`).
struct OtherSchoolDays: View {
    /// Whether only the schools whose day is told are listed: under the line that the data cannot be reached.
    var toldAlone: Bool = false

    @Environment(\.schoolPages) private var pages

    var body: some View {
        if let pages = pages {
            OtherSchoolRows(days: pages.days, toldAlone: toldAlone, open: pages.open)
        }
    }
}

private struct OtherSchoolRows: View {
    @ObservedObject var days: SchoolDays
    let toldAlone: Bool
    let open: (HomeSchool) -> Void

    var body: some View {
        if let saved = days.days, !rows(of: saved).isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                SectionHeading(title: saved.heading, aside: nil)
                    .padding(.top, 20)
                    .padding(.bottom, 2)
                SavedDaysList(rows: rows(of: saved), open: open)
            }
        }
    }

    private func rows(of saved: SavedDays) -> [SavedDayRow] {
        toldAlone ? saved.othersTold : saved.others
    }
}
