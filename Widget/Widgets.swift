// The same views as real widgets, in Apple's own families. The numbers are made up. It also writes down
// the size the system gives each family on this phone.
import OSLog
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date: Date; let face: Face }

struct Provider: TimelineProvider {
    let log = Logger(subsystem: "snowlight.mock", category: "sizes")
    func say(_ what: String, _ c: Context) {
        log.notice("WIDGETSIZE \(what, privacy: .public) \(String(describing: c.family), privacy: .public) \(c.displaySize.width, privacy: .public)x\(c.displaySize.height, privacy: .public)")
    }
    func placeholder(in context: Context) -> Entry { say("placeholder", context); return Entry(date: .now, face: Face.named("s41")) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { say("snapshot", context); completion(Entry(date: .now, face: Face.named("s41"))) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        say("timeline", context)
        completion(Timeline(entries: [Entry(date: .now, face: Face.named("s41"))], policy: .never))
    }
}

struct Shown: View {
    @Environment(\.widgetFamily) var family
    let way: HomeWay
    let entry: Entry
    var body: some View {
        switch family {
        case .accessoryCircular: RoundLock(face: entry.face).containerBackground(.clear, for: .widget)
        case .accessoryRectangular: WideLock(face: entry.face).containerBackground(.clear, for: .widget)
        case .accessoryInline: LineLock(face: entry.face).containerBackground(.clear, for: .widget)
        default:
            HomeInside(way: way, wide: family == .systemMedium, face: entry.face)
                .containerBackground(for: .widget) { HomeGround(way: way, wide: family == .systemMedium, face: entry.face) }
        }
    }
}

struct RingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.ring", provider: Provider()) { Shown(way: .ring, entry: $0) }
            .configurationDisplayName("Snow day ring").description("Mock-up with made-up numbers.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
struct ColorWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.color", provider: Provider()) { Shown(way: .color, entry: $0) }
            .configurationDisplayName("Snow day color").description("Mock-up with made-up numbers.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
struct MapWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mock.map", provider: Provider()) { Shown(way: .map, entry: $0) }
            .configurationDisplayName("Snow day map").description("Mock-up with made-up numbers.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct Mocks: WidgetBundle {
    init() { Look.inWidget = true }
    var body: some Widget { RingWidget(); ColorWidget(); MapWidget() }
}

enum Facts { static func add(_ s: String) {} }
