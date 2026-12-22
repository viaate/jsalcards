// The foot of Settings (SnowlightCore's SettingsFoot): the line that says when this copy of the app
// stops opening, with its button (lead R39; no drawing has them, so they are the page's own grey line
// and row), and approved draft 3's last row (settings-light.html): the app's icon and name over its
// links to two pages of the site.
//
// The drawing's links read "How the chance works" and "Privacy"; here each is its page's own title on
// the site. iOS opens them in the browser.

import SnowlightCore
import SwiftUI

struct SettingsFootView: View {
    @ObservedObject private var install = ThisInstall.shared

    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let copy = install.foot.install {
                ends(copy)
                    .padding(.top, 24)
                    .padding(.bottom, 12)
            }
            about
        }
        .padding(.horizontal, 20)
        .readableColumn()
        .onAppear {
            install.look()
        }
    }

    private func ends(_ copy: SettingsFoot.Install) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(copy.line)
                .typeStyle(.sub)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
            if let remind = copy.remind {
                row(remind, isOn: copy.isSet) {
                    install.remind()
                }
            } else if let open = copy.openSettings {
                row(open, isOn: false) {
                    if let page = PhoneSettings.page {
                        openURL(page)
                    }
                }
            }
        }
    }

    /// A button over the whole width, ticked once what it asks for is set.
    private func row(_ title: ShownText, isOn: Bool, tap: @escaping () -> Void) -> some View {
        Button {
            tap()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                ShownLabel(title)
                    .typeStyle(.textStrong)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if isOn {
                    SymbolName.tick.image
                        .font(.system(size: 15, weight: .semibold))
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(Color.token(.ink))
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private var about: some View {
        HStack(alignment: .top, spacing: 12) {
            GlyphName.appIcon.decorative
                .resizable()
                .scaledToFit()
                .frame(width: 34, height: 34)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .padding(.top, 3)
            VStack(alignment: .leading, spacing: 0) {
                ShownLabel(install.foot.name)
                    .typeStyle(.textStrong)
                    .foregroundStyle(Color.token(.ink))
                // Side by side with the drawing's dot between them; one under the other where they do
                // not fit so.
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .top, spacing: 6) {
                        ForEach(install.foot.links.indices, id: \.self) { index in
                            if index > 0 {
                                Circle()
                                    .fill(Color.token(.ink3))
                                    .frame(width: 3, height: 3)
                                    .padding(.top, 8)
                                    .accessibilityHidden(true)
                            }
                            link(install.foot.links[index])
                        }
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(install.foot.links.indices, id: \.self) { index in
                            link(install.foot.links[index])
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 12)
        .overlay(alignment: .top) {
            Hairline()
        }
    }

    /// One link, its words at the top of a place tall enough for a finger.
    @ViewBuilder private func link(_ link: SettingsFoot.Link) -> some View {
        if let address = link.page.address {
            Link(destination: address) {
                ShownLabel(link.title)
                    .typeStyle(.subStrong)
                    .foregroundStyle(Color.token(.ink))
                    .multilineTextAlignment(.leading)
                    .frame(minHeight: 44, alignment: .topLeading)
                    .contentShape(Rectangle())
            }
        }
    }
}
