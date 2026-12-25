// For the proof alone: every face of the live card at four text sizes, drawn by the app's own view at the size the
// bubble asks for; the picture that is sent; low bubbles; how the light moves, once through; a card put away half way to a closing
// and put back; how long the first picture takes, and what ten cards of ten schools cost.

@testable import SnowlightCore
import SwiftUI
import UIKit

private let eastern = "America/New_York"
private let maple = "Maple Street School"
private let long = "Northeast Metropolitan Academy of Science and Technology No. 4"

private func at(_ instant: String) -> Int64 { parseInstant(instant)! }

private func teller(_ now: String, _ name: String? = maple, day: String = "2027-01-12") -> CardTeller {
    CardTeller(link: CardLink(school: HomeSchool(id: "000000000002"), day: day)!, name: name.map { ShownText($0) }, viewer: eastern, zone: eastern, now: at(now), online: true)
}

private func card(_ hill: CardHill) -> LiveCard {
    LiveCard(school: nil, says: .loading, foot: nil, hill: hill, spoken: ShownText("Snowlight"), isOver: false, nextChange: nil, memory: nil)
}

private func chance(_ value: Double, _ name: String? = maple) -> LiveCard {
    card(teller("2027-01-11T22:03:00Z", name).hill(CardWord(kind: .chance(value), made: at("2027-01-11T22:02:00Z"))))
}

private func row(_ status: ClosingStatus, shift: Int? = nil, clock: Int? = nil) -> CardWord.Kind {
    .posted(StatusRow(status: status, reason: nil, announcedAt: at("2027-01-12T10:42:00Z"), shiftMinutes: shift, clockMinute: clock, manual: false, details: []))
}

private func today(_ kind: CardWord.Kind, _ name: String? = maple) -> LiveCard {
    card(teller("2027-01-12T10:50:00Z", name).hill(CardWord(kind: kind, made: at("2027-01-12T10:49:00Z"))))
}

private let eve = CardWord(kind: .posted(StatusRow(status: .closed, reason: nil, announcedAt: at("2027-01-12T01:30:00Z"), shiftMinutes: nil, clockMinute: nil, manual: false, details: [])), made: at("2027-01-12T01:54:00Z"))
private let seen = CardMemory(word: CardWord(kind: .chance(0.64), made: at("2027-01-11T23:12:00Z")), name: nil, campus: nil, zone: eastern)
private let shut = CardMemory(word: CardWord(kind: row(.closed), made: at("2027-01-12T10:49:00Z")), name: nil, campus: nil, zone: eastern)

private let faces: [(String, LiveCard)] = [
    ("01-41", chance(0.41)), ("02-82", chance(0.82)), ("03-closed-today", today(row(.closed))),
    ("04-closed-tomorrow", card(teller("2027-01-12T01:55:00Z").hill(eve))),
    ("05-below-1", chance(0.002)), ("06-9", chance(0.09)), ("07-above-99", chance(0.998)),
    ("08-delayed-time", today(row(.delayed, shift: 120, clock: 600))), ("09-delayed", today(row(.delayed, shift: 120))),
    ("10-remote", today(row(.remote))), ("11-early", today(row(.earlyDismissal, clock: 750))),
    ("12-not-posted", today(.nothing)),
    ("13-waiting", card(teller("2027-01-08T22:00:00Z").hill(CardWord(kind: .waiting, made: at("2027-01-08T21:59:00Z"))))),
    ("14-weekend", card(teller("2027-01-15T22:00:00Z", day: "2027-01-16").hill(CardWord(kind: .nothing, made: at("2027-01-15T21:59:00Z"))))),
    ("15-break", card(teller("2026-12-28T22:00:00Z", day: "2026-12-29").hill(CardWord(kind: .nothing, made: at("2026-12-28T21:59:00Z"))))),
    ("16-no-update", teller("2027-01-12T01:40:00Z").last(seen, isWaiting: false)), ("17-no-data", teller("2027-01-12T01:40:00Z").last(nil, isWaiting: false)),
    ("18-loading", teller("2027-01-12T01:40:00Z").last(nil, isWaiting: true)), ("19-closed-old", teller("2027-01-12T16:00:00Z").last(shut, isWaiting: false)),
    ("20-over-closed", teller("2027-01-14T16:00:00Z").over(shut)), ("21-over-chance", teller("2027-01-14T16:00:00Z").over(seen)), ("22-over", teller("2027-01-14T16:00:00Z").over(nil)),
    ("23-not-opened-yet", LiveCard.untold), ("24-unreadable", LiveCard.unreadable),
    ("25-long-name", chance(0.41, long)), ("26-long-name-closed", today(row(.closed), long)), ("27-campus", today(row(.earlyDismissal, clock: 750), maple + " · North Campus")),
    ("28-sent-chance", teller("2027-01-11T22:03:00Z").still(CardWord(kind: .chance(0.41), made: at("2027-01-11T22:02:00Z")), when: ShownText("As of 5:02 PM"), isPosted: false)),
    ("29-sent-delayed", teller("2027-01-12T10:50:00Z").still(CardWord(kind: row(.delayed, shift: 120, clock: 600), made: at("2027-01-12T10:49:00Z")), when: ShownText("Posted 5:42 AM"), isPosted: true)),
    ("30-sent-closed", teller("2027-01-12T10:50:00Z").still(CardWord(kind: row(.closed), made: at("2027-01-12T10:49:00Z")), when: ShownText("Posted 5:42 AM"), isPosted: true)),
]

