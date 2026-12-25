// The same views as real widgets, in Apple's own families. The numbers are made up. They also write down
// the size the system gives each family on this phone, and what they were told to show.
import OSLog
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date: Date; let way: HomeWay; let state: String }

struct Provider: TimelineProvider {
    let log = Logger(subsystem: "snowlight.mock", category: "sizes")
    func now(_ what: String, _ c: Context) -> Entry {
        let t = Told.read()
        log.notice("WIDGETSIZE \(what, privacy: .public) \(String(describing: c.family), privacy: .public) \(c.displaySize.width, privacy: .public)x\(c.displaySize.height, privacy: .public) shows \(t.from, privacy: .public)")
        return Entry(date: .now, way: t.way, state: t.state)
    }
    func placeholder(in context: Context) -> Entry { now("placeholder", context) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(now("snapshot", context)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [now("timeline", context)], policy: .never))
    }
}

struct LockShown: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        if family == .accessoryCircular {
            RoundLock(face: Face.named(entry.state)).containerBackground(.clear, for: .widget)
        } else {
            WideLock(face: Face.named(entry.state)).containerBackground(.clear, for: .widget)
        }
    }
}

struct HomeShown: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        let size = NightSize(family)
        HomeInside(way: entry.way, size: size, state: entry.state)
            .accessibilityIdentifier("told-\(entry.way.rawValue)-\(entry.state)")
            .containerBackground(for: .widget) { HomeGround(way: entry.way, state: entry.state) }
    }
}

struct LockSnowDay: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.lock", provider: Provider()) { LockShown(entry: $0) }
            .configurationDisplayName("Snow day").description("Mock-up with made-up numbers.")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

struct HomeSnowDay: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.home", provider: Provider()) { HomeShown(entry: $0) }
            // The gallery's own line is where everyone who adds the widget reads whose map it is.
            .configurationDisplayName("Your school").description("The chance of no school, and the closing when it is posted. Map © OpenStreetMap contributors.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
            .contentMarginsDisabled()
    }
}

@main
struct Mocks: WidgetBundle {
    init() { Look.inWidget = true }
    var body: some Widget {
        HomeSnowDay()
        LockSnowDay()
    }
}
