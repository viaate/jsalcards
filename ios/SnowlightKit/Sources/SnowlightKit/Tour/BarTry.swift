// A try, on one branch only: several ways to color the chosen tab, one a launch (-tour.bar <way>), and what the bar says of itself.

#if DEBUG

import SnowlightCore
import SwiftUI
import UIKit

@MainActor enum BarTry {
    static let way: String = UserDefaults.standard.string(forKey: "tour.bar") ?? "now"
    static let isBare: Bool = ["proxy", "label", "look", "none"].contains(way)

    static func prepare() {
        let ink = UIColor.token(.ink)
        switch way {
        case "proxy":
            UITabBar.appearance().tintColor = ink
        case "label":
            UITabBar.appearance().tintColor = UIColor.label
        case "look":
            let look = UITabBarAppearance()
            for one in [look.stackedLayoutAppearance, look.inlineLayoutAppearance, look.compactInlineLayoutAppearance] {
                one.selected.iconColor = ink
                one.selected.titleTextAttributes = [NSAttributedString.Key.foregroundColor: ink]
            }
            UITabBar.appearance().standardAppearance = look
            UITabBar.appearance().scrollEdgeAppearance = look
        default:
            break
        }
    }
}

/// On the tab view itself, inside today's tint.
struct BarTryBar: ViewModifier {
    func body(content: Content) -> some View {
        colored(content)
            .background {
                BarTryHand()
                    .frame(width: 0, height: 0)
                    .accessibilityHidden(true)
            }
    }

    @ViewBuilder private func colored(_ content: Content) -> some View {
        if BarTry.isBare {
            content.tint(nil as Color?)
        } else if BarTry.way == "primary" {
            content.tint(Color.primary)
        } else {
            content
        }
    }
}

/// On each page.
struct BarTryPage: ViewModifier {
    @Environment(\.colorScheme) private var look

    @ViewBuilder func body(content: Content) -> some View {
        if BarTry.isBare || BarTry.way == "primary" {
            content.tint(Color.token(.ink))
        } else if BarTry.way == "scheme" {
            content.toolbarColorScheme(look, for: .tabBar)
        } else if BarTry.way == "shown" {
            content
                .toolbarBackgroundVisibility(.visible, for: .tabBar)
                .toolbarColorScheme(look, for: .tabBar)
        } else {
            content
        }
    }
}

private struct BarTryHand: UIViewRepresentable {
    func makeUIView(context: Context) -> BarTryView {
        BarTryView()
    }

    func updateUIView(_ view: BarTryView, context: Context) {}
}

/// Sets the live bar once where the way asks for it, and writes what the bar is, over and over.
private final class BarTryView: UIView {
    private var isDone = false
    private var teller: Task<Void, Never>?

    override func didMoveToWindow() {
        super.didMoveToWindow()
        teller?.cancel()
        guard window != nil else {
            return
        }
        teller = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                self?.look()
                try? await Task.sleep(nanoseconds: 300_000_000)
            }
        }
    }

    private func look() {
        guard let window = window, let bar = BarTryView.bar(under: window.rootViewController) else {
            return
        }
        if !isDone {
            isDone = true
            if BarTry.way == "live" {
                bar.tintColor = UIColor.token(.ink)
            } else if BarTry.way == "style" {
                bar.overrideUserInterfaceStyle = window.traitCollection.userInterfaceStyle
            }
        }
        guard let out = ProcessInfo.processInfo.environment["BAR_OUT"] else {
            return
        }
        var lines: [String] = [String(describing: bar.tintColor)]
        BarTryView.tell(bar, 0, &lines)
        try? lines.joined(separator: "\n").write(toFile: out, atomically: true, encoding: .utf8)
    }

    private static func bar(under one: UIViewController?) -> UITabBar? {
        guard let one = one else {
            return nil
        }
        if let tabs = one as? UITabBarController {
            return tabs.tabBar
        }
        for child in one.children {
            if let found = bar(under: child) {
                return found
            }
        }
        return nil
    }

    private static func tell(_ view: UIView, _ depth: Int, _ lines: inout [String]) {
        let look = view.traitCollection.userInterfaceStyle == .dark ? "dark" : "light"
        var line = String(repeating: " ", count: depth) + String(describing: type(of: view)) + " " + look + " tint " + hex(view.tintColor, view)
        line += " " + String(describing: view.frame) + (view.isHidden || view.alpha == 0 ? " hidden" : "")
        if let label = view as? UILabel {
            line += " text " + hex(label.textColor, label) + " " + (label.text ?? "")
        }
        lines.append(line)
        for child in view.subviews {
            tell(child, depth + 1, &lines)
        }
    }

    private static func hex(_ color: UIColor?, _ view: UIView) -> String {
        guard let color = color?.resolvedColor(with: view.traitCollection) else {
            return "none"
        }
        var (r, g, b, a): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        color.getRed(&r, green: &g, blue: &b, alpha: &a)
        return [r, g, b, a].map { String(Int(($0 * 255).rounded())) }.joined(separator: ",")
    }
}

#endif
