// The foot of Settings (SnowlightCore's SettingsFoot): the line that says no school makes this app, with the
// link to Support under it, beside it the button that opens the licenses of the map's engine and its letters, in iOS's own
// preview of the files as they came, and the row that names whose map data is drawn, and the line that says when this
// copy of the app stops opening, with its button (lead R39); no drawing has these, so they are the page's own grey line, link and row. Then
// approved draft 3's last row (settings-light.html): the app's icon and name over its links to two pages
// of the site. That row stays the last, where the drawing has it; under its links it says where the temperature outside
// comes from.
//
// The drawing's links read "How the chance works" and "Privacy"; here each is its page's own title on
// the site. iOS opens them in the browser.

import QuickLook
import SnowlightCore
import SwiftUI

struct SettingsFootView: View {
    @ObservedObject private var install = ThisInstall.shared

    /// The license that is open; nil for none.
    @State private var license = MapResources.noLicense

    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var textSize
    /// The height of a line of grey text.
    @ScaledMetric(relativeTo: .footnote) private var lineBox: CGFloat = 18

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(install.foot.maker)
                .typeStyle(.sub)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, 4)
            support
            mapData(install.foot.mapData)
            // No room over it but what the links' own places leave under their words: with two schools saved the
            // page still ends where its last row is drawn.
            if let copy = install.foot.install {
                ends(copy)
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

    /// Support, and beside it the licenses; under it where they do not fit so.
    private var support: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 6) {
                link(install.foot.support)
                dot
                licenses
            }
            VStack(alignment: .leading, spacing: 0) {
                link(install.foot.support)
                licenses
            }
        }
        .quickLookPreview($license, in: MapResources.licenses)
    }

    private var licenses: some View {
        Button {
            license = MapResources.licenses.first
        } label: {
            linkFace(install.foot.licenses)
        }
        .buttonStyle(.plain)
    }

    private func ends(_ copy: SettingsFoot.Install) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            // Its date and time stay together where they fit on one line.
            ShownLabel(textSize.isAccessibilitySize ? copy.line.loose : copy.line)
                .typeStyle(.sub)
                .foregroundStyle(Color.token(.ink2))
                .fixedSize(horizontal: false, vertical: true)
            if let remind = copy.remind {
                row(remind, symbol: SymbolName.bell, isOn: copy.isSet) {
                    install.remind()
                }
            } else if let open = copy.openSettings {
                row(open, symbol: nil, isOn: false) {
                    if let page = PhoneSettings.page {
                        openURL(page)
                    }
                }
            }
        }
    }

    /// A button over the whole width, with a symbol before its words, as Pick's "Use my location" has one, and
    /// ticked once what it asks for is set.
    private func row(_ title: ShownText, symbol: SymbolName?, isOn: Bool, tap: @escaping () -> Void) -> some View {
        Button {
            tap()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                if let drawn = symbol {
                    drawn.image
                        .font(.system(size: 17, weight: .medium))
                        .frame(width: 22)
                        .accessibilityHidden(true)
                }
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
                // The drawing's thin ring: the icon's night sky is the dark page's own color, or nearly.
                .overlay {
                    RoundedRectangle(cornerRadius: 8.5, style: .continuous)
                        .strokeBorder(Color.token(.line), lineWidth: 0.5)
                        .padding(-0.5)
                }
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
                                dot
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
                ShownLabel(install.foot.temperature)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    // 6 under the links' words, on the empty part of their places, which still take the finger.
                    .padding(.top, 6 - max(0, SettingsFootView.linkPlace - lineBox))
                    .allowsHitTesting(false)
                    // Clear of the tab bar.
                    .padding(.bottom, 12)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 12)
        .overlay(alignment: .top) {
            Hairline()
        }
    }

    /// The dot between two links on one line, as the drawing has it.
    private var dot: some View {
        Circle()
            .fill(Color.token(.ink3))
            .frame(width: 3, height: 3)
            .padding(.top, 8)
            .accessibilityHidden(true)
    }

    /// "Map data", then its two links beside it; under it where they do not fit so.
    private func mapData(_ data: SettingsFoot.MapData) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 6) {
                mapDataTitle(data)
                    .padding(.trailing, 6)
                mapLink(data.openMapTiles, MapNames.openMapTiles)
                dot
                mapLink(data.openStreetMap, MapNames.openStreetMap)
            }
            VStack(alignment: .leading, spacing: 0) {
                mapDataTitle(data)
                    .padding(.bottom, 4)
                mapLink(data.openMapTiles, MapNames.openMapTiles)
                mapLink(data.openStreetMap, MapNames.openStreetMap)
            }
        }
    }

    private func mapDataTitle(_ data: SettingsFoot.MapData) -> some View {
        ShownLabel(data.title)
            .typeStyle(.sub)
            .foregroundStyle(Color.token(.ink))
    }

    @ViewBuilder private func mapLink(_ title: ShownText, _ page: String) -> some View {
        if let address = MapResources.link(page) {
            Link(destination: address) {
                linkFace(title)
            }
        }
    }

    /// The least height of a link's place.
    private static let linkPlace: CGFloat = 44

    /// One link, its words at the top of a place tall enough for a finger.
    @ViewBuilder private func link(_ link: SettingsFoot.Link) -> some View {
        if let address = link.page.address {
            Link(destination: address) {
                linkFace(link.title)
            }
        }
    }

    private func linkFace(_ title: ShownText) -> some View {
        ShownLabel(title)
            .typeStyle(.sub)
            .foregroundStyle(Color.token(.ink2))
            .multilineTextAlignment(.leading)
            .frame(minHeight: SettingsFootView.linkPlace, alignment: .topLeading)
            .contentShape(Rectangle())
    }
}
