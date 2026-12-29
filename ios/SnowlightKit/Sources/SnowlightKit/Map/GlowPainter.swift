// The light of the map's schools, drawn by the phone's graphics as the site draws it (web/src/map/glow): the light of each
// lit school is added up in pictures of its own, spread, toned down and laid over the map in one draw. The sums are
// SnowlightCore's (State/GlowFrame.swift), the programs those of Glow/glow.msl; this file only hands the one to the other.
//
// When in a frame. The engine draws the whole map in one render pass, and inside a pass no other can be opened. But it asks each
// layer of an app's own twice: once before that pass (MLNCustomStyleLayer's preDraw), when its command buffer is there and no
// encoder of it is open, and once inside (draw). So the light is gathered and spread in passes of the engine's own command
// buffer at the first call, and laid on the map with the engine's own encoder at the second. One buffer, so the light is always
// that of the same frame's camera, nothing waits, and the simulator and an iPhone go the same way
// (render_custom_layer.cpp and renderer_impl.cpp at ios-v7.1.0).
//
// By day the same light is water (State/GlowWater.swift): gathered in small round spots, spread by one halving and one blur, and laid
// on the map by a program of its own. The marks close up are the same in both.
//
// What it costs. The pictures are as big as the map at no more than two pixels a point, in half as many again for the spreading,
// and stay as they are from frame to frame; nothing is made in a frame but where the map has another size. A frame that shows
// the same lights from the same camera, as when a street tile comes in, lays the light it has. The lights are packed and handed
// to the graphics off the main thread (`GlowPlate`), and drawn as points, all in one call.

import Metal
import SnowlightCore

/// The kind of picture the engine draws the map on.
struct GlowSurface: Equatable {
    let color: MTLPixelFormat
    let depth: MTLPixelFormat
    let stencil: MTLPixelFormat
    let samples: Int

    /// As the engine makes its own (MLNMapView+Metal.mm at ios-v7.1.0).
    static let usual = GlowSurface(color: .bgra8Unorm, depth: .depth32Float_stencil8, stencil: .depth32Float_stencil8, samples: 1)

    init(color: MTLPixelFormat, depth: MTLPixelFormat, stencil: MTLPixelFormat, samples: Int) {
        self.color = color
        self.depth = depth
        self.stencil = stencil
        self.samples = samples
    }

    init?(_ pass: MTLRenderPassDescriptor) {
        guard let texture = pass.colorAttachments[0].texture else {
            return nil
        }
        color = texture.pixelFormat
        depth = pass.depthAttachment.texture?.pixelFormat ?? .invalid
        stencil = pass.stencilAttachment.texture?.pixelFormat ?? .invalid
        samples = texture.sampleCount
    }
}

/// The programs, for one kind of surface.
struct GlowWorks {
    let surface: GlowSurface
    let light: any MTLRenderPipelineState
    let halve: any MTLRenderPipelineState
    let add: any MTLRenderPipelineState
    let blur: any MTLRenderPipelineState
    let blurOver: any MTLRenderPipelineState
    let night: any MTLRenderPipelineState
    let nightOver: any MTLRenderPipelineState
    let day: any MTLRenderPipelineState
    let mark: any MTLRenderPipelineState
    let cover: any MTLRenderPipelineState
    /// Neither the depth nor the stencil of the map is asked or changed.
    let through: any MTLDepthStencilState

    /// What the light is added up in: four numbers a pixel, one a status, each able to hold far more than a screen shows.
    static let light: MTLPixelFormat = .rgba16Float

    /// How what is drawn meets what is there: its own share and the other's; and whether the map's alpha stays.
    private struct Meeting {
        let own: MTLBlendFactor
        let other: MTLBlendFactor
        let keepsAlpha: Bool
    }

    private static let adding = Meeting(own: .one, other: .one, keepsAlpha: false)
    private static let weighing = Meeting(own: .one, other: .blendColor, keepsAlpha: false)
    private static let screening = Meeting(own: .one, other: .oneMinusSourceColor, keepsAlpha: true)
    private static let covering = Meeting(own: .one, other: .oneMinusSourceAlpha, keepsAlpha: true)

