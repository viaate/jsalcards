// One of the two ways the app reaches the network (README rule 5, route step 3; the other is
// Net/SiteFetcher.swift, for the site's own files): the three live files the site reads, from the
// two live roots its build names (web/src/data/live-roots.ts, web/src/data/files.ts `LIVE_PATHS`),
// each read as the site reads it, with `cache: 'no-cache'` (data/live.ts:503-507 for the closings
// file, :667-671 for the predictions file, data/season.ts:180 for the season file). The second
// root serves the same files on the site's own domain, for a network that blocks the first by
// name. Which root a read asks, and when it asks the other, is SnowlightCore's to say
// (State/LiveRoots.swift): one read here is one request to one address, and it tells of the
// answer's beginning as it comes, so a root that hangs is known from one that only takes long to
// send a large file.
//
// What a read sends and keeps, and nothing else:
//
//   - one GET of one address, a `LiveAddress`'s and nothing else: only SnowlightCore makes one
//     (Files/LiveAddress.swift), for one of the three files at one of the two roots written there,
//     or at a root the site's own list names that passes the site's rule for one. No query, no
//     body, and no redirect followed (a host that answers with one has not answered). The site's
//     own fetch follows a redirect; the app does not, so a live root that came to redirect would
//     leave the app reading the second one while the site still reads the first (README rule 5);
//   - no cookie kept, sent or accepted, no credential and no cache of any kind: the session
//     keeps nothing on disk or in memory, and every request goes past any local copy to the
//     host, as the site's `cache: 'no-cache'` does. The site's browser then asks the host
//     whether the copy it kept has changed, and on a 304 hands the page that copy. The app
//     asks the same of the file its caller holds: the caller hands back the tag the host gave
//     that file (its ETag, a `Tag`, which the caller keeps with the file), sent as
//     If-None-Match, so an unchanged file costs a 304, which says the
//     file held is still the newest. A caller that holds no file hands no tag and gets the
//     file. The second root passes the first one's tags on, so a tag holds at both. A tag
//     leaves this file in one way, into the phone's own copy of the file it is of (`copy(of:)`), and
//     comes back in one, out of such a copy (lead ruling R39);
//   - a User-Agent and an Accept-Language of its own, the same on every phone, in place of the
//     system's (which name the app's build, the system's version and the phone's languages),
//     and no other header of its own;
//   - nothing logged: no address, answer or tag is written anywhere.
//
// How often each file is read, and when a read is given up, is SnowlightCore's to say too
// (State/LiveRun.swift): the caller hands each read the time it may take, and gives up a read on
// its way by cancelling the task that listens to it. Net/LiveSchool.swift alone calls this, for a
// school chosen and only while the app is in front, and has each file parsed off the main thread
// (LR-3). tools/check-ios.mjs holds all of the above (rules net.fetch, net.address, net.literal,
// net.log, net.import, net.site and net.caller, with samples; core.address for the addresses):
// each setting of its session and its request is written once, in the one form the guard reads.

import Foundation
import SnowlightCore

