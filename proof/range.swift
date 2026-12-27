import Foundation

// The settings of the app's own session for the map engine (Map/MapEngine.swift).
let configuration = URLSessionConfiguration.ephemeral
configuration.urlCache = nil
configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
configuration.httpAdditionalHeaders = ["User-Agent": "Snowlight", "Accept-Language": "en"]
let session = URLSession(configuration: configuration)

func ask(_ address: String, range: String?, plain: Bool, told: String) {
    var request = URLRequest(url: URL(string: address)!)
    if let range = range { request.setValue(range, forHTTPHeaderField: "Range") }
    if plain { request.setValue("identity", forHTTPHeaderField: "Accept-Encoding") }
    let done = DispatchSemaphore(value: 0)
    session.dataTask(with: request) { data, response, error in
        let http = response as? HTTPURLResponse
        let first = (data ?? Data()).prefix(8).map { String(format: "%02x", $0) }.joined(separator: " ")
        print("\(told): status \(http?.statusCode ?? 0), encoding \(http?.value(forHTTPHeaderField: "Content-Encoding") ?? "-"),",
              "range \(http?.value(forHTTPHeaderField: "Content-Range") ?? "-"), \(data?.count ?? -1) bytes, first \(first),",
              "error \((error as NSError?).map { "\($0.domain) \($0.code)" } ?? "none")")
        done.signal()
    }.resume()
    done.wait()
}

let list = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(string: "https://snowlightmap.com/data/files.json")!))
func find(_ any: Any) -> String? {
    if let text = any as? String { return text.hasSuffix(".pmtiles") && text.contains("schools") ? text : nil }
    if let many = any as? [Any] { return many.lazy.compactMap(find).first }
    if let named = any as? [String: Any] { return named.values.lazy.compactMap(find).first }
    return nil
}
let archive = "https://snowlightmap.com/data/" + find(list)!
print("archive", archive)
for (range, told) in [("bytes=0-16383", "header"), ("bytes=0-126", "first 127"), ("bytes=300000-316383", "a tile")] {
    ask(archive, range: range, plain: false, told: "as the app asks now, \(told)")
    ask(archive, range: range, plain: true, told: "asked for plain,    \(told)")
}
ask("http://127.0.0.1:8099/no-range", range: nil, plain: false, told: "echo")
ask("http://127.0.0.1:8099/range", range: "bytes=0-9", plain: false, told: "echo")
ask("http://127.0.0.1:8099/range-plain", range: "bytes=0-9", plain: true, told: "echo")