    /// Compiles the programs' text. It takes some tenths of a second the first time, so never on the main thread. Throws where
    /// these graphics cannot do it.
    static func made(_ device: any MTLDevice, for surface: GlowSurface, text: String) throws -> GlowWorks {
        let library = try device.makeLibrary(source: text, options: nil)
        func program(_ vertex: String, _ fragment: String, on format: MTLPixelFormat?, _ meeting: Meeting?) throws -> any MTLRenderPipelineState {
            let made = MTLRenderPipelineDescriptor()
            made.vertexFunction = library.makeFunction(name: vertex)
            made.fragmentFunction = library.makeFunction(name: fragment)
            let picture: MTLRenderPipelineColorAttachmentDescriptor = made.colorAttachments[0]
            picture.pixelFormat = format ?? surface.color
            if format == nil {
                made.depthAttachmentPixelFormat = surface.depth
                made.stencilAttachmentPixelFormat = surface.stencil
                made.rasterSampleCount = surface.samples
            }
            if let meeting = meeting {
                picture.isBlendingEnabled = true
                picture.sourceRGBBlendFactor = meeting.own
                picture.destinationRGBBlendFactor = meeting.other
                picture.sourceAlphaBlendFactor = meeting.keepsAlpha ? .zero : meeting.own
                picture.destinationAlphaBlendFactor = meeting.keepsAlpha ? .one : meeting.other == .blendColor ? .blendAlpha : meeting.other
            }
            return try device.makeRenderPipelineState(descriptor: made)
        }
        let whole = MapNames.glowWhole
        guard let through = device.makeDepthStencilState(descriptor: MTLDepthStencilDescriptor()) else {
            throw GlowRefusal.noState
        }
        let day: any MTLRenderPipelineState
        do {
            // It reads the map under it back, to keep off the sea, the lakes and the ground beyond the country.
            day = try program(whole, MapNames.glowDay, on: nil, nil)
        } catch {
            #if DEBUG
            Tour.noteNoLight(error)
            #endif
            day = try program(whole, MapNames.glowDayEverywhere, on: nil, covering)
        }
        return GlowWorks(
            surface: surface,
            light: try program(MapNames.glowLightVertex, MapNames.glowLight, on: GlowWorks.light, adding),
            halve: try program(whole, MapNames.glowHalve, on: GlowWorks.light, nil),
            add: try program(whole, MapNames.glowAdd, on: GlowWorks.light, weighing),
            blur: try program(whole, MapNames.glowBlur, on: GlowWorks.light, nil),
            blurOver: try program(whole, MapNames.glowBlur, on: GlowWorks.light, adding),
            night: try program(whole, MapNames.glowNight, on: nil, screening),
            nightOver: try program(whole, MapNames.glowNight, on: nil, covering),
            day: day,
            mark: try program(MapNames.glowMarkVertex, MapNames.glowMark, on: nil, covering),
            cover: try program(MapNames.glowCoverVertex, MapNames.glowCover, on: nil, covering),
            through: through
        )
    }
}

/// Why these graphics draw no light.
enum GlowRefusal: Error {
    case noText
    case noState
}

/// One sheet of lights as the graphics have it.
final class GlowPlate {
    let sheet: GlowSheet
    let lights: any MTLBuffer
    /// How far each of them is one of few.
    let few: any MTLBuffer
    private let night: GlowLook
    private let day: GlowLook
    /// The frame it is drawn for, from the engine's first call to its second, and what its pictures hold the light of.
    var frame: GlowFrame?
    var held: GlowView?
    var heldLook: MapLook?

