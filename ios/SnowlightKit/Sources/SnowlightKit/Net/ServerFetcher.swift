// The one file of the app that sends anything: what a person turned on, to the app's own server, and nothing else. The
// other two readers of the network (Net/LiveFetcher.swift, Net/SiteFetcher.swift) only ask for public files.
//
// What goes is a `ServerCall`: only SnowlightCore makes one (Files/ServerAddress.swift), for the alerts of this phone or a
// group of friends, below one root written there. This file adds to it what every request of the app has, form for form as
// the other two do (tools/check-ios.mjs, rule net.server): one session that keeps nothing, with no cookie, credential or
// cache, no redirect followed, so a key reaches only the server it is of, a User-Agent and an Accept-Language of its own
// in place of the system's, and nothing logged. A body goes as JSON, and a key in the one header the server reads it from.
//
// A launch of the picture tour or of a UI test sends nothing: every call is then answered as with no network.

import Foundation
import SnowlightCore

/// How a call ended.
enum ServerAnswer: Equatable, Sendable {
    /// The server did it (200 to 299), and what it says; no bytes where it says nothing.
    case ok(Data)
    /// It did not: the status, and what the server wrote, whole. `ServerRefusal` reads it. None of it is ever shown.
    case refused(Int, String)
    /// No answer: no network, no time, or no answer of this server's.
    case unreachable
}

actor ServerFetcher {
    /// The one there is; its session is made with the first call.
    static let shared = ServerFetcher()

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

    /// Sends one call, once. Given up after 20 seconds, or when the task that asked is cancelled.
    func send(_ call: ServerCall) async -> ServerAnswer {
        #if DEBUG
        guard TourPlan.ofThisLaunch == nil else {
            return ServerAnswer.unreachable
        }
        #endif
        let seconds: Double = 20
        let address = call.address
        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)
        request.httpShouldHandleCookies = false
        request.httpMethod = ServerFetcher.word(for: call.method)
        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")
        request.setValue("en", forHTTPHeaderField: "Accept-Language")
        if let body = call.body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        if let key = call.key {
            guard let letters = String(data: key, encoding: .utf8) else {
                return ServerAnswer.unreachable
            }
            request.setValue("Bearer " + letters, forHTTPHeaderField: "Authorization")
        }
        let asked = request
        let session = self.session
        // The call and its timeout side by side: whichever ends first ends the other.
        return await withTaskGroup(of: ServerAnswer.self) { group in
            group.addTask {
                guard let reply = try? await session.data(for: asked), let answer = reply.1 as? HTTPURLResponse else {
                    return ServerAnswer.unreachable
                }
                return ServerFetcher.answer(answer.statusCode, reply.0)
            }
            group.addTask {
                try? await Task.sleep(for: .seconds(seconds))
                return ServerAnswer.unreachable
            }
            let first = await group.next() ?? ServerAnswer.unreachable
            group.cancelAll()
            return first
        }
    }

    /// What an answer is. The server sends no more than a few kilobytes, and never a redirect: anything else is another's,
    /// such as the page of a network that asks for a sign-in.
    private static func answer(_ status: Int, _ body: Data) -> ServerAnswer {
        guard body.count <= 65_536, !(300..<400).contains(status) else {
            return ServerAnswer.unreachable
        }
        if (200..<300).contains(status) {
            return ServerAnswer.ok(body)
        }
        return ServerAnswer.refused(status, String(data: body, encoding: .utf8) ?? "")
    }

    private static func word(for method: ServerCall.Method) -> String {
        switch method {
        case .get:
            return "GET"
        case .post:
            return "POST"
        case .put:
            return "PUT"
        case .delete:
            return "DELETE"
        }
    }
}

/// The session's delegate: it refuses every redirect, so a call reaches only the address it is for.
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
