// A Lock Screen around the widgets: the date, a big clock in Apple's face, the two round buttons.
import SwiftUI

struct LockScreen: View {
    let face = Args.face
    var body: some View {
        ZStack(alignment: .top) {
            Wallpaper(dark: Args.dark)
            VStack(spacing: 0) {
                Group {
                    if Args.way == 7 {
                        HStack(spacing: 8) { Text(face.lockShort); LineLock(face: face).labelStyle(TightLabel()) }
                    } else {
                        Text(face.lockDate)
                    }
                }
                .font(.system(size: 22, weight: .semibold)).foregroundStyle(.white.opacity(0.92)).frame(height: 28)
                Text(face.clock).font(.system(size: 112, weight: .semibold)).tracking(-3).monospacedDigit()
                    .foregroundStyle(.white.opacity(0.92)).frame(height: 112)
                HStack(spacing: 12) {
                    switch Args.way {
                    case 1: RoundLock(face: face)
                    case 2: WideLock(face: face)
                    case 3: RoundLock(face: face); WhyLock(face: face)
                    default: EmptyView()
                    }
                }
                .padding(.top, 14)
            }
            .padding(.top, 82)
            VStack {
                Spacer()
                HStack { button("flashlight.off.fill"); Spacer(); button("camera.fill") }.padding(.horizontal, 46).padding(.bottom, 48)
            }
        }
    }
    private func button(_ name: String) -> some View {
        Image(systemName: name).font(.system(size: 20, weight: .medium)).foregroundStyle(.white)
            .frame(width: 52, height: 52).glassEffect(.regular, in: .circle)
    }
}

struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View { HStack(spacing: 5) { configuration.icon; configuration.title } }
}
