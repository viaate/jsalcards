// For the proof alone: every face of the live card at four text sizes, drawn by the app's own view at the size the
// bubble asks for; a card put away half way to a closing and put back; and what ten cards of ten schools cost.

@testable import SnowlightCore
import SwiftUI
import UIKit

private func text(_ words: String) -> ShownText { ShownText(words) }

private func face(_ says: LiveCard.Says, _ foot: String?, _ school: String? = "Maple Street School") -> LiveCard {
    LiveCard(school: school.map(text), says: says, foot: foot.map(text), spoken: text("Snowlight"), isOver: false, nextChange: nil, memory: nil)
}

private func chance(_ number: String, _ part: Double, old: Bool = false) -> LiveCard.Says {
    .chance(LiveCard.Chance(number: text(number), percent: text("%"), meaning: text("Chance of no school Tuesday"), fraction: part, isOld: old))
}

private func posted(_ status: StatusKey, _ word: String, _ fact: String? = nil) -> LiveCard.Says {
    .posted(LiveCard.Posted(status: status, word: text(word), fact: fact.map(text), day: text("Tuesday, January 12"), posted: text("Posted 5:42 AM")))
}

private let long = "Northeast Metropolitan Academy of Science and Technology No. 4"

private let faces: [(String, LiveCard)] = [
    ("chance", face(chance("41", 0.41), "Live · 5:02 PM")),
    ("chance-old", face(chance("41", 0.41, old: true), "Offline · Updated 5:02 PM")),
    ("chance-most", face(chance(">99", 0.999), "Live · 5:02 PM")),
    ("closed", face(posted(.closed, "Closed"), "Live · 5:50 AM")),
    ("delayed", face(posted(.delayed, "Delayed start", "2-hour delay · Starts at 10:00 AM"), "Live · 5:50 AM")),
    ("remote", face(posted(.remote, "Remote learning"), "Live · 5:50 AM")),
    ("early", face(posted(.earlyDismissal, "Early dismissal", "Dismissal at 12:30 PM"), "Live · 5:50 AM")),
    ("nothing", face(.plain(text("No closing or delay on file"), about: text("Tuesday, January 12")), "Live · 5:02 PM")),
    ("untold", LiveCard.untold),
    ("unreadable", LiveCard.unreadable),
    ("long-name", face(chance("41", 0.41), "Live · 5:02 PM", long)),
    ("campus", face(posted(.earlyDismissal, "Early dismissal", "Dismissal at 12:30 PM"), "Live · 5:50 AM", "Maple Street School · North Campus")),
]

private let sizes: [(String, DynamicTypeSize, UIContentSizeCategory)] = [
    ("1-standard", .large, .large), ("2-xxxl", .xxxLarge, .extraExtraExtraLarge),
    ("3-ax2", .accessibility2, .accessibilityLarge), ("4-ax5", .accessibility5, .accessibilityExtraExtraExtraLarge),
]

@MainActor
private final class Held: ObservableObject {
    @Published var card = face(chance("64", 0.64), "Live · 5:20 PM")
}

private struct HeldCard: View {
    @ObservedObject var held: Held
    var body: some View { LiveCardView(card: held.card) }
}

@MainActor
private enum Gallery {
    static let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    static var lines: [String] = []

    static func say(_ line: String) {
        lines.append(line)
        try? lines.joined(separator: "\n").write(to: folder.appending(component: "told.txt"), atomically: true, encoding: .utf8)
    }

