import Foundation

// The three pages of the site that Settings links to: "How Snowlight guesses" (?how) and the privacy
// policy (lead R39), which is the app's own (?app-privacy: the site's, ?privacy, speaks of accounts and
// alerts the app does not have), and Support (?support), where a person finds how to reach the maker of
// the app, as the App Store asks. Each has the address the site gives it (web/src/app/legal.ts). iOS opens them in the browser; the app reads nothing from them
// and says nothing to them: the address is the same for everyone.
//
// This file makes an address in one form, of the site's own and a page's name written here, and no
// other (rule core.address).

/// The site's own address, with the mark that asks for a page.
private let sitePageAsked = "https://snowlightmap.com/?"

/// A page of the site that the app links to.
public enum SitePage: Equatable, Hashable, Sendable, CaseIterable {
    /// How the site guesses.
    case how
    /// The app's own privacy policy.
    case privacy
    /// Help, and the address to write to.
    case support

    /// The page's address; nil only where Foundation made none of the text.
    public var address: URL? {
        return URL(string: sitePageAsked + name)
    }

    /// The page's name in the address (web/src/app/legal.ts `PAGES`).
    private var name: String {
        switch self {
        case .how:
            return "how"
        case .privacy:
            return "app-privacy"
        case .support:
            return "support"
        }
    }
}