    /// Hands the lights over: some hundred kilobytes, copied once. Nil where the graphics have no room for them.
    init?(_ sheet: GlowSheet, isOver: Bool, isUnder: Bool, on device: any MTLDevice) {
        let bytes: Int = sheet.packed.count * MemoryLayout<SIMD4<Float>>.stride
        guard bytes > 0, let lights = device.makeBuffer(bytes: sheet.packed, length: bytes, options: .storageModeShared),
              let few = device.makeBuffer(bytes: sheet.few, length: bytes / 2, options: .storageModeShared) else {
            return nil
        }
        self.sheet = sheet
        self.lights = lights
        self.few = few
        night = GlowLook(MapLook.dark, sheet.kind, overChances: isOver)
        day = GlowLook(MapLook.pale, sheet.kind, overChances: isOver, underPosted: isUnder)
    }

    func look(_ look: MapLook) -> GlowLook {
        look == MapLook.dark ? night : day
    }
}

/// The pictures one sheet's light is gathered and spread on: the light's own, each next one half as wide and high, and one more
/// beside the step it is blurred in. They stay as they are until the map has another size.
final class GlowCanvas {
    private var width = 0
    private var height = 0
    private(set) var steps: [any MTLTexture] = []
    private var fresh: [MTLRenderPassDescriptor] = []
    private var more: [MTLRenderPassDescriptor] = []
    private var asides: [Int: (picture: any MTLTexture, pass: MTLRenderPassDescriptor)] = [:]

    /// Makes what a frame lacks. False where there is no room for it.
    func fit(_ frame: GlowFrame, on device: any MTLDevice) -> Bool {
        if frame.width != width || frame.height != height {
            width = frame.width
            height = frame.height
            steps = []
            fresh = []
            more = []
            asides = [:]
        }
        let wanted = frame.pictures
        while steps.count <= wanted.halved {
            let step: Int = steps.count
            guard let picture = GlowCanvas.picture(frame.size(step), on: device) else {
                return false
            }
            steps.append(picture)
            fresh.append(GlowCanvas.pass(on: picture, step == 0 ? .clear : .dontCare))
            more.append(GlowCanvas.pass(on: picture, .load))
        }
        if let step = wanted.aside, asides[step] == nil {
            guard let picture = GlowCanvas.picture(frame.size(step), on: device) else {
                return false
            }
            asides[step] = (picture: picture, pass: GlowCanvas.pass(on: picture, .clear))
        }
        return true
    }

    /// The pass that fills a step anew, the one that adds to it, and the picture beside it with its own.
    func filling(_ step: Int) -> MTLRenderPassDescriptor {
        fresh[step]
    }

    func adding(to step: Int) -> MTLRenderPassDescriptor {
        more[step]
    }

    func aside(_ step: Int) -> (picture: any MTLTexture, pass: MTLRenderPassDescriptor)? {
        asides[step]
    }

    private static func picture(_ size: (width: Int, height: Int), on device: any MTLDevice) -> (any MTLTexture)? {
        let made = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: GlowWorks.light, width: size.width, height: size.height, mipmapped: false)
        made.usage = [MTLTextureUsage.renderTarget, MTLTextureUsage.shaderRead]
        made.storageMode = .private
        return device.makeTexture(descriptor: made)
    }

    private static func pass(on picture: any MTLTexture, _ start: MTLLoadAction) -> MTLRenderPassDescriptor {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = picture
        pass.colorAttachments[0].loadAction = start
        pass.colorAttachments[0].storeAction = .store
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        return pass
    }
}

/// Draws the light. All of it on the main thread, where the engine draws.
final class GlowPainter {
    let device: any MTLDevice
    /// Nil until the programs are made.
    var works: GlowWorks?
    /// The sheets, in the order they are drawn, and from when on they do not move.
    private var plates: [GlowPlate] = []
    private var stillFrom = -Double.infinity
    private var canvases: [GlowSheet.Kind: GlowCanvas] = [:]
    /// Whether a school that has just closed comes in with its one pulse.
    var pulses = true
    /// Called when the engine draws on another kind of surface than the programs were made for, and when there is no room for the
    /// light's pictures.
    var turned: ((GlowSurface) -> Void)?
    var refused: (() -> Void)?
    private let start: Int64 = DeviceClock.forward()