private let sizes: [(String, DynamicTypeSize, UIContentSizeCategory)] = [
    ("1-standard", .large, .large), ("2-xxxl", .xxxLarge, .extraExtraExtraLarge),
    ("3-ax2", .accessibility2, .accessibilityLarge), ("4-ax5", .accessibility5, .accessibilityExtraExtraExtraLarge),
]

@MainActor
private final class Held: ObservableObject {
    @Published var card = chance(0.41)
}

private struct HeldCard: View {
    @ObservedObject var held: Held
    var body: some View { LiveCardView(card: held.card).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)) }
}

/// How even the screen's own pace is while the light moves.
@MainActor
private final class Pace: NSObject {
    private var link: CADisplayLink?
    private var last: CFTimeInterval = 0
    private(set) var gaps: [Double] = []

    func start() {
        link = CADisplayLink(target: self, selector: #selector(tick))
        link?.add(to: .main, forMode: .common)
    }

    @objc private func tick(_ link: CADisplayLink) {
        if last > 0 { gaps.append((link.timestamp - last) * 1000) }
        last = link.timestamp
    }

    func end() -> String {
        link?.invalidate()
        let all = gaps.sorted()
        guard !all.isEmpty else { return "nothing" }
        return String(format: "%d frames, middle %.1f ms, 95th %.1f ms, most %.1f ms", all.count, all[all.count / 2], all[all.count * 95 / 100], all[all.count - 1])
    }
}

@MainActor
private enum Gallery {
    static let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    static var lines: [String] = []

    static func say(_ line: String) {
        lines.append(line)
        try? lines.joined(separator: "\n").write(to: folder.appending(component: "told.txt"), atomically: true, encoding: .utf8)
    }

    static func picture(_ view: UIView, now: Bool = false) -> UIImage {
        UIGraphicsImageRenderer(bounds: view.bounds).image { _ in
            view.drawHierarchy(in: view.bounds, afterScreenUpdates: !now)
        }
    }

    static func keep(_ image: UIImage, _ name: String) {
        try? image.pngData()?.write(to: folder.appending(component: name + ".png"))
    }

    static func ask(_ path: String) async {
        _ = try? await URLSession.shared.data(from: URL(string: "http://127.0.0.1:8123/" + path)!)
    }

