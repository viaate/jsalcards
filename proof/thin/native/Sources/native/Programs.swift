// How long the light's programs take to compile here, again and again and from one start of a program to the next; and how long the
// main thread waits for a small program of its own, as the map's engine compiles one when a layer is drawn for the first time, while the
// light's are being compiled on another.

import Foundation
import Metal

private func fresh(_ text: String) -> String {
    let number = String(format: "0.50000%05d", Int.random(in: 1...99999))
    guard let half = try? NSRegularExpression(pattern: "(?<![0-9.])0\\.5(?![0-9])") else {
        return text
    }
    return half.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: number)
}

/// About as long as one of the engine's.
private let small = """
#include <metal_stdlib>
using namespace metal;
struct In { float2 at [[attribute(0)]]; };
struct Out { float4 at [[position]]; float2 uv; };
struct Look { float4x4 matrix; float4 color; float4 more; };
vertex Out one_vertex(uint id [[vertex_id]], const device float2 *at [[buffer(0)]], constant Look &look [[buffer(1)]]) {
    Out out;
    out.at = look.matrix * float4(at[id] * 0.5, 0.0, 1.0);
    out.uv = at[id] * look.more.xy + look.more.zw * 0.5;
    return out;
}
fragment float4 one_fragment(Out in [[stage_in]], constant Look &look [[buffer(1)]], texture2d<float> picture [[texture(0)]]) {
    constexpr sampler how(filter::linear);
    float4 sum = float4(0.0);
    for (int i = 0; i < 4; i++) sum += picture.sample(how, in.uv + float(i) * 0.5 * look.more.xy) * exp(-float(i * i) * 0.5);
    float d = smoothstep(0.5 - fwidth(sum.a), 0.5 + fwidth(sum.a), sum.a);
    return mix(look.color, sum, d) * 0.5;
}
"""

private func now() -> Double {
    ProcessInfo.processInfo.systemUptime * 1000
}

private func smallOne(_ device: any MTLDevice) -> Double {
    let start = now()
    do {
        let library = try device.makeLibrary(source: fresh(small), options: nil)
        let made = MTLRenderPipelineDescriptor()
        made.vertexFunction = library.makeFunction(name: "one_vertex")
        made.fragmentFunction = library.makeFunction(name: "one_fragment")
        made.colorAttachments[0].pixelFormat = .bgra8Unorm
        _ = try device.makeRenderPipelineState(descriptor: made)
    } catch {
        print("THE SMALL ONE: \(error)")
    }
    return now() - start
}

private func told(_ all: [Double]) -> String {
    let sorted = all.sorted()
    return String(format: "middle %.0f ms, most %.0f", sorted[sorted.count / 2], sorted[sorted.count - 1])
}

func programs(_ folder: String, _ word: String) {
    guard let device = MTLCreateSystemDefaultDevice(), let numbers = try? String(contentsOfFile: folder + "/numbers.msl", encoding: .utf8),
          let text = try? String(contentsOfFile: folder + "/glow.msl", encoding: .utf8) else {
        print("NOT DONE: no graphics or no text")
        return
    }
    let whole = numbers + text
    for time in 1...3 {
        let start = now()
        _ = try? device.makeLibrary(source: whole, options: nil)
        let library = now()
        _ = try? GlowWorks.made(device, for: GlowSurface.usual, text: whole)
        print(String(format: "SAY \(word), time %d: the text alone %.0f ms, the text and the programs %.0f ms", time, library - start, now() - library))
    }
    guard word == "last" else {
        return
    }
    var all: [Double] = []
    for _ in 0..<5 {
        let start = now()
        _ = try? GlowWorks.made(device, for: GlowSurface.usual, text: fresh(whole))
        all.append(now() - start)
    }
    print("SAY the light's programs, never seen before: " + told(all))
    _ = smallOne(device)
    print("SAY a small program on the main thread, nothing beside it: " + told((0..<12).map { _ in smallOne(device) }))
    for (name, quality) in [("a high priority (user-initiated)", DispatchQoS.userInitiated), ("a low one (utility)", DispatchQoS.utility), ("the lowest (background)", DispatchQoS.background)] {
        var waited: [Double] = []
        var took: [Double] = []
        for _ in 0..<8 {
            let done = DispatchSemaphore(value: 0)
            var other = 0.0
            var isMaking = true
            DispatchQueue(label: "programs", qos: quality).async {
                let start = now()
                _ = try? GlowWorks.made(device, for: GlowSurface.usual, text: fresh(whole))
                other = now() - start
                isMaking = false
                done.signal()
            }
            usleep(20_000)
            // As many as fall into that time.
            while isMaking {
                waited.append(smallOne(device))
            }
            done.wait()
            took.append(other)
        }
        print("SAY a small program on the main thread while the light's are made with \(name): " + told(waited) + ", of \(waited.count); the light's took " + told(took))
    }
}