    /// Nil on a phone without such graphics.
    init?() {
        guard let device = MTLCreateSystemDefaultDevice() else {
            return nil
        }
        self.device = device
    }

    /// Seconds since the painter was made: as small a number as can be, for the graphics' own are short.
    var now: Double {
        Double(DeviceClock.forward() - start) * 0.001
    }

    func show(_ plates: [GlowPlate], stillFrom: Double) {
        self.plates = plates
        self.stillFrom = stillFrom
        // The pictures of a map of chances are some twenty megabytes, and no use once that map is turned off.
        canvases = canvases.filter { kept in plates.contains { plate in plate.sheet.kind == kept.key } }
    }

    /// Whether the next frame is another one, with the map at rest.
    var isMoving: Bool {
        pulses && works != nil && now < stillFrom
    }

    /// Gives the pictures back, where the phone needs the room or the app is not seen: the next frame makes them anew.
    func rest() {
        canvases = [:]
        for plate in plates {
            plate.held = nil
        }
    }

    // Before the map's own pass ----------------------------------------------------------------------------------------------------

    /// Gathers and spreads the light for the frame the engine is about to draw.
    func gather(_ view: GlowView, look: MapLook, on surface: GlowSurface, in commands: any MTLCommandBuffer) {
        for plate in plates {
            plate.frame = nil
        }
        guard let works = works, !plates.isEmpty else {
            return
        }
        guard surface == works.surface else {
            self.works = nil
            turned?(surface)
            return
        }
        let now: Double = self.now
        let pulses: Bool = self.pulses && now < stillFrom
        for plate in plates {
            let frame = GlowFrame(view, look: plate.look(look), calm: plate.sheet.calm, hides: plate.sheet.hides)
            if frame.hasLight, pulses || plate.held != view || plate.heldLook != look {
                let canvas: GlowCanvas = canvases[plate.sheet.kind] ?? GlowCanvas()
                canvases[plate.sheet.kind] = canvas
                guard canvas.fit(frame, on: device), gather(plate, frame, on: canvas, now: now, pulses: pulses, works, commands) else {
                    refused?()
                    return
                }
                // A light that pulses is another one in the next frame.
                plate.held = pulses ? nil : view
                plate.heldLook = look
            }
            plate.frame = frame
        }
    }

    private func gather(
        _ plate: GlowPlate, _ frame: GlowFrame, on canvas: GlowCanvas, now: Double, pulses: Bool, _ works: GlowWorks, _ commands: any MTLCommandBuffer
    ) -> Bool {
        guard let gathering = commands.makeRenderCommandEncoder(descriptor: canvas.filling(0)) else {
            return false
        }
        var place: GlowPlace = frame.gathered(now: now, pulses: pulses)
        var light: GlowLight = frame.gathering
        var few: GlowFew = frame.few
        gathering.setRenderPipelineState(works.light)
        gathering.setVertexBuffer(plate.lights, offset: 0, index: 0)
        gathering.setVertexBytes(&place, length: MemoryLayout<GlowPlace>.stride, index: 1)
        gathering.setVertexBytes(&light, length: MemoryLayout<GlowLight>.stride, index: 2)
        gathering.setVertexBuffer(plate.few, offset: 0, index: 3)
        gathering.setVertexBytes(&few, length: MemoryLayout<GlowFew>.stride, index: 4)
        gathering.setFragmentBytes(&light, length: MemoryLayout<GlowLight>.stride, index: 0)
        gathering.drawPrimitives(type: .point, vertexStart: 0, vertexCount: plate.sheet.count)
        gathering.endEncoding()
        guard !frame.look.isFlat else {
            return spreadWater(plate, frame, on: canvas, works, commands)
        }
        guard frame.steps > 0 else {
            return true
        }
        // Halved, and halved again.
        for step in 1...frame.steps {
            guard let halving = commands.makeRenderCommandEncoder(descriptor: canvas.filling(step)) else {
                return false
            }
            GlowPainter.whole(halving, works.halve, frame.halving(step), from: canvas.steps[step - 1])
            halving.endEncoding()
        }
        // The blend's blur, along, on the picture beside its step.
        let blurred = frame.blurred(plate.sheet)
        if let step = frame.blurStep, let aside = canvas.aside(step) {
            guard let blurring = commands.makeRenderCommandEncoder(descriptor: aside.pass) else {
                return false
            }
            if GlowPainter.cut(blurring, to: blurred?.across, height: frame.size(step).height) {
                GlowPainter.whole(blurring, works.blur, frame.blurring(down: false), from: canvas.steps[step])
            }
            blurring.endEncoding()
        }
        // And added back from the smallest up, the blend on its way.
        for step in stride(from: frame.steps, to: 1, by: -1) {
            guard let adding = commands.makeRenderCommandEncoder(descriptor: canvas.adding(to: step - 1)) else {
                return false
            }
            let keeps = Float(frame.weight(step - 1))
            adding.setBlendColor(red: keeps, green: keeps, blue: keeps, alpha: keeps)
            GlowPainter.whole(adding, works.add, frame.adding(step), from: canvas.steps[step])
            if frame.blurStep == step - 1, let aside = canvas.aside(step - 1),
               GlowPainter.cut(adding, to: blurred?.down, height: frame.size(step - 1).height) {
                GlowPainter.whole(adding, works.blurOver, frame.blurring(down: true), from: aside.picture)
            }
            adding.endEncoding()
        }
        return true
    }

