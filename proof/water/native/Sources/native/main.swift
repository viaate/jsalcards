// A try, on one branch only: the app's own painter (Map/GlowPainter.swift, copied here by run.sh as it is) on the graphics of the Mac
// itself and not of a simulator, which cannot read a picture back while it draws on it. An iPhone can, and by day the water ends at
// the coast by that. Built twice, from the code with the water and from the code before it (WATER tells which).
// The lights are made up: TEST LIGHTS, NOT REAL.
//
//     native day <lights> <ground> <shaders> <out>      the water on pictures of the empty white map
//     native night <lights> <shaders> <out>             the black map's light, as bare numbers to be held against the other code's
//     native time <lights> <shaders> <a word>           what a frame costs these graphics
//     native programs <shaders> <a word>                how long the programs take to compile
//     native same <one folder> <other folder> <a word>  how far two such sets of night pictures are from each other

import CoreGraphics
import Foundation
import ImageIO
import Metal
@testable import SnowlightCore

enum Tour {
    static func noteNoLight(_ error: Error) {
        print("REFUSED a program: \(error)")
    }
}

func end(_ why: String) -> Never {
    print("NOT DONE: " + why)
    exit(0)
}

let words = CommandLine.arguments
guard words.count > 3 else { end("words are missing") }
guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { end("no graphics") }

func shaders(_ folder: String) -> String {
    guard let numbers = try? String(contentsOfFile: folder + "/numbers.msl", encoding: .utf8),
          let text = try? String(contentsOfFile: folder + "/glow.msl", encoding: .utf8) else {
        end("no text in " + folder)
    }
    return numbers + text
}

func made(_ folder: String) -> GlowWorks {
    do {
        return try GlowWorks.made(device, for: GlowSurface.usual, text: shaders(folder))
    } catch {
        end("the programs: \(error)")
    }
}

/// A list of made-up places: longitude, latitude, and 0 to 3 for a status or 4 to 6 for a chance.
func lights(_ path: String) -> (live: MapLive, places: [MapPlace]) {
    guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { end("no list " + path) }
    var places: [[MapPlace]] = [[MapPlace]](repeating: [], count: 7)
    var schools: [[Int]] = [[Int]](repeating: [], count: 7)
    for (at, line) in text.split(separator: "\n").enumerated() {
        let parts = line.split(separator: " ").map { String($0) }
        guard parts.count == 3, let lon = Double(parts[0]), let lat = Double(parts[1]), let code = Int(parts[2]), code >= 0, code < 7 else { continue }
        places[code].append(MapPlace(lat: lat, lon: lon))
        schools[code].append(at)
    }
    var live = MapLive.empty
    for step in ChanceStep.allCases where !places[4 + step.rawValue].isEmpty {
        live.chances.append(MapLive.Chances(step: step, places: places[4 + step.rawValue], schools: schools[4 + step.rawValue]))
    }
    if !live.chances.isEmpty {
        live.tomorrow = MapLive.Tomorrow()
    }
    let kinds: [(Int, StatusKey)] = [(3, .earlyDismissal), (2, .remote), (1, .delayed), (0, .closed)]
    var groups: [MapLive.Lights] = []
    for (code, status) in kinds where !places[code].isEmpty {
        groups.append(MapLive.Lights(status: status, places: places[code], schools: schools[code]))
    }
    return (live: live.lighting(groups), places: places.flatMap { $0 })
}

func camera(_ lat: Double, _ lon: Double, _ zoom: Double, _ width: Int, _ height: Int) -> GlowView {
    let size = SIMD2(Double(width) / 3, Double(height) / 3)
    let world: Double = 512 * pow(2, zoom)
    let x: Double = mercatorXFromLng(lon)
    let y: Double = mercatorYFromLat(lat)
    let matrix = GlowMatrix(
        x: SIMD4(2 / size.x, 0, 0, 0), y: SIMD4(0, -2 / size.y, 0, 0), z: SIMD4(0, 0, 1, 0),
        w: SIMD4(-x * world * 2 / size.x, y * world * 2 / size.y, 0, 1)
    ).ofTheWorld(zoom: zoom)
    return GlowView(size: size, ratio: 3, zoom: zoom, matrix: matrix, center: MapPlace(lat: lat, lon: lon))
}

