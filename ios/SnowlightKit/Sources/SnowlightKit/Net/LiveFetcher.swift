// One of the two ways the app reaches the network (README rule 5, route step 3; the other is
// Net/SiteFetcher.swift, for the site's own files): the three live files
// the site reads from the live root its build names (web/src/data/files.ts `LIVE_PATHS`,
// :80-84; .github/workflows/preview.yml:271), each read as the site reads it, with
// `cache: 'no-cache'` (data/live.ts:503-507 for the closings file, :667-671 for the
// predictions file, data/season.ts:180 for the season file).
//
// What a read sends and keeps, and nothing else:
//
//   - one GET of one of the three whole addresses written below, and of no other: no other
//     host, path or query, no body, and no redirect followed (a host that answers with one has
//     failed the read). The site's own fetch follows a redirect; the app does not, so a live
//     root that came to redirect would leave the app unable to reach it while the site still
//     reads (README rule 5);
//   - no cookie kept, sent or accepted, no credential and no cache of any kind: the session
//     keeps nothing on disk or in memory, and every request goes past any local copy to the
//     host, as the site's `cache: 'no-cache'` does. The site's browser then asks the host
//     whether the copy it kept has changed, and on a 304 hands the page that copy. The app
//     asks the same of the file its caller holds: the caller hands back the tag the host gave
//     that file (its ETag, a `Tag`, which the caller keeps with the file in memory only, LR-7,
//     never on disk), sent as If-None-Match, so an unchanged file costs a 304, which says the
//     file held is still the newest. A caller that holds no file hands no tag and gets the
//     file;
//   - a User-Agent and an Accept-Language of its own, the same on every phone, in place of the
//     system's (which name the app's build, the system's version and the phone's languages),
//     and no other header of its own;
//   - nothing logged: no address, answer or tag is written anywhere.
//
// How often each file is read, and when a read is given up, is SnowlightCore's to say
// (State/LiveSchedule.swift): the caller hands each read the time it may take, and gives up a
// read on its way by cancelling the task that asked for it. Net/LiveSchool.swift alone calls
// this, for a school chosen and only while the app is in front, and has each file parsed off
// the main thread (LR-3). tools/check-ios.mjs holds all of the above (rules net.fetch,
// net.address, net.literal, net.log, net.import, net.site and net.caller, with samples): this
// file names only its three addresses, which must be the site's; each setting of its session
// and its request is written once, in the one form the guard reads.

import Foundation

actor LiveFetcher {
    /// A live file: the three the site reads from its live root.
    enum File: CaseIterable, Sendable {
        /// live/closings.json
        case closings
        /// predictions/latest.json
        case predictions
        /// live/season.json
        case season
    }

    /// The tag (ETag) a host gave a file it sent. The caller keeps it with the file it took, in
    /// memory only, and hands it back with its next read of that file; a file not taken lends
    /// no tag. Only this file makes one or reads what it holds, which is never shown.
    struct Tag: Equatable, Sendable {
        /// The tag as the host wrote it.
        fileprivate let value: String
    }

    /// How a read ended.
    enum Answer: Equatable, Sendable {
        /// The host sent the file (200): its bytes, for SnowlightCore to read and check, and
        /// the tag the host gave it (none where it gave none).
        case file(Data, Tag?)
        /// The host said the file has not changed since the one whose tag was sent (304): the
        /// file the caller holds is still the newest.
        case unchanged
        /// The host said too many (429): SnowlightCore stretches that file's pace.
        case tooMany
        /// Anything else: no answer within the time given, a read given up, a failed
        /// connection, a redirect (never followed) or any other status.
        case failed
    }

    /// What a host sent: its status, the body, and the tag it gave the file.
    private struct Sent: Sendable {
        let status: Int
        let body: Data
        let tag: Tag?
    }

    private let session: URLSession

    init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieStorage = nil
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
    }

    deinit {
        session.invalidateAndCancel()
    }

    /// The whole address of a file: the site's live root and the file's path there.
    private static func address(of file: File) -> URL? {
        switch file {
        case .closings:
            return URL(string: "https://viaate.github.io/snowlight-live/v1/live/closings.json")
        case .predictions:
            return URL(string: "https://viaate.github.io/snowlight-live/v1/predictions/latest.json")
        case .season:
            return URL(string: "https://viaate.github.io/snowlight-live/v1/live/season.json")
        }
    }

    /// Reads a file once. It is given up after `seconds` (the read's timeout, which
    /// SnowlightCore gives: 20 for the closings and season files, 60 for the predictions
    /// file), or when the task that asked is cancelled. `held` is the tag of the file the
    /// caller holds, none when it holds none.
    func read(_ file: File, within seconds: Double, tag held: Tag?) async -> Answer {
        guard let address = LiveFetcher.address(of: file) else {
            return Answer.failed
        }
        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)
        request.httpShouldHandleCookies = false
        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")
        request.setValue("en", forHTTPHeaderField: "Accept-Language")
        if let tag = held {
            request.setValue(tag.value, forHTTPHeaderField: "If-None-Match")
        }
        let asked = request
        let session = self.session
        // The read and its timeout side by side: whichever ends first ends the other.
        let sent: Sent? = await withTaskGroup(of: Sent?.self) { group in
            group.addTask {
                guard let reply = try? await session.data(for: asked),
                      let answer = reply.1 as? HTTPURLResponse else {
                    return nil
                }
                let tag = answer.value(forHTTPHeaderField: "ETag").map { Tag(value: $0) }
                return Sent(status: answer.statusCode, body: reply.0, tag: tag)
            }
            group.addTask {
                try? await Task.sleep(for: .seconds(seconds))
                return nil
            }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
        guard let reply = sent else {
            return Answer.failed
        }
        switch reply.status {
        case 200:
            return Answer.file(reply.body, reply.tag)
        case 304:
            return Answer.unchanged
        case 429:
            return Answer.tooMany
        default:
            return Answer.failed
        }
    }
}

/// The session's delegate: it refuses every redirect, so a read reaches only the address it
/// asked for. The answer that asked for the redirect then ends the read as it is (`failed`).
private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
