// A try, on one branch only: the app's own painter (Map/GlowPainter.swift, copied here by native.sh as it is) on the graphics of the
// Mac itself and not of a simulator, which cannot read a picture back while it draws on it. An iPhone can, and by day the light
// keeps off the sea by that. The map under the light is the picture the simulator gave of the same place with no lights, and the
// lights are the same made-up ones: TEST LIGHTS, NOT REAL.
//
//     native <the site's files.json> <points.bin> <folder with numbers.msl and glow.msl> <out/real> <where to> [<folder of lights>]
//     native programs <folder with numbers.msl and glow.msl> <a word for this start>     how long the programs take, and what waits for them

import CoreGraphics
import Foundation
import ImageIO
import Metal
import SnowlightCore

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
if words.count == 4, words[1] == "programs" {
    programs(words[2], words[3])
    exit(0)
}
guard words.count >= 6 else { end("five words are needed") }
let written = words.count > 6 ? words[6] : ""
guard let list = FileManager.default.contents(atPath: words[1]), let site = SiteFiles.decode(list),
      let bytes = FileManager.default.contents(atPath: words[2]), let points = SchoolPoints.decode(bytes, of: site) else {
    end("no places")
}
guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { end("no graphics") }
let families: [(String, MTLGPUFamily)] = [("2", .apple2), ("3", .apple3), ("4", .apple4), ("5", .apple5), ("6", .apple6), ("7", .apple7), ("8", .apple8), ("9", .apple9)]
print("the graphics: \(device.name), Apple: " + families.filter { device.supportsFamily($0.1) }.map { $0.0 }.joined(separator: " "))
let numbers = try String(contentsOfFile: words[3] + "/numbers.msl", encoding: .utf8)
let programs = try String(contentsOfFile: words[3] + "/glow.msl", encoding: .utf8)
let works: GlowWorks
do {
    works = try GlowWorks.made(device, for: GlowSurface.usual, text: numbers + programs)
} catch {
    end("the programs: \(error)")
}
print("the programs are made (a line with REFUSED above means: by day the light reads nothing back here either)")

func lights(_ kind: String) -> MapLive {
    var lists: [[(school: Int, place: MapPlace)]] = [[(school: Int, place: MapPlace)]](repeating: [], count: 7)
    for (school, place) in points.each.enumerated() {
        let code: Int? = kind == "storm" ? TestLights.storm(place) : kind == "town" ? TestLights.town(place, school: school) : kind == "chances" ? TestLights.chance(place) : nil
        if let code = code {
            lists[code].append((school: school, place: place))
        }
    }
    if TestLights.isListed(kind) {
        lists = TestLights.listed((try? String(contentsOfFile: written + "/" + kind + ".txt", encoding: .utf8)) ?? "")
    }
    if kind == "lone" {
        for (at, one) in TestLights.lone.enumerated() {
            lists[one.code].append((school: at, place: MapPlace(lat: one.lat, lon: one.lon)))
        }
    }
    return MapLive.tried(lists)
}