/// The colors stay the numbers they are in the file.
let flags: UInt32 = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue

func read(_ path: String) -> (pixels: [UInt8], width: Int, height: Int, space: CGColorSpace)? {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
          let space = image.colorSpace else {
        return nil
    }
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    guard let context = CGContext(data: &pixels, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: space, bitmapInfo: flags) else {
        return nil
    }
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    return (pixels: pixels, width: image.width, height: image.height, space: space)
}

func write(_ pixels: [UInt8], _ width: Int, _ height: Int, _ space: CGColorSpace, to path: String) {
    var pixels = pixels
    guard let context = CGContext(data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: flags),
          let image = context.makeImage(),
          let file = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, "public.png" as CFString, 1, nil) else {
        print("NOT WRITTEN: " + path)
        return
    }
    CGImageDestinationAddImage(file, image, nil)
    CGImageDestinationFinalize(file)
}

func surface(_ format: MTLPixelFormat, _ width: Int, _ height: Int, _ storage: MTLStorageMode) -> any MTLTexture {
    let made = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
    made.usage = [MTLTextureUsage.renderTarget, MTLTextureUsage.shaderRead]
    made.storageMode = storage
    guard let picture = device.makeTexture(descriptor: made) else { end("no picture") }
    return picture
}

func painter(_ live: MapLive, _ works: GlowWorks) -> GlowPainter {
    guard let painter = GlowPainter() else { end("no painter") }
    painter.works = works
    painter.pulses = false
    let scene = GlowScene(live, after: nil, now: 0)
    let both: Bool = scene.sheets.count > 1
    let plates: [GlowPlate] = scene.sheets.compactMap { sheet in
        #if WATER
        return GlowPlate(sheet, isOver: both && sheet.kind == GlowSheet.Kind.lights, isUnder: both && sheet.kind == GlowSheet.Kind.chances, on: painter.device)
        #else
        return GlowPlate(sheet, isOver: both && sheet.kind == GlowSheet.Kind.lights, on: painter.device)
        #endif
    }
    painter.show(plates, stillFrom: scene.stillFrom)
    painter.refused = { print("REFUSED while drawing") }
    return painter
}

/// One frame as the engine draws one: the painter is asked before the map's pass and in it. The milliseconds the graphics took.
func frame(
    _ painter: GlowPainter, _ view: GlowView, _ look: MapLook, on picture: any MTLTexture, _ depth: any MTLTexture, clears: Bool, lays: Bool = true
) -> Double {
    guard let commands = queue.makeCommandBuffer() else { end("no commands") }
    painter.gather(view, look: look, on: GlowSurface.usual, in: commands)
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = picture
    pass.colorAttachments[0].loadAction = clears ? .clear : .load
    pass.colorAttachments[0].storeAction = .store
    pass.colorAttachments[0].clearColor = MTLClearColor(red: 238.0 / 255, green: 240.0 / 255, blue: 242.0 / 255, alpha: 1)
    pass.depthAttachment.texture = depth
    pass.depthAttachment.loadAction = .clear
    pass.depthAttachment.storeAction = .dontCare
    pass.stencilAttachment.texture = depth
    pass.stencilAttachment.loadAction = .clear
    pass.stencilAttachment.storeAction = .dontCare
    guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { end("no pass") }
    if lays {
        painter.cover(with: encoder, width: picture.width, height: picture.height)
        painter.lay(with: encoder, width: picture.width, height: picture.height)
    }
    encoder.endEncoding()
    commands.commit()
    commands.waitUntilCompleted()
    if let error = commands.error {
        print("THE GRAPHICS SAY: \(error)")
    }
    return (commands.gpuEndTime - commands.gpuStartTime) * 1000
}