    static func weight() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        _ = withUnsafeMutablePointer(to: &info) { at in
            at.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(task_self_trap(), task_flavor_t(TASK_VM_INFO), $0, &count) }
        }
        return Double(info.phys_footprint) / 1_048_576
    }

    static func host(_ view: some View, _ size: CGSize, in root: UIViewController) -> UIView {
        let host = UIHostingController(rootView: view)
        host.safeAreaRegions = []
        host.view.backgroundColor = .clear
        host.view.frame = CGRect(origin: CGPoint(x: 24, y: 120), size: size)
        root.addChild(host)
        root.view.addSubview(host.view)
        host.didMove(toParent: root)
        return host.view
    }

    static func run(in window: UIWindow) async {
        let root = window.rootViewController!
        say(String(format: "before any card: %.0f MB", weight()))
        for turn in 1 ... 3 {
            let start = CACurrentMediaTime()
            let view = host(LiveCardView(card: chance(0.41)), CGSize(width: 240, height: 262), in: root)
            view.layoutIfNeeded()
            _ = picture(view)
            say(String(format: "first picture %d: %.0f ms, %.0f MB", turn, (CACurrentMediaTime() - start) * 1000, weight()))
            view.removeFromSuperview()
        }
        for (name, size, category) in sizes {
            let grown = UIFontMetrics(forTextStyle: .subheadline).scaledValue(for: 100, compatibleWith: UITraitCollection(preferredContentSizeCategory: category)) / 100
            for (kind, card) in faces {
                let own = LiveCardView.size(in: 330, grown: grown, hasRows: card.hill.isTwoRows)
                if kind == faces[0].0 { say("size \(name): grown \(grown), \(own.width) by \(own.height)") }
                let view = host(LiveCardView(card: card, isPicture: kind.contains("sent")).dynamicTypeSize(size), own, in: root)
                try? await Task.sleep(for: .milliseconds(60))
                keep(picture(view), "face-\(name)-\(kind)")
                view.removeFromSuperview()
            }
        }
        // The largest text in a bubble whose height is from the standard one, and a bubble of the card before this one.
        for (name, size, high) in [("largest", DynamicTypeSize.accessibility5, 262.0), ("before", .large, 252), ("before-largest", .accessibility5, 252)] {
            for (kind, card) in faces where ["01-41", "07-above-99", "08-delayed-time", "16-no-update", "23-not-opened-yet", "26-long-name-closed"].contains(kind) {
                let view = host(LiveCardView(card: card).dynamicTypeSize(size), CGSize(width: 240, height: high), in: root)
                try? await Task.sleep(for: .milliseconds(60))
                keep(picture(view), "low-\(name)-\(kind)")
                view.removeFromSuperview()
            }
        }
        await stuck(root)
        await many()
        say("DONE")
    }

    /// 41, 64, 91, closed, and the closing taken back, as one goes through them with the chat open.
    static func film(in window: UIWindow) async {
        let root = window.rootViewController!
        root.view.backgroundColor = .white
        let held = Held()
        let view = host(HeldCard(held: held), CGSize(width: 240, height: 262), in: root)
        view.center = CGPoint(x: root.view.bounds.midX, y: root.view.bounds.midY)
        try? await Task.sleep(for: .seconds(3))
        say(String(format: "film begins %.3f", Date().timeIntervalSince1970))
        for (name, next) in [("64", chance(0.64)), ("91", chance(0.91)), ("closed", today(row(.closed))), ("41", chance(0.41)), ("9", chance(0.09)), ("no-update", teller("2027-01-12T01:40:00Z").last(seen, isWaiting: false)), ("closed-2", today(row(.closed)))] {
            let pace = Pace()
            pace.start()
            say(String(format: "to %@ at %.3f", name, Date().timeIntervalSince1970))
            held.card = next
            try? await Task.sleep(for: .milliseconds(3800))
            say("pace to \(name): " + pace.end())
            try? await Task.sleep(for: .milliseconds(900))
        }
        say("FILMED")
    }

    /// A card leaves the screen half way to a closing, and comes back.
    static func stuck(_ root: UIViewController) async {
        let held = Held()
        let view = host(HeldCard(held: held), CGSize(width: 240, height: 262), in: root)
        try? await Task.sleep(for: .seconds(1))
        held.card = today(row(.closed))
        try? await Task.sleep(for: .milliseconds(900))
        keep(picture(view, now: true), "stuck-1-half-way")
        view.removeFromSuperview()
        try? await Task.sleep(for: .seconds(3))
        root.view.addSubview(view)
        try? await Task.sleep(for: .seconds(1))
        keep(picture(view), "stuck-2-back")
        // And it still moves after that; and two changes at once end at the last.
        held.card = chance(0.41)
        try? await Task.sleep(for: .milliseconds(300))
        held.card = chance(0.91)
        try? await Task.sleep(for: .seconds(8))
        keep(picture(view), "stuck-3-at-91")
        view.removeFromSuperview()
    }

    static func many() async {
        let day = CardDay.tomorrow
        func link(_ at: Int) -> URL { URL(string: "https://snowlightmap.com/?school=" + String(format: "%012d", at) + "&card=1&day=" + day)! }
        for (name, count) in [("one", 1), ("ten", 10), ("ten-big", 10)] {
            if name == "ten-big" { await ask("big") }
            await ask("mark/start-\(name)")
            let stores = (0 ..< count).map { CardStore(address: link($0 + 2)) }
            stores.forEach { $0.start() }
            var most = 0.0
            for _ in 0 ..< 40 {
                try? await Task.sleep(for: .milliseconds(250))
                most = max(most, weight())
            }
            let told = stores.filter { if case .chance = $0.card.says { return $0.card.school != nil } else { return false } }.count
            say(String(format: "cards \(name): %d of %d say their school's chance, most %.0f MB, then %.0f MB", told, count, most, weight()))
            stores.forEach { $0.stop() }
            await ask("mark/end-\(name)")
        }
        await ask("small")
    }
}

private enum CardDay {
    static var tomorrow: String {
        let form = DateFormatter()
        form.locale = Locale(identifier: "en_US_POSIX")
        form.timeZone = TimeZone(identifier: "America/New_York")
        form.dateFormat = "yyyy-MM-dd"
        return form.string(from: Date().addingTimeInterval(86_400))
    }
}

@main
final class GalleryApp: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = UIViewController()
        window.rootViewController?.view.backgroundColor = .systemGray3
        window.makeKeyAndVisible()
        self.window = window
        Task {
            if CommandLine.arguments.contains("film") {
                await Gallery.film(in: window)
            } else {
                await Gallery.run(in: window)
            }
        }
        return true
    }
}
