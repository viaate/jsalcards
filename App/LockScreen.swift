// A Lock Screen around the widgets: the date, a big clock in Apple's face, the two round buttons. The
// places are the ones measured on the simulator's own Lock Screen (date at 95, digits from 118 to 204).
import SwiftUI

struct LockScreen: View {
    let face = Args.face
    var body: some View {
        ZStack(alignment: .top) {
            Wallpaper(dark: Args.dark)
            StatusLine(time: nil)
            Group {
                if Args.way == 7 {
                    HStack(spacing: 8) { Text(face.lockShort); LineLock(face: face).labelStyle(TightLabel()) }
                } else {
                    Text(face.lockDate)
                }
            }
            .font(.system(size: 22, weight: .semibold)).foregroundStyle(.white.opacity(0.92)).fixedSize().position(x: 201, y: 95)
            Text(face.clock).font(.system(size: 120, weight: .semibold)).tracking(-4)
                .foregroundStyle(.white.opacity(0.92)).fixedSize().position(x: 201, y: 161)
            HStack(spacing: Lock.gap) {
                switch Args.way {
                case 1: RoundLock(face: face)
                case 2: WideLock(face: face)
                case 3: RoundLock(face: face); WhyLock(face: face)
                default: EmptyView()
                }
            }
            // The row the system has under the clock: from 30 to 372 across, its middle at 297.
            .padding(.horizontal, 7).frame(width: 342, alignment: Args.left ? .leading : .center)
            .position(x: 201, y: 297)
            button("flashlight.off.fill").position(x: 75, y: 795)
            button("camera.fill").position(x: 327, y: 795)
        }
    }
    private func button(_ name: String) -> some View {
        Image(systemName: name).font(.system(size: 20, weight: .medium)).foregroundStyle(.white)
            .frame(width: 52, height: 52).glassEffect(.clear, in: .circle).environment(\.colorScheme, .dark)
    }
}

/// The row beside the island, in white as over any calm picture. A Lock Screen shows no time there.
struct StatusLine: View {
    let time: String?
    var body: some View {
        ZStack {
            if let time { Text(time).font(.system(size: 17, weight: .semibold)).position(x: 73, y: 33) }
            HStack(spacing: 6) {
                Image(systemName: "cellularbars").font(.system(size: 16, weight: .medium))
                Image(systemName: "wifi").font(.system(size: 16, weight: .medium))
                Image(systemName: "battery.75percent").font(.system(size: 20, weight: .regular))
            }
            .position(x: 327, y: 33)
        }
        .foregroundStyle(.white)
    }
}

struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View { HStack(spacing: 5) { configuration.icon; configuration.title } }
}
