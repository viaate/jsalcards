// The driver of tools/server-check.sh: it sends each call SnowlightCore makes through the kit's own ServerFetcher, to the
// server of this machine whose port it is given, and prints how each ended, a line each. It is no part of the app.

import Foundation
@testable import SnowlightCore

private let port = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ""

/// The same address on this machine, and nothing else about it changed.
func moved(_ address: URL) -> URL {
    var parts = URLComponents(url: address, resolvingAgainstBaseURL: false)
    parts?.scheme = "http"
    parts?.host = "127.0.0.1"
    parts?.port = Int(port)
    guard let there = parts?.url else {
        fatalError("no address")
    }
    return there
}

private func said(_ answer: ServerAnswer) -> String {
    switch answer {
    case .ok(let body):
        return "ok " + String(decoding: body, as: UTF8.self)
    case .refused(let status, let text):
        let refusal = ServerRefusal(Data(text.utf8))
        return "refused \(status) \(refusal?.error ?? "?") \(refusal?.retryAfter ?? -1)"
    case .unreachable:
        return "unreachable"
    }
}

let phone = Data((String(repeating: "p", count: 22) + "." + String(repeating: "s", count: 43)).utf8)
let friend = Data(String(repeating: "f", count: 43).utf8)
let body = Data(#"{"made":"up"}"#.utf8)
guard let day = LiveDay("2026-01-26") else {
    fatalError("no day")
}
let calls: [ServerCall?] = [
    ServerCall.phoneNew(body),
    ServerCall.phoneChange(body, key: phone),
    ServerCall.phoneGone(key: phone),
    ServerCall.friendsNew(body, key: friend),
    ServerCall.friendsJoin(body, key: friend),
    ServerCall.friends(on: day, key: friend),
    ServerCall.friendsMe(body, key: friend),
    ServerCall.friendsName(body, key: friend),
    ServerCall.friendsLook(body, key: friend),
    ServerCall.friendsCode(key: friend),
    ServerCall.friendsRemove("k7qm2x", key: friend),
    ServerCall.friendsLeave(key: friend),
]
// Each once, then the first again for each answer that is no good one.
for call in calls + Array(repeating: calls[0], count: 6) {
    guard let call else {
        fatalError("a call was not made")
    }
    print(said(await ServerFetcher.shared.send(call)))
}
