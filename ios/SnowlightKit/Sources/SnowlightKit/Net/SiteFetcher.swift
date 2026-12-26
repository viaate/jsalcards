// The site's own files, read (route-to-phone steps 7 and 11, R36): the plain-named list of its
// hashed files and each file SnowlightCore names from it (Files/SiteFiles.swift): the school
// details, the search index, the schools' places and tiles.
//
// A read here is held to what a live file's is (Net/LiveFetcher.swift), form for form: one GET
// with no body, from one session that keeps nothing, with no cookie, credential or cache, no
// redirect followed, a User-Agent and an Accept-Language of its own in place of the system's,
// and nothing logged. The address is a `SiteFileName`'s and nothing else: only SnowlightCore
// makes one, below the site's data folder, from a name that passed its pattern, so no text a
// server sent, and nothing of the phone or the school, reaches a request. What does go to the
// site is which of its files is read: the details shard a school is in, which holds 256 schools.
//
// The list is kept in memory for the run of the app and handed to every caller. It is read
// again when a caller asks for one read now (LiveRun: an edition change, or a try that failed or
// was given up), and after a file it named could not be read, since a newer deploy may have
// replaced that file.
//
// Made once, by the root view (tools/check-ios.mjs, rule net.caller).

import Foundation
import SnowlightCore

actor SiteFetcher {
    private let session: URLSession
    /// The last list read, for the run of the app.
    private var kept: SiteFiles?
    /// The last read of the list, while it is on its way.
    private var reading: Task<SiteFiles?, Never>?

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

    /// The site's list: the one kept, or one read now where there is none or `again` asks for
    /// it (a read of its own then, never one already on its way, which may hang); nil where the
    /// read brought none.
    func files(again: Bool = false) async -> SiteFiles? {
        if !again {
            if let files = kept {
                return files
            }
            if let onItsWay = reading {
                return await onItsWay.value
            }
        }
        let task = Task<SiteFiles?, Never> {
            await self.readList()
        }
        reading = task
        let files = await task.value
        if reading == task {
            reading = nil
        }
        return files
    }

    /// A file of the site: its bytes, or nil where the read brought none within `seconds`. What
    /// they hold is SnowlightCore's to read and check.
    func read(_ file: SiteFileName, within seconds: Double = 60) async -> Data? {
        let data = await fetched(file, within: seconds)
        if data == nil && !Task.isCancelled {
            kept = nil
        }
        return data
    }

    private func readList() async -> SiteFiles? {
        guard let list = SiteFiles.list, let data = await fetched(list, within: 20),
              let files = SiteFiles.decode(data) else {
            return nil
        }
        kept = files
        return files
    }

    /// One read, given up after `seconds` or when the task that asked is cancelled.
    private func fetched(_ file: SiteFileName, within seconds: Double) async -> Data? {
        let address = file.address
        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)
        request.httpShouldHandleCookies = false
        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")
        request.setValue("en", forHTTPHeaderField: "Accept-Language")
        let asked = request
        let session = self.session
        // The read and its timeout side by side: whichever ends first ends the other.
        let sent: Data? = await withTaskGroup(of: Data?.self) { group in
            group.addTask {
                guard let reply = try? await session.data(for: asked),
                      let answer = reply.1 as? HTTPURLResponse, answer.statusCode == 200 else {
                    return nil
                }
                return reply.0
            }
            group.addTask {
                try? await Task.sleep(for: .seconds(seconds))
                return nil
            }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
        return sent
    }
}

/// The session's delegate: it refuses every redirect, so a read reaches only the address it
/// asked for.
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