func camera(_ lat: Double, _ lon: Double, _ zoom: Double, _ width: Int, _ height: Int) -> GlowView {
    let size = SIMD2(Double(width) / 3, Double(height) / 3)
    let world: Double = 512 * pow(2, zoom)
    let x: Double = (lon + 180) / 360
    let y: Double = (1 - log(tan(Double.pi / 4 + lat * Double.pi / 360)) / Double.pi) / 2
    let matrix = GlowMatrix(
        x: SIMD4(2 / size.x * world, 0, 0, 0), y: SIMD4(0, -2 / size.y * world, 0, 0), z: SIMD4(0, 0, 1, 0),
        w: SIMD4(-x * world * 2 / size.x, y * world * 2 / size.y, 0, 1)
    )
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

func painter(_ live: MapLive) -> GlowPainter {
    guard let painter = GlowPainter() else { end("no painter") }
    painter.works = works
    painter.pulses = false
    let scene = GlowScene(live, after: nil, now: 0)
    let plates: [GlowPlate] = scene.sheets.compactMap { sheet in
        GlowPlate(sheet, isOver: scene.sheets.count > 1 && sheet.kind == GlowSheet.Kind.lights, on: painter.device)
    }
    painter.show(plates, stillFrom: scene.stillFrom)
    painter.refused = { print("REFUSED while drawing") }
    return painter
}

/// One frame as the engine draws one: the painter is asked before the map's pass and in it. The milliseconds the graphics took.
func frame(_ painter: GlowPainter, _ view: GlowView, _ look: MapLook, on picture: any MTLTexture, _ depth: any MTLTexture, clears: Bool) -> Double {
    guard let commands = queue.makeCommandBuffer() else { end("no commands") }
    painter.gather(view, look: look, on: GlowSurface.usual, in: commands)
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = picture
    pass.colorAttachments[0].loadAction = clears ? .clear : .load
    pass.colorAttachments[0].storeAction = .store
    pass.depthAttachment.texture = depth
    pass.depthAttachment.loadAction = .clear
    pass.depthAttachment.storeAction = .dontCare
    pass.stencilAttachment.texture = depth
    pass.stencilAttachment.loadAction = .clear
    pass.stencilAttachment.storeAction = .dontCare
    guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { end("no pass") }
    painter.cover(with: encoder, width: picture.width, height: picture.height)
    painter.lay(with: encoder, width: picture.width, height: picture.height)
    encoder.endEncoding()
    commands.commit()
    commands.waitUntilCompleted()
    if let error = commands.error {
        print("THE GRAPHICS SAY: \(error)")
    }
    return (commands.gpuEndTime - commands.gpuStartTime) * 1000
}

let sights: [(at: String, lat: Double, lon: Double, zoom: Double)] = [
    (at: "z2.3", lat: 37.7, lon: -95.8, zoom: 2.3), (at: "z2.6", lat: 40.6, lon: -84, zoom: 2.6), (at: "z3", lat: 41, lon: -83, zoom: 3),
    (at: "z4", lat: 41.5, lon: -82, zoom: 4), (at: "z5", lat: 41.5, lon: -82, zoom: 5), (at: "z6", lat: 41.5, lon: -82, zoom: 6), (at: "z7", lat: 41.5, lon: -82, zoom: 7),
] + [6.5, 7, 7.5, 8, 8.3, 8.6].map { (at: "pair" + String(format: $0 == $0.rounded() ? "%.0f" : "%.1f", $0), lat: 41.35, lon: -81.55, zoom: $0) }
for kind in ["t12", "t60", "t291", "t1000", "s1000", "s2000", "storm", "t6351", "town", "lone", "chances"] {
    let live = lights(kind)
    var drawn: [String: [UInt8]] = [:]
    for asTheSite in [false, true] {
        GlowTried.asTheSite = asTheSite
        for (name, look) in [("light", MapLook.pale), ("dark", MapLook.dark)] {
            let own = painter(live)
            try? FileManager.default.createDirectory(atPath: words[5] + "/" + name, withIntermediateDirectories: true)
            for sight in sights {
                let ground = words[4] + "/" + name + "/empty-" + sight.at + ".png"
                guard let map = read(ground) else {
                    print("no map: " + ground)
                    continue
                }
                let picture = surface(.bgra8Unorm, map.width, map.height, .shared)
                let depth = surface(.depth32Float_stencil8, map.width, map.height, .private)
                let whole = MTLRegionMake2D(0, 0, map.width, map.height)
                picture.replace(region: whole, mipmapLevel: 0, withBytes: map.pixels, bytesPerRow: map.width * 4)
                _ = frame(own, camera(sight.lat, sight.lon, sight.zoom, map.width, map.height), look, on: picture, depth, clears: false)
                var out = [UInt8](repeating: 0, count: map.pixels.count)
                picture.getBytes(&out, bytesPerRow: map.width * 4, from: whole, mipmapLevel: 0)
                write(out, map.width, map.height, map.space, to: words[5] + "/" + name + "/" + kind + (asTheSite ? "-was-" : "-") + sight.at + ".png")
                let key = name + sight.at
                if let before = drawn[key] {
                    var most = 0
                    var many = 0
                    for at in out.indices where out[at] != before[at] {
                        most = max(most, abs(Int(out[at]) - Int(before[at])))
                        many += 1
                    }
                    print("SAY \(kind) \(name) \(sight.at): against the light as it was, the most a number differs by \(most) of 255, \(many) numbers differ")
                } else {
                    drawn[key] = out
                }
            }
        }
    }
}
GlowTried.asTheSite = false
print("the pictures are made")

// What the light alone costs these graphics, with the camera another one in every frame: from zoom 2.3 to 6 and back.
for kind in ["none", "t60", "t291", "t1000", "storm", "chances", "none", "t291", "storm"] {
    let live = lights(kind)
    for (name, look) in [("light", MapLook.pale), ("dark", MapLook.dark)] {
        let own = painter(live)
        let picture = surface(.bgra8Unorm, 1206, 2622, .private)
        let depth = surface(.depth32Float_stencil8, 1206, 2622, .private)
        var took: [Double] = []
        for step in 0..<300 {
            let zoom: Double = 4.15 - 1.85 * cos(Double(step) / 150 * Double.pi)
            took.append(frame(own, camera(40.44, -79.99, zoom, 1206, 2622), look, on: picture, depth, clears: true))
        }
        let sorted = took.dropFirst(20).sorted()
        print(String(format: "%@ %@: middle %.3f ms, 95%% under %.3f, most %.3f", kind, name, sorted[sorted.count / 2], sorted[sorted.count * 95 / 100], sorted[sorted.count - 1]))
    }
}
print("the end")
