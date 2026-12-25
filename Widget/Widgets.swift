// The same views as a real widget, in Apple's own families. The numbers are made up. It also writes down
// the size the system gives each family on this phone, and what it was told to show.
import OSLog
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date: Date; let way: HomeWay; let face: Face }

struct Provider: TimelineProvider {
    let log = Logger(subsystem: "snowlight.mock", category: "sizes")
    func now(_ what: String, _ c: Context) -> Entry {
        let t = Told.read()
        log.notice("WIDGETSIZE \(what, privacy: .public) \(String(describing: c.family), privacy: .public) \(c.displaySize.width, privacy: .public)x\(c.displaySize.height, privacy: .public) shows \(t.from, privacy: .public)")
        return Entry(date: .now, way: t.way, face: t.face)
    }
    func placeholder(in context: Context) -> Entry { now("placeholder", context) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(now("snapshot", context)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [now("timeline", context)], policy: .never))
    }
}

struct Shown: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        switch family {
        case .accessoryCircular: RoundLock(face: entry.face).containerBackground(.clear, for: .widget)
        case .accessoryRectangular: WideLock(face: entry.face).containerBackground(.clear, for: .widget)
        default:
            HomeInside(way: entry.way, wide: family == .systemMedium, face: entry.face)
                .containerBackground(for: .widget) { HomeGround(way: entry.way, face: entry.face) }
        }
    }
}

struct SnowDay: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.ring", provider: Provider()) { Shown(entry: $0) }
            .configurationDisplayName("Snow day").description("Mock-up with made-up numbers.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

@main
struct Mocks: WidgetBundle {
    init() { Look.inWidget = true }
    var body: some Widget { SnowDay() }
}