    /// The water's wide sum, of the narrow one just gathered: halved, and blurred along and down.
    private func spreadWater(_ plate: GlowPlate, _ frame: GlowFrame, on canvas: GlowCanvas, _ works: GlowWorks, _ commands: any MTLCommandBuffer) -> Bool {
        guard let aside = canvas.aside(1), let halving = commands.makeRenderCommandEncoder(descriptor: canvas.filling(1)) else {
            return false
        }
        GlowPainter.whole(halving, works.halve, frame.waterHalving, from: canvas.steps[0])
        halving.endEncoding()
        let blurred = frame.blurred(plate.sheet)
        let height: Int = frame.size(1).height
        guard let along = commands.makeRenderCommandEncoder(descriptor: aside.pass) else {
            return false
        }
        if GlowPainter.cut(along, to: blurred?.across, height: height) {
            GlowPainter.whole(along, works.blur, frame.waterBlurring(down: false), from: canvas.steps[1])
        }
        along.endEncoding()
        // Outside the box the picture stays as it was halved, and there it is empty.
        guard let down = commands.makeRenderCommandEncoder(descriptor: canvas.adding(to: 1)) else {
            return false
        }
        if GlowPainter.cut(down, to: blurred?.down, height: height) {
            GlowPainter.whole(down, works.blur, frame.waterBlurring(down: true), from: aside.picture)
        }
        down.endEncoding()
        return true
    }

    /// One picture drawn whole from another.
    private static func whole(_ encoder: any MTLRenderCommandEncoder, _ program: any MTLRenderPipelineState, _ look: GlowPass, from picture: any MTLTexture) {
        var look = look
        encoder.setRenderPipelineState(program)
        encoder.setFragmentBytes(&look, length: MemoryLayout<GlowPass>.stride, index: 0)
        encoder.setFragmentTexture(picture, index: 0)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    }

    /// Keeps what is drawn next to a box, or to nothing where that is empty; without a box it is the whole picture.
    private static func cut(_ encoder: any MTLRenderCommandEncoder, to box: GlowBox?, height: Int) -> Bool {
        guard let box = box else {
            return true
        }
        guard !box.isEmpty else {
            return false
        }
        let cut = box.cut(height: height)
        encoder.setScissorRect(MTLScissorRect(x: cut.x, y: cut.y, width: cut.width, height: cut.height))
        return true
    }

    // Inside the map's own pass ----------------------------------------------------------------------------------------------------

    /// The map's own pass while the light is laid on it.
    private struct Open {
        let encoder: any MTLRenderCommandEncoder
        let width: Int
        let height: Int
        let now: Double
        let pulses: Bool