let families: [(String, MTLGPUFamily)] = [("2", .apple2), ("3", .apple3), ("4", .apple4), ("5", .apple5), ("6", .apple6), ("7", .apple7), ("8", .apple8), ("9", .apple9)]
print("the graphics: \(device.name), Apple: " + families.filter { device.supportsFamily($0.1) }.map { $0.0 }.joined(separator: " "))

let home = (lat: 37.7, lon: -95.8)
let lake = (lat: 41.5, lon: -82.0)
let shore = (lat: 41.35, lon: -81.55)

switch words[1] {
case "day":
    guard words.count > 5 else { end("five words are needed") }
    let works: GlowWorks = made(words[4])
    let sights: [(name: String, lights: String, ground: String, at: (lat: Double, lon: Double), zoom: Double)] = [
        (name: "a-2.3", lights: "t291", ground: "z2.3", at: home, zoom: 2.3), (name: "a-4", lights: "t291", ground: "z4", at: lake, zoom: 4),
        (name: "f-6", lights: "t291", ground: "z6", at: lake, zoom: 6), (name: "a-7", lights: "t291", ground: "pair7", at: shore, zoom: 7),
        (name: "f-8.6", lights: "t291", ground: "pair8.6", at: shore, zoom: 8.6),
        (name: "b-2.3", lights: "storm", ground: "z2.3", at: home, zoom: 2.3), (name: "b-4", lights: "storm", ground: "z4", at: lake, zoom: 4),
        (name: "b-6", lights: "storm", ground: "z6", at: lake, zoom: 6), (name: "b-7", lights: "storm", ground: "pair7", at: shore, zoom: 7),
        (name: "b-8.6", lights: "storm", ground: "pair8.6", at: shore, zoom: 8.6),
        (name: "c-7", lights: "town", ground: "pair7", at: shore, zoom: 7), (name: "d-4", lights: "lone", ground: "z4", at: lake, zoom: 4),
        (name: "e-2.3", lights: "chance", ground: "z2.3", at: home, zoom: 2.3), (name: "e-4", lights: "chance", ground: "z4", at: lake, zoom: 4),
        (name: "g-4", lights: "both", ground: "z4", at: lake, zoom: 4),
        // The ground from the app's own outlines, with the coast as the map's engine fills it.
        (name: "true-b-6", lights: "storm", ground: "true6", at: lake, zoom: 6), (name: "true-b-7", lights: "storm", ground: "true7", at: shore, zoom: 7),
        (name: "true-f-6", lights: "t291", ground: "true6", at: lake, zoom: 6), (name: "true-a-7", lights: "t291", ground: "true7", at: shore, zoom: 7),
        // Narrow waters between two full shores: no school stands in the middle of them.
        (name: "sound-4", lights: "sound", ground: "sound4", at: (lat: 40.95, lon: -73.3), zoom: 4),
        (name: "sound-5.5", lights: "sound", ground: "sound5.5", at: (lat: 40.95, lon: -73.3), zoom: 5.5),
        (name: "bay-5.5", lights: "bay", ground: "bay5.5", at: (lat: 37.75, lon: -122.25), zoom: 5.5),
        // Towns of 60 to 1,500 schools with three more a little off each: none of those may be dry.
        (name: "beside-3", lights: "beside", ground: "plain", at: (lat: 40, lon: -90), zoom: 3), (name: "beside-4", lights: "beside", ground: "plain", at: (lat: 40, lon: -90), zoom: 4),
        (name: "beside-5", lights: "beside", ground: "plain", at: (lat: 40, lon: -90), zoom: 5),
    ]
    try? FileManager.default.createDirectory(atPath: words[5], withIntermediateDirectories: true)
    for sight in sights {
        guard let map = read(words[3] + "/" + sight.ground + ".png") else { end("no map " + sight.ground) }
        let own: GlowPainter = painter(lights(words[2] + "/" + sight.lights + ".txt").live, works)
        let picture = surface(.bgra8Unorm, map.width, map.height, .shared)
        let depth = surface(.depth32Float_stencil8, map.width, map.height, .private)
        let whole = MTLRegionMake2D(0, 0, map.width, map.height)
        picture.replace(region: whole, mipmapLevel: 0, withBytes: map.pixels, bytesPerRow: map.width * 4)
        let took: Double = frame(own, camera(sight.at.lat, sight.at.lon, sight.zoom, map.width, map.height), MapLook.pale, on: picture, depth, clears: false)
        var out = [UInt8](repeating: 0, count: map.pixels.count)
        picture.getBytes(&out, bytesPerRow: map.width * 4, from: whole, mipmapLevel: 0)
        write(out, map.width, map.height, map.space, to: words[5] + "/" + sight.name + ".png")
        print(String(format: "DAY %@ drawn, %.2f ms", sight.name, took))
    }
case "night":
    guard words.count > 4 else { end("four words are needed") }
    let works: GlowWorks = made(words[3])
    let (width, height) = (1206, 2622)
    // A ground with something on it: the light is laid over what is there.
    var ground = [UInt8](repeating: 255, count: width * height * 4)
    for y in 0..<height {
        for x in 0..<width {
            let gray = UInt8((x * 7 + y * 13) % 61)
            let at: Int = (y * width + x) * 4
            (ground[at], ground[at + 1], ground[at + 2]) = (gray, gray, gray)
        }
    }
    try? FileManager.default.createDirectory(atPath: words[4], withIntermediateDirectories: true)
    for name in ["storm", "t291", "lone", "town", "chance", "both"] {
        let (live, places) = lights(words[2] + "/" + name + ".txt")
        for zoom in [2.3, 3, 4, 5, 6, 7, 8.6, 9.5, 10.7, 12] {
            // Close in the middle is one of the places themselves, or nothing would be lit there.
            let near = places.min { hypot($0.lat - shore.lat, $0.lon - shore.lon) < hypot($1.lat - shore.lat, $1.lon - shore.lon) } ?? MapPlace(lat: 0, lon: 0)
            let at = zoom < 8 ? lake : (lat: near.lat, lon: near.lon)
            let own: GlowPainter = painter(live, works)
            let picture = surface(.bgra8Unorm, width, height, .shared)
            let depth = surface(.depth32Float_stencil8, width, height, .private)
            let whole = MTLRegionMake2D(0, 0, width, height)
            picture.replace(region: whole, mipmapLevel: 0, withBytes: ground, bytesPerRow: width * 4)
            _ = frame(own, camera(at.lat, at.lon, zoom, width, height), MapLook.dark, on: picture, depth, clears: false)
            var out = [UInt8](repeating: 0, count: ground.count)
            picture.getBytes(&out, bytesPerRow: width * 4, from: whole, mipmapLevel: 0)
            var lit = 0
            for one in stride(from: 0, to: out.count, by: 4) where out[one] != ground[one] || out[one + 1] != ground[one + 1] || out[one + 2] != ground[one + 2] {
                lit += 1
            }
            try? Data(out).write(to: URL(fileURLWithPath: words[4] + "/" + name + "-" + String(zoom) + ".raw"))
            print("NIGHT \(name) \(zoom): \(lit) pixels of light")
        }
    }
case "time":
    guard words.count > 4 else { end("four words are needed") }
    let works: GlowWorks = made(words[3])
    let (width, height) = (1206, 2622)
    let picture = surface(.bgra8Unorm, width, height, .private)
    let depth = surface(.depth32Float_stencil8, width, height, .private)
    for name in ["none", "storm", "t291", "chance", "both"] {
        let (live, places) = lights(words[2] + "/" + name + ".txt")
        let own: GlowPainter = painter(live, works)
        for zoom in name == "storm" ? [2.3, 3, 4, 5, 6, 7, 8, 9] : [2.3, 4, 6] {
            // The place whose view holds the most lights, for that is the frame to be afraid of.
            let world: Double = 512 * pow(2, zoom)
            let spots: [SIMD2<Double>] = places.map { SIMD2(mercatorXFromLng($0.lon) * world, mercatorYFromLat($0.lat) * world) }
            var best = (at: lake, count: -1)
            for index in stride(from: 0, to: places.count, by: max(1, places.count / 400)) {
                let middle: SIMD2<Double> = spots[index]
                var count = 0
                for spot in spots where abs(spot.x - middle.x) < 201 && abs(spot.y - middle.y) < 437 {
                    count += 1
                }
                if count > best.count {
                    best = (at: (lat: places[index].lat, lon: places[index].lon), count: count)
                }
            }
            for (part, lays) in [("whole", true), ("gathering", false)] {
                for look in [MapLook.pale, MapLook.dark] where lays || look == MapLook.pale {
                    var took: [Double] = []
                    for step in 0..<130 {
                        // Another camera in every frame, as under a finger, or the light would be kept.
                        let turn: Double = sin(Double(step) / 9)
                        let view: GlowView = camera(best.at.lat, best.at.lon, zoom + 0.02 * turn, width, height)
                        took.append(frame(own, view, look, on: picture, depth, clears: true, lays: lays))
                    }
                    let sorted: [Double] = took.dropFirst(20).sorted()
                    let (middle, slow) = (sorted[sorted.count / 2], sorted[sorted.count * 9 / 10])
                    print(String(format: "TIME %@ %@ %.1f %@ %@ %.3f %.3f %.3f %d", words[4], name, zoom, look == MapLook.dark ? "night" : "day", part, middle, sorted[0], slow, best.count))
                }
            }
        }
    }
case "programs":
    let whole: String = shaders(words[2])
    var all: [Double] = []
    for _ in 0..<7 {
        // Never seen before, or the system would hand out what it kept.
        let text: String = whole + "\nconstant float NEVER = 0." + String(Int.random(in: 100_000...999_999)) + ";\nfragment float4 never_\(Int.random(in: 1...999_999))_fragment() { return float4(NEVER); }\n"
        let start: Double = ProcessInfo.processInfo.systemUptime
        _ = try? GlowWorks.made(device, for: GlowSurface.usual, text: text)
        all.append((ProcessInfo.processInfo.systemUptime - start) * 1000)
    }
    print("PROGRAMS \(words[3]): " + all.map { String(format: "%.0f", $0) }.joined(separator: " ") + " ms")
case "same":
    guard words.count > 4 else { end("four words are needed") }
    var (same, other, most, apart) = (0, 0, 0, 0)
    for name in ((try? FileManager.default.contentsOfDirectory(atPath: words[2])) ?? []).sorted() {
        guard let one = FileManager.default.contents(atPath: words[2] + "/" + name), let two = FileManager.default.contents(atPath: words[3] + "/" + name) else {
            print("SAME \(words[4]): no \(name) in both")
            continue
        }
        if one == two {
            same += 1
            continue
        }
        other += 1
        let (first, second) = ([UInt8](one), [UInt8](two))
        var said: [String] = []
        for at in 0..<min(first.count, second.count) where first[at] != second[at] {
            apart += 1
            most = max(most, abs(Int(first[at]) - Int(second[at])))
            if said.count < 8 {
                said.append("x\(at / 4 % 1206) y\(at / 4 / 1206) \(["b", "g", "r", "a"][at % 4]) \(first[at])>\(second[at])")
            }
        }
        print("SAME \(words[4]) \(name): " + said.joined(separator: ", "))
    }
    print("SAME \(words[4]): \(same) pictures the same to the last bit, \(other) not; \(apart) numbers differ, by \(most) of 255 at most")
default:
    end("not a word I know: " + words[1])
}
