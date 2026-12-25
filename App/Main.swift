// Shows one mock-up full screen, picked by launch arguments:
//   -scene phone|cells  -way 1...7  -state s41|...  -family small|wide  -page 0|1  -look light|dark  -measure 1  -name <file name>
import SwiftUI

enum Args {
    static let d = UserDefaults.standard
    static func s(_ k: String, _ or: String) -> String { d.string(forKey: k) ?? or }
    static let scene = s("scene", "phone"), way = Int(s("way", "1")) ?? 1, face = Face.named(s("state", "s41"))
    static let wide = s("family", "small") == "wide", page = Int(s("page", "0")) ?? 0
    static let dark = s("look", "light") == "dark", name = s("name", "shot"), left = s("side", "middle") == "left"
}

@main
struct MockApp: App {
    init() { Look.measuring = Args.s("measure", "0") == "1" }
    var body: some Scene {
        WindowGroup {
            Group {
                if Args.scene == "cells" { Cells() } else if Args.way <= 3 || Args.way == 7 { LockScreen() } else { HomeScreen() }
            }
            .ignoresSafeArea()
            .statusBarHidden()
            .persistentSystemOverlays(Args.way <= 3 || Args.way == 7 ? .visible : .hidden)
            .preferredColorScheme(Args.dark ? .dark : .light)
            .environment(\.dynamicTypeSize, .large)
            .task {
                try? await Task.sleep(for: .seconds(1.3))
                Facts.write()
            }
        }
    }
}

/// Every cell's place and what was drawn, for the program that measures the picture.
@MainActor enum Facts {
    static var notes: [String] = []
    static var cells: [[String: Any]] = []
    nonisolated static func add(_ s: String) { MainActor.assumeIsolated { notes.append(s) } }
    static func write() {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let b = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first?.windows.first
        notes.append("screen \(b?.bounds.size ?? .zero) insets \(b?.safeAreaInsets ?? .zero)")
        let all: [String: Any] = ["cells": cells, "notes": notes, "text sizes": Look.sizes.sorted().map { Double($0) }]
        let data = try! JSONSerialization.data(withJSONObject: all, options: [.sortedKeys])
        try! data.write(to: folder.appendingPathComponent(Args.name + ".json"))
    }
}