        /// Draws on the map with so many pixels round it, for a mark whose middle is just outside.
        func reach(_ pixels: Int) {
            encoder.setViewport(MTLViewport(
                originX: Double(-pixels), originY: Double(-pixels), width: Double(width + 2 * pixels), height: Double(height + 2 * pixels), znear: 0, zfar: 1
            ))
        }

        /// Draws every light of a sheet as a small picture of its own.
        func each(_ plate: GlowPlate, _ frame: GlowFrame, _ program: any MTLRenderPipelineState) {
            var place: GlowPlace = frame.laid(now: now, pulses: pulses)
            reach(frame.reach)
            encoder.setRenderPipelineState(program)
            encoder.setVertexBuffer(plate.lights, offset: 0, index: 0)
            encoder.setVertexBytes(&place, length: MemoryLayout<GlowPlace>.stride, index: 1)
            encoder.drawPrimitives(type: .point, vertexStart: 0, vertexCount: plate.sheet.count)
        }
    }

    /// The pass, ready to be drawn in: the engine has left its own cuts and depths in it, and sets them anew after.
    private func open(_ encoder: any MTLRenderCommandEncoder, _ works: GlowWorks, width: Int, height: Int) -> Open {
        let now: Double = self.now
        encoder.setCullMode(.none)
        encoder.setTriangleFillMode(.fill)
        encoder.setDepthStencilState(works.through)
        encoder.setScissorRect(MTLScissorRect(x: 0, y: 0, width: width, height: height))
        return Open(encoder: encoder, width: width, height: height, now: now, pulses: pulses && now < stillFrom)
    }

    /// Covers the plain dots of all the lit schools, right over those dots and so under the lines and names the light lies over.
    func cover(with encoder: any MTLRenderCommandEncoder, width: Int, height: Int) {
        guard let works = works, plates.contains(where: { $0.frame?.covers != nil }) else {
            return
        }
        let pass: Open = open(encoder, works, width: width, height: height)
        for plate in plates {
            if let frame = plate.frame, var cover = frame.covers {
                encoder.setVertexBytes(&cover, length: MemoryLayout<GlowCover>.stride, index: 2)
                encoder.setFragmentBytes(&cover, length: MemoryLayout<GlowCover>.stride, index: 0)
                pass.each(plate, frame, works.cover)
            }
        }
        pass.reach(0)
    }

    /// Lays the light gathered for this frame on the map, whose picture is so many pixels wide and high.
    func lay(with encoder: any MTLRenderCommandEncoder, width: Int, height: Int) {
        guard let works = works, plates.contains(where: { $0.frame != nil }) else {
            return
        }
        let pass: Open = open(encoder, works, width: width, height: height)
        for plate in plates {
            guard let frame = plate.frame else {
                continue
            }
            if frame.hasLight, let canvas = canvases[plate.sheet.kind], canvas.steps.count > frame.pictures.halved {
                pass.reach(0)
                if var water = frame.water {
                    encoder.setRenderPipelineState(works.day)
                    encoder.setFragmentBytes(&water, length: MemoryLayout<GlowWater>.stride, index: 0)
                } else {
                    var laying: GlowLaying = frame.laying
                    encoder.setRenderPipelineState(frame.look.isOver ? works.nightOver : works.night)
                    encoder.setFragmentBytes(&laying, length: MemoryLayout<GlowLaying>.stride, index: 0)
                }
                encoder.setFragmentTexture(canvas.steps[0], index: 0)
                encoder.setFragmentTexture(canvas.steps[min(1, frame.pictures.halved)], index: 1)
                encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            }
            if frame.hasMarks {
                var marks: GlowMarks = frame.marks
                encoder.setVertexBytes(&marks, length: MemoryLayout<GlowMarks>.stride, index: 2)
                encoder.setFragmentBytes(&marks, length: MemoryLayout<GlowMarks>.stride, index: 0)
                pass.each(plate, frame, works.mark)
            }
        }
        pass.reach(0)
    }
}
