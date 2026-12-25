// Shows one mock-up full screen, picked by launch arguments:
//   -scene phone|cells  -way 1|2  -state s41|...  -look light|dark  -measure 1       the Lock Screen's two
//   -scene home  -home night|hill|tonight  -size small|medium|large  -page 0...2     the Home Screen's three
//   -scene numbers|labels                                                            words for the sheets
//   -put night:s41 tells the real widgets what to show and asks the system to draw them again. -name is the facts' file.
import SwiftUI
import WidgetKit

enum Args {
    static let d = UserDefaults.standard
    static func s(_ k: String, _ or: String) -> String { d.string(forKey: k) ?? or }
    static let scene = s("scene", "phone"), way = Int(s("way", "1")) ?? 1, face = Face.named(s("state", "s41"))
    static let home = HomeWay(rawValue: s("home", "night")) ?? .night, size = NightSize(rawValue: s("size", "small")) ?? .small, page = Int(s("page", "0")) ?? 0
    static let dark = s("look", "light") == "dark", name = s("name", "shot"), put = s("put", "")
}

@main
struct MockApp: App {
    init() {
        Look.measuring = Args.s("measure", "0") == "1"
        if !Args.put.isEmpty { Told.write(Args.put); WidgetCenter.shared.reloadAllTimelines() }
    }
    var body: some Scene {
        WindowGroup {
            Group {
                if !Args.put.isEmpty { Color.black } else if Args.scene == "numbers" { Numbers() }
                else if Args.scene == "labels" { Labels() } else if Args.scene == "home" { HomeTable(way: Args.home, size: Args.size, page: Args.page) }
                else if Args.scene == "cells" { Cells() } else { LockScreen() }
            }
            .ignoresSafeArea()
            .statusBarHidden()
            .persistentSystemOverlays(Args.scene == "phone" ? .visible : .hidden)
            .preferredColorScheme(Args.dark ? .dark : .light)
            .environment(\.dynamicTypeSize, .large)
            .task {
                try? await Task.sleep(for: .seconds(1.3))
                Facts.write()
            }
        }
    }
}

/// The plain numbers for the sheet, each in the middle of a square of 120 points.
struct Numbers: View {
    var body: some View {
        VStack(spacing: 0) {
            ForEach(1..<5) { n in
                Text("\(n)").font(.system(size: 96, weight: .bold)).foregroundStyle(.black).frame(width: 402, height: 120)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top).padding(.top, 70).background(.white)
    }
}

/// Every cell's place and what was drawn, for the program that measures the picture.
@MainActor enum Facts {
    static var cells: [[String: Any]] = []
    static func write() {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let b = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first?.windows.first
        let all: [String: Any] = ["cells": cells, "notes": ["screen \(b?.bounds.size ?? .zero) insets \(b?.safeAreaInsets ?? .zero)"],
                                  "text sizes": Look.sizes.sorted().map { Double($0) }]
        let data = try! JSONSerialization.data(withJSONObject: all, options: [.sortedKeys])
        try! data.write(to: folder.appendingPathComponent(Args.name + ".json"))
    }
}