actor LiveFetcher {
    /// The tag (ETag) a host gave a file it sent. The caller keeps it with the file it took, and
    /// hands it back with its next read of that file; a file not taken lends
    /// no tag. Only this file makes one or reads what it holds, which is never shown.
    struct Tag: Equatable, Sendable {
        /// The tag as the host wrote it.
        fileprivate let value: String

        fileprivate init(value: String) {
            self.value = value
        }

        /// The tag the phone kept with a copy, which SnowlightCore checked; nil where it kept none.
        init?(copy: KeptBrought) {
            guard let kept = copy.tag, let text = String(data: kept, encoding: .utf8) else {
                return nil
            }
            value = text
        }
    }

    /// The copy the phone is to keep of what a request brought, with the tag its host gave it; nil for
    /// nothing to keep.
    static func copy(of body: Data, tag: Tag?, from request: LiveRequest, by run: RootedRun, at now: LiveMoment) -> KeptCopy? {
        run.copy(of: body, tag: tag.map { Data($0.value.utf8) }, from: request, at: now)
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

    /// What a read tells, in this order: the beginning of the host's answer, where there is one,
    /// then its end.
    enum Part: Equatable, Sendable {
        case begun(LiveHead)
        case ended(Answer)
    }

    private let session: URLSession
    private let listener: Listener

    init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieStorage = nil
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        let listener = Listener()
        session = URLSession(configuration: configuration, delegate: listener, delegateQueue: nil)
        self.listener = listener
    }

    deinit {
        session.invalidateAndCancel()
    }

    /// Reads a file once from one address. It is given up after `seconds` (the read's timeout,
    /// which SnowlightCore gives: 20 for the closings and season files, 60 for the predictions
    /// file, less what an earlier request of the same read took), or when the task that listens is
    /// cancelled. `held` is the tag of the file the caller holds, none when it holds none.
    func read(_ file: LiveAddress, within seconds: Double, tag held: Tag?) -> AsyncStream<Part> {
        let address = file.address
        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)
        request.httpShouldHandleCookies = false
        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")
        request.setValue("en", forHTTPHeaderField: "Accept-Language")
        if let tag = held {
            request.setValue(tag.value, forHTTPHeaderField: "If-None-Match")
        }
        let asked = request
        let reading: URLSessionDataTask = session.dataTask(with: asked)
        let listener: Listener = self.listener
        return AsyncStream<Part> { parts in
            listener.listen(to: reading.taskIdentifier, parts)
            // The read and its timeout side by side: whichever ends first ends the other.
            let timeout = Task {
                try? await Task.sleep(for: .seconds(seconds))
                reading.cancel()
            }
            parts.onTermination = { _ in
                timeout.cancel()
                reading.cancel()
            }
            reading.resume()
        }
    }
}

/// The session's delegate: it hands each read the beginning of its answer and its end, and refuses
/// every redirect, so a read reaches only the address it asked for (the answer that asked for
/// the redirect is then the read's own, and is no answer from a live root).
private final class Listener: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    /// A read on its way: who listens to it, and what came of it so far.
    private struct Reading {
        let parts: AsyncStream<LiveFetcher.Part>.Continuation
        var status: Int = 0
        var tag: LiveFetcher.Tag?
        var body = Data()
    }

    /// Held for each look at `readings`: a read begins on the fetcher, and its answer comes on the
    /// session's own queue.
    private let lock = NSLock()
    private var readings: [Int: Reading] = [:]

    func listen(to number: Int, _ parts: AsyncStream<LiveFetcher.Part>.Continuation) {
        lock.lock()
        defer { lock.unlock() }
        readings[number] = Reading(parts: parts)
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void
    ) {
        if let answer = response as? HTTPURLResponse {
            let tag = answer.value(forHTTPHeaderField: "ETag").map { LiveFetcher.Tag(value: $0) }
            let head = LiveHead(
                status: answer.statusCode,
                type: answer.value(forHTTPHeaderField: "Content-Type").map { Data($0.utf8) },
                leave: answer.value(forHTTPHeaderField: "Access-Control-Allow-Origin").map { Data($0.utf8) }
            )
            begun(dataTask.taskIdentifier, status: answer.statusCode, tag: tag)?.yield(LiveFetcher.Part.begun(head))
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        defer { lock.unlock() }
        readings[dataTask.taskIdentifier]?.body.append(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
        guard let reading = over(task.taskIdentifier) else {
            return
        }
        reading.parts.yield(LiveFetcher.Part.ended(error == nil ? Listener.answer(reading) : LiveFetcher.Answer.failed))
        reading.parts.finish()
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }

    private func begun(_ number: Int, status: Int, tag: LiveFetcher.Tag?) -> AsyncStream<LiveFetcher.Part>.Continuation? {
        lock.lock()
        defer { lock.unlock() }
        readings[number]?.status = status
        readings[number]?.tag = tag
        return readings[number]?.parts
    }

    private func over(_ number: Int) -> Reading? {
        lock.lock()
        defer { lock.unlock() }
        return readings.removeValue(forKey: number)
    }

    private static func answer(_ reading: Reading) -> LiveFetcher.Answer {
        switch reading.status {
        case 200:
            return LiveFetcher.Answer.file(reading.body, reading.tag)
        case 304:
            return LiveFetcher.Answer.unchanged
        case 429:
            return LiveFetcher.Answer.tooMany
        default:
            return LiveFetcher.Answer.failed
        }
    }
}