    static func picture(_ view: UIView) -> UIImage {
        UIGraphicsImageRenderer(bounds: view.bounds).image { _ in
            view.drawHierarchy(in: view.bounds, afterScreenUpdates: true)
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

    static func run(in window: UIWindow) async {
        let root = window.rootViewController!
        for look in [UIUserInterfaceStyle.light, .dark] {
            for (name, size, category) in sizes {
                let grown = UIFontMetrics(forTextStyle: .subheadline).scaledValue(for: 1, compatibleWith: UITraitCollection(preferredContentSizeCategory: category))
                let width = LiveCardView.width * min(max(grown, 1), 1.35)
                let height = LiveCardView.heightOfAll(width: width, size: size)
                say("size \(name): \(width) by \(height)")
                for (kind, card) in faces where look == .light || ["chance", "closed", "delayed"].contains(kind) {
                    let own = UIHostingController(rootView: LiveCardView(card: card).frame(width: width).fixedSize(horizontal: false, vertical: true).dynamicTypeSize(size))
                    own.safeAreaRegions = []
                    let needs = own.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
                    say("face \(name) \(kind): needs \(needs)\(needs > height ? " TOO HIGH" : "")")
                    let host = UIHostingController(rootView: LiveCardView(card: card).dynamicTypeSize(size))
                    host.safeAreaRegions = []
                    host.overrideUserInterfaceStyle = look
                    host.view.frame = CGRect(x: 40, y: 120, width: width, height: height)
                    root.view.addSubview(host.view)
                    try? await Task.sleep(for: .milliseconds(120))
                    keep(picture(host.view), "face-\(look == .light ? "light" : "dark")-\(name)-\(kind)")
                    host.view.removeFromSuperview()
                }
            }
        }
        await low(root)
        await stuck(root)
        await many()
        say("DONE")
    }

    /// The largest text in a bubble whose height is from the standard one: nothing is cut off.
    static func low(_ root: UIViewController) async {
        let height = LiveCardView.heightOfAll(width: LiveCardView.width, size: .large)
        for (kind, card) in faces + LiveCard.tallest.enumerated().map({ ("tallest-\($0.offset)", $0.element) }) {
            let host = UIHostingController(rootView: LiveCardView(card: card).dynamicTypeSize(.accessibility5))
            host.safeAreaRegions = []
            host.view.frame = CGRect(x: 40, y: 120, width: LiveCardView.width, height: height)
            root.view.addSubview(host.view)
            try? await Task.sleep(for: .milliseconds(500))
            keep(picture(host.view), "low-\(kind)")
            host.view.removeFromSuperview()
        }
    }

    /// The closing fills the ring for a second and more before its word is drawn: the card leaves the screen in the middle.
    static func stuck(_ root: UIViewController) async {
        let held = Held()
        let host = UIHostingController(rootView: HeldCard(held: held))
        host.safeAreaRegions = []
        host.view.frame = CGRect(x: 40, y: 120, width: LiveCardView.width, height: LiveCardView.height)
        root.addChild(host)
        root.view.addSubview(host.view)
        host.didMove(toParent: root)
        try? await Task.sleep(for: .seconds(1))
        held.card = face(posted(.closed, "Closed"), "Live · 5:21 PM")
        try? await Task.sleep(for: .milliseconds(700))
        keep(picture(host.view), "stuck-1-half-way")
        host.view.removeFromSuperview()
        try? await Task.sleep(for: .seconds(3))
        root.view.addSubview(host.view)
        try? await Task.sleep(for: .seconds(2))
        keep(picture(host.view), "stuck-2-back")
        host.view.removeFromSuperview()
    }

    static func many() async {
        let day = CardDay.tomorrow
        func link(_ at: Int) -> URL { URL(string: "https://snowlightmap.com/?school=" + String(format: "%012d", at) + "&card=1&day=" + day)! }
        say(String(format: "before any card: %.0f MB", weight()))
        for (name, count) in [("one", 1), ("ten", 10), ("ten-big", 10)] {
            if name == "ten-big" { await ask("big") }
            await ask("mark/start-\(name)")
            let stores = (0 ..< count).map { CardStore(address: link($0 + 2)) }
            stores.forEach { $0.start() }
            var most = 0.0
            for _ in 0 ..< 48 {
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
        Task { await Gallery.run(in: window) }
        return true
    }
}
