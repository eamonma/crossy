// Draws the floor in Metal. The puzzles are painted once, on the phone's graphics chip, and a frame is a few
// rows of numbers for each thing that is there. The scene is drawn first, and the crystal over it, which is
// given that scene to look at. Nothing here knows of a view, so the tests draw with it on the Mac.

#if canImport(Metal)
    import CrossyFloor
    import Foundation
    import Metal
    import simd

    @MainActor
    final class FloorRenderer {
        private struct Page {
            var view = simd_float4x4()
            var eye = SIMD4<Float>(), right = SIMD4<Float>(), up = SIMD4<Float>(), near = SIMD4<Float>()
            var see = SIMD4<Float>()
            var sun = SIMD4<Float>(), sunColour = SIMD4<Float>(), sky = SIMD4<Float>(), earth = SIMD4<Float>()
            var lamp = SIMD4<Float>(), lampColour = SIMD4<Float>()
            var table = SIMD4<Float>(), gem = SIMD4<Float>(), glow = SIMD4<Float>()
            var ground = SIMD4<Float>(), far = SIMD4<Float>(), shade = SIMD4<Float>(), paper = SIMD4<Float>()
            var block = SIMD4<Float>(), clay = SIMD4<Float>(), notch = SIMD4<Float>(), seat = SIMD4<Float>()
        }
        private struct SlabRow { var at: SIMD4<Float>, turn: SIMD4<Float>, size: SIMD4<Float> }
        private struct ShadeRow { var at: SIMD4<Float>, how: SIMD4<Float> }
        private struct SolidRow { var at: SIMD4<Float>, turn: SIMD4<Float>, colour: SIMD4<Float>, inner: SIMD4<Float> }
        private struct FigureRow { var foot: SIMD4<Float>, x: SIMD4<Float>, y: SIMD4<Float>, tint: SIMD4<Float>, from: SIMD4<Float> }
        private struct ThrownRow { var foot: SIMD4<Float>, way: SIMD4<Float>, wide: SIMD4<Float> }
        private struct PuzzleRow { var first: UInt32, cols: UInt32, rows: UInt32, pad: UInt32 = 0 }
        private struct Corner { var place: (Float, Float, Float), way: (Float, Float, Float), part: Float }

        /// Everything compiled, made away from the main thread.
        private struct Made: @unchecked Sendable {
            var drawn: [String: MTLRenderPipelineState]
            var painted: [String: MTLComputePipelineState]
        }
        private struct Shape {
            let corners: MTLBuffer
            let count: Int
        }

        let device: MTLDevice
        private let queue: MTLCommandQueue
        private var made: Made?
        private let slab, table, chair, crystal: Shape
        /// The corners of the crystal's shoulder, which are drawn finer than the rest.
        private let shoulder: Range<Int>
        private let nearest: MTLDepthStencilState
        private let looksOnly: MTLDepthStencilState

        private var look: FloorLook?
        private var puzzles: [FloorPuzzle?] = []
        private var chairs: [FloorChair] = []
        private var squares: MTLBuffer?
        private var puzzleRows: MTLBuffer?
        private var field: MTLTexture?
        private var blocks: MTLTexture?
        private var isUnpainted = false
        private let pictures: MTLTexture
        private var layers: [String: Int] = [:]
        private var arePicturesFresh = false

        private let caustic: MTLTexture
        /// The sun the light through the crystal was last worked out for.
        private var causticFor = SIMD3<Float>(0, 0, 0)
        private static let causticSide = 384
        /// Meshes along a side of the net of light. It is by far the dearest thing here when the phone is tipped.
        private nonisolated static let meshes = 200
        private let causticMany: MTLTexture
        private let causticRaw: MTLTexture
        private let net: MTLBuffer

        private var scene: MTLTexture?
        private var many: MTLTexture?
        private var depth: MTLTexture?

        /// Three frames may be on their way at once, each with its own rows.
        private var turnOf = 0
        private var ring: [MTLBuffer?] = [nil, nil, nil]
        private let room = DispatchSemaphore(value: 3)

        nonisolated static let format = MTLPixelFormat.bgra8Unorm
        private nonisolated static let samples = 4
        private static let pictureSide = 256

        init?(device: MTLDevice) {
            func shape(_ corners: [FloorCorner]) -> Shape? {
                let packed = corners.map {
                    Corner(place: ($0.place.x, $0.place.y, $0.place.z), way: ($0.way.x, $0.way.y, $0.way.z), part: $0.part)
                }
                return device.makeBuffer(
                    bytes: packed, length: packed.count * MemoryLayout<Corner>.stride, options: .storageModeShared
                ).map { Shape(corners: $0, count: packed.count) }
            }
            func depthState(writes: Bool) -> MTLDepthStencilState? {
                let how = MTLDepthStencilDescriptor()
                how.depthCompareFunction = .less
                how.isDepthWriteEnabled = writes
                return device.makeDepthStencilState(descriptor: how)
            }
            let light = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: .rgba16Float, width: Self.causticSide, height: Self.causticSide, mipmapped: false)
            light.usage = [.renderTarget, .shaderRead]
            light.storageMode = .private
            let caustic = device.makeTexture(descriptor: light)
            let causticRaw = device.makeTexture(descriptor: light)
            light.textureType = .type2DMultisample
            light.sampleCount = Self.samples
            light.usage = .renderTarget
            #if os(iOS)
                light.storageMode = .memoryless
            #endif
            let causticMany = device.makeTexture(descriptor: light)
            var corners: [UInt32] = []
            corners.reserveCapacity(Self.meshes * Self.meshes * 6)
            for y in 0..<UInt32(Self.meshes) {
                for x in 0..<UInt32(Self.meshes) {
                    let (a, down) = (y * UInt32(Self.meshes + 1) + x, UInt32(Self.meshes + 1))
                    corners += [a, a + 1, a + down, a + 1, a + down + 1, a + down]
                }
            }
            let stand = Self.stack(.rgba8Unorm, side: Self.pictureSide, layers: EndgameAnimals.kinds.count)
            guard let queue = device.makeCommandQueue(), let slab = shape(FloorShapes.slab()),
                let table = shape(FloorShapes.table()), let chair = shape(FloorShapes.chair()),
                let crystal = shape(FloorShapes.crystal()), let nearest = depthState(writes: true),
                let looksOnly = depthState(writes: false), let caustic, let causticMany, let causticRaw,
                let net = device.makeBuffer(bytes: corners, length: corners.count * 4, options: .storageModeShared),
                let pictures = device.makeTexture(descriptor: stand)
            else { return nil }
            (self.device, self.queue) = (device, queue)
            let parts = FloorShapes.crystal().map(\.part)
            shoulder = (parts.firstIndex(of: 2) ?? 0)..<((parts.lastIndex(of: 2) ?? -1) + 1)
            (self.slab, self.table, self.chair, self.crystal) = (slab, table, chair, crystal)
            (self.causticMany, self.causticRaw, self.net) = (causticMany, causticRaw, net)
            (self.nearest, self.looksOnly, self.caustic, self.pictures) = (nearest, looksOnly, caustic, pictures)
        }

        private static func stack(_ format: MTLPixelFormat, side: Int, layers: Int, paints: Bool = false) -> MTLTextureDescriptor {
            let how = MTLTextureDescriptor()
            how.textureType = .type2DArray
            how.pixelFormat = format
            (how.width, how.height, how.arrayLength) = (side, side, max(1, layers))
            how.mipmapLevelCount = Int(log2(Double(side))) + 1
            how.usage = paints ? [.shaderRead, .shaderWrite] : .shaderRead
            how.storageMode = paints ? .private : .shared
            return how
        }

        // MARK: - Made once

        /// Compiles the shaders. Nothing is drawn before it is done.
        func warm() async throws {
            guard made == nil else { return }
            let compiling = Self.compiled[device.registryID] ?? Task { [device] in try await Self.compile(device) }
            Self.compiled[device.registryID] = compiling
            do { made = try await compiling.value } catch {
                Self.compiled[device.registryID] = nil
                throw error
            }
        }
        /// Compiled once for every floor there is.
        private static var compiled: [UInt64: Task<Made, Error>] = [:]
        private nonisolated static func compile(_ device: MTLDevice) async throws -> Made {
            let library = try await device.makeLibrary(source: FloorShaders.source, options: nil)
            var ready = Made(drawn: [:], painted: [:])
            for (name, vertex, isMixed) in [
                ("ground", "page", false), ("shade", "shade", true), ("slab", "slab", false), ("solid", "solid", false),
                ("thrown", "thrown", true), ("figure", "figure", true), ("copy", "page", false), ("gem", "gem", false),
                ("edge", "gem", false),
            ] {
                let how = MTLRenderPipelineDescriptor()
                how.vertexFunction = library.makeFunction(name: "\(vertex)_v")
                how.fragmentFunction = library.makeFunction(name: "\(name)_f")
                how.rasterSampleCount = samples
                how.colorAttachments[0].pixelFormat = format
                how.depthAttachmentPixelFormat = .depth32Float
                if isMixed { mix(how.colorAttachments[0], over: .oneMinusSourceAlpha) }
                ready.drawn[name] = try await device.makeRenderPipelineState(descriptor: how)
            }
            for (name, vertex) in [("caustic", "caustic"), ("kept", "page"), ("soft", "page")] {
                let how = MTLRenderPipelineDescriptor()
                how.vertexFunction = library.makeFunction(name: "\(vertex)_v")
                how.fragmentFunction = library.makeFunction(name: "\(name)_f")
                how.rasterSampleCount = name == "soft" ? 1 : samples
                how.colorAttachments[0].pixelFormat = .rgba16Float
                if name != "soft" { mix(how.colorAttachments[0], over: .one) }
                ready.drawn[name] = try await device.makeRenderPipelineState(descriptor: how)
            }
            for name in ["field", "blocks"] {
                guard let paint = library.makeFunction(name: "\(name)_k") else { continue }
                ready.painted[name] = try await device.makeComputePipelineState(function: paint)
            }
            return ready
        }
        private nonisolated static func mix(_ colour: MTLRenderPipelineColorAttachmentDescriptor, over: MTLBlendFactor) {
            colour.isBlendingEnabled = true
            (colour.sourceRGBBlendFactor, colour.sourceAlphaBlendFactor) = (.one, .one)
            (colour.destinationRGBBlendFactor, colour.destinationAlphaBlendFactor) = (over, over)
        }
        var isReady: Bool { made != nil }

        // MARK: - What is there

        func dress(_ look: FloorLook) {
            guard look != self.look else { return }
            self.look = look
            isUnpainted = true
        }
        /// Every puzzle, in the plan's order, nil for one with no colours yet.
        func lay(_ puzzles: [FloorPuzzle?], chairs: [FloorChair]) {
            self.chairs = chairs
            // A texture has room for this many, and no crew has solved as many.
            self.puzzles = Array(puzzles.prefix(2048))
            var first = 0
            var rows: [PuzzleRow] = []
            var all: [UInt8] = []
            for puzzle in self.puzzles {
                guard let puzzle else {
                    rows.append(PuzzleRow(first: 0, cols: 0, rows: 0))
                    continue
                }
                rows.append(PuzzleRow(first: UInt32(first), cols: UInt32(puzzle.stone.cols), rows: UInt32(puzzle.stone.rows)))
                all += puzzle.squares
                first += puzzle.squares.count
            }
            guard !rows.isEmpty else { return }
            // A buffer of nothing is no buffer.
            if all.isEmpty { all = [0] }
            squares = device.makeBuffer(bytes: all, length: all.count, options: .storageModeShared)
            puzzleRows = device.makeBuffer(
                bytes: rows, length: rows.count * MemoryLayout<PuzzleRow>.stride, options: .storageModeShared)
            field = device.makeTexture(descriptor: Self.stack(.rgba8Unorm, side: 48, layers: rows.count, paints: true))
            blocks = device.makeTexture(descriptor: Self.stack(.r8Unorm, side: 64, layers: rows.count, paints: true))
            isUnpainted = true
        }
        /// An animal's picture: red, green, blue and how much of it there is, already mixed, from the top.
        func add(_ kind: String, picture: Data) {
            let side = Self.pictureSide
            guard layers[kind] == nil, layers.count < pictures.arrayLength, picture.count == side * side * 4 else { return }
            let layer = layers.count
            layers[kind] = layer
            picture.withUnsafeBytes {
                pictures.replace(
                    region: MTLRegionMake2D(0, 0, side, side), mipmapLevel: 0, slice: layer, withBytes: $0.baseAddress!,
                    bytesPerRow: side * 4, bytesPerImage: side * side * 4)
            }
            arePicturesFresh = true
        }
        func has(_ kind: String) -> Bool { layers[kind] != nil }

        private func size(_ width: Int, _ height: Int) {
            guard scene?.width != width || scene?.height != height else { return }
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: Self.format, width: width, height: height, mipmapped: false)
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .private
            scene = device.makeTexture(descriptor: how)
            how.textureType = .type2DMultisample
            how.sampleCount = Self.samples
            how.usage = .renderTarget
            #if os(iOS)
                // Neither is ever kept, so neither takes any memory.
                how.storageMode = .memoryless
            #endif
            many = device.makeTexture(descriptor: how)
            how.pixelFormat = .depth32Float
            depth = device.makeTexture(descriptor: how)
        }

        // MARK: - A frame

        /// Draws the floor as it stands. `end` has the frame's commands before they are sent.
        /// False when there is nothing to draw it with yet.
        @discardableResult
        func draw(_ world: FloorWorld, to target: MTLTexture, end: (MTLCommandBuffer) -> Void = { _ in }) -> Bool {
            guard let made, let look else { return false }
            size(target.width, target.height)
            guard let scene, let many, let depth, let work = queue.makeCommandBuffer() else { return false }
            room.wait()
            work.addCompletedHandler { [room] _ in room.signal() }
            paint(work, made, look)
            let light = world.light
            gather(work, made, sun: light.sun)

            var page = page(world, light, look)
            let rows = rows(world, light, look)
            turnOf = (turnOf + 1) % 3
            let long = MemoryLayout<Page>.stride

            let first = MTLRenderPassDescriptor()
            first.colorAttachments[0].texture = many
            first.colorAttachments[0].resolveTexture = scene
            first.colorAttachments[0].loadAction = .dontCare
            first.colorAttachments[0].storeAction = .multisampleResolve
            first.depthAttachment.texture = depth
            first.depthAttachment.clearDepth = 1
            first.depthAttachment.storeAction = .dontCare
            if let pen = work.makeRenderCommandEncoder(descriptor: first) {
                pen.setFrontFacing(.counterClockwise)
                pen.setVertexBytes(&page, length: long, index: 0)
                pen.setFragmentBytes(&page, length: long, index: 0)
                pen.setFragmentTexture(caustic, index: 0)
                pen.setDepthStencilState(looksOnly)
                pen.setRenderPipelineState(made.drawn["ground"]!)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

                pen.setRenderPipelineState(made.drawn["shade"]!)
                pen.setVertexBuffer(rows.buffer, offset: rows.shades.offset, index: 1)
                pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: rows.shades.count)

                pen.setDepthStencilState(nearest)
                pen.setCullMode(.back)
                if rows.slabs.count > 0, let field, let blocks {
                    pen.setRenderPipelineState(made.drawn["slab"]!)
                    pen.setVertexBuffer(slab.corners, offset: 0, index: 1)
                    pen.setVertexBuffer(rows.buffer, offset: rows.slabs.offset, index: 2)
                    pen.setFragmentTexture(field, index: 1)
                    pen.setFragmentTexture(blocks, index: 2)
                    pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: slab.count, instanceCount: rows.slabs.count)
                }
                pen.setCullMode(.none)
                pen.setRenderPipelineState(made.drawn["solid"]!)
                let stride = MemoryLayout<SolidRow>.stride
                for (shape, from, count) in [(table, 0, 1), (chair, 1, chairs.count)] where count > 0 {
                    pen.setVertexBuffer(shape.corners, offset: 0, index: 1)
                    pen.setVertexBuffer(rows.buffer, offset: rows.solids.offset + from * stride, index: 2)
                    pen.setFragmentBuffer(rows.buffer, offset: rows.solids.offset + from * stride, index: 2)
                    pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: shape.count, instanceCount: count)
                }
                pen.setDepthStencilState(looksOnly)
                draw(rows.thrown, "thrown", rows.buffer, pen, made)
                draw(rows.figures, "figure", rows.buffer, pen, made)
                pen.endEncoding()
            }

            let last = MTLRenderPassDescriptor()
            last.colorAttachments[0].texture = many
            last.colorAttachments[0].resolveTexture = target
            last.colorAttachments[0].loadAction = .dontCare
            last.colorAttachments[0].storeAction = .multisampleResolve
            last.depthAttachment.texture = depth
            last.depthAttachment.clearDepth = 1
            last.depthAttachment.storeAction = .dontCare
            if let pen = work.makeRenderCommandEncoder(descriptor: last) {
                pen.setFrontFacing(.counterClockwise)
                pen.setVertexBytes(&page, length: long, index: 0)
                pen.setFragmentBytes(&page, length: long, index: 0)
                pen.setFragmentTexture(scene, index: 0)
                pen.setDepthStencilState(looksOnly)
                pen.setRenderPipelineState(made.drawn["copy"]!)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
                pen.setCullMode(.back)
                pen.setVertexBuffer(crystal.corners, offset: 0, index: 1)
                for (name, part) in [
                    ("gem", 0..<shoulder.lowerBound), ("gem", shoulder.upperBound..<crystal.count), ("edge", shoulder),
                ] where !part.isEmpty {
                    pen.setRenderPipelineState(made.drawn[name]!)
                    pen.drawPrimitives(type: .triangle, vertexStart: part.lowerBound, vertexCount: part.count)
                }
                pen.setCullMode(.none)
                // Whoever stands before the crystal, or on it, is not behind the glass.
                draw(rows.inFront, "figure", rows.buffer, pen, made)
                pen.endEncoding()
            }
            end(work)
            work.commit()
            return true
        }

        private func draw(
            _ some: Rows.Part, _ name: String, _ buffer: MTLBuffer, _ pen: MTLRenderCommandEncoder, _ made: Made
        ) {
            guard some.count > 0 else { return }
            pen.setRenderPipelineState(made.drawn[name]!)
            pen.setVertexBuffer(buffer, offset: some.offset, index: 1)
            pen.setFragmentBuffer(buffer, offset: some.offset, index: 1)
            pen.setFragmentTexture(pictures, index: 0)
            pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: some.count)
        }

        /// The puzzles in their people's colours, all of them again when those change.
        private func paint(_ work: MTLCommandBuffer, _ made: Made, _ look: FloorLook) {
            if isUnpainted, let field, let blocks, let squares, let puzzleRows,
                let pen = work.makeComputeCommandEncoder()
            {
                var people = look.people.map { SIMD4($0, 1) }
                pen.setBuffer(squares, offset: 0, index: 0)
                pen.setBuffer(puzzleRows, offset: 0, index: 1)
                pen.setBytes(&people, length: people.count * MemoryLayout<SIMD4<Float>>.stride, index: 2)
                for (name, texture) in [("field", field), ("blocks", blocks)] {
                    guard let state = made.painted[name] else { continue }
                    pen.setComputePipelineState(state)
                    pen.setTexture(texture, index: 0)
                    pen.dispatchThreadgroups(
                        MTLSize(width: texture.width / 8, height: texture.height / 8, depth: puzzles.count),
                        threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1))
                }
                pen.endEncoding()
                if let pen = work.makeBlitCommandEncoder() {
                    pen.generateMipmaps(for: field)
                    pen.generateMipmaps(for: blocks)
                    pen.endEncoding()
                }
                isUnpainted = false
            }
            if arePicturesFresh, let pen = work.makeBlitCommandEncoder() {
                pen.generateMipmaps(for: pictures)
                pen.endEncoding()
                arePicturesFresh = false
            }
        }

        /// The light the crystal gathers, worked out again when the sun has moved.
        private func gather(_ work: MTLCommandBuffer, _ made: Made, sun: SIMD3<Float>) {
            guard simd_distance(sun, causticFor) > 0.005, let light = made.drawn["caustic"],
                let kept = made.drawn["kept"], let soft = made.drawn["soft"]
            else { return }
            causticFor = sun
            let pass = MTLRenderPassDescriptor()
            pass.colorAttachments[0].texture = causticMany
            pass.colorAttachments[0].resolveTexture = causticRaw
            pass.colorAttachments[0].loadAction = .clear
            pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
            pass.colorAttachments[0].storeAction = .multisampleResolve
            guard let pen = work.makeRenderCommandEncoder(descriptor: pass) else { return }
            var from = SIMD4(sun, 0)
            var count = SIMD2(UInt32(Self.meshes), UInt32(Self.causticSide))
            pen.setVertexBytes(&from, length: 16, index: 0)
            pen.setVertexBytes(&count, length: 8, index: 1)
            pen.setFragmentBytes(&from, length: 16, index: 0)
            pen.setFragmentBytes(&count, length: 8, index: 1)
            pen.setRenderPipelineState(kept)
            pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            pen.setRenderPipelineState(light)
            pen.drawIndexedPrimitives(
                type: .triangle, indexCount: Self.meshes * Self.meshes * 6, indexType: .uint32, indexBuffer: net,
                indexBufferOffset: 0, instanceCount: 3)
            pen.endEncoding()
            let last = MTLRenderPassDescriptor()
            last.colorAttachments[0].texture = caustic
            last.colorAttachments[0].loadAction = .dontCare
            last.colorAttachments[0].storeAction = .store
            guard let pen = work.makeRenderCommandEncoder(descriptor: last) else { return }
            pen.setRenderPipelineState(soft)
            pen.setFragmentTexture(causticRaw, index: 0)
            pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            pen.endEncoding()
        }

        private func page(_ world: FloorWorld, _ light: FloorLight, _ look: FloorLook) -> Page {
            let (camera, frame) = (world.camera, world.frame)
            var page = Page()
            page.view = camera.matrix(in: frame)
            let axes = FloorCamera.axes
            let table = world.table
            let mid = camera.see(.zero, in: frame).at
            // How far a thing one across is when it is one point large.
            let focal = simd_length(camera.eye(in: frame) - SIMD3(camera.at.x, -camera.at.y, 0)) * camera.scale
            page.eye = SIMD4(camera.eye(in: frame), focal)
            (page.right, page.up, page.near) = (SIMD4(axes.right, 0), SIMD4(axes.up, 0), SIMD4(axes.near, 0))
            page.see = SIMD4(frame.size.x, frame.size.y, mid.x, mid.y)
            page.sun = SIMD4(light.sun, look.isDark ? 1 : 0)
            page.sunColour = SIMD4(light.sunColour, 0)
            page.sky = SIMD4(light.sky, light.shine)
            page.earth = SIMD4(light.earth, 0)
            page.lamp = SIMD4(light.lampAt, light.lampReach)
            page.lampColour = SIMD4(light.lampColour, 0)
            page.table = SIMD4(0, 0, table.top * 0.96, table.radius * 0.97)
            page.gem = SIMD4(world.crystal.at.x, -world.crystal.at.y, world.crystal.high + 0.004, world.crystalSize)
            page.glow = SIMD4(world.glow, world.gathers)
            (page.ground, page.far, page.shade) = (SIMD4(look.ground, 0), SIMD4(look.far, 0), SIMD4(look.shade, 0))
            (page.paper, page.block, page.clay) = (SIMD4(look.paper, 0), SIMD4(look.block, 0), SIMD4(look.clay, 0))
            (page.notch, page.seat) = (SIMD4(look.notch, 0), SIMD4(look.seat, 0))
            return page
        }

        // MARK: - The rows

        private struct Rows {
            struct Part {
                var offset = 0
                var count = 0
            }
            let buffer: MTLBuffer
            var shades = Part(), slabs = Part(), solids = Part(), thrown = Part(), figures = Part(), inFront = Part()
        }

        private func rows(_ world: FloorWorld, _ light: FloorLight, _ look: FloorLook) -> Rows {
            let slabs = world.plan.slabs
            var shades: [ShadeRow] = []
            var laid: [SlabRow] = []
            shades.reserveCapacity(slabs.count + 1)
            laid.reserveCapacity(slabs.count)
            for index in slabs.indices {
                let (slab, rocking) = (slabs[index], world.rocking[index])
                let (x, y) = (slab.middle.x, -slab.middle.y)
                shades.append(
                    ShadeRow(
                        at: SIMD4(x + 0.02, y - 0.035, -0.074, -rocking.turn),
                        how: SIMD4(slab.size.x, slab.size.y, 0.045, look.isDark ? 0.7 : 0.42)))
                laid.append(
                    SlabRow(
                        at: SIMD4(x, y, rocking.sink, world.painted[index]), turn: world.turn(of: index).vector,
                        // Every board keeps its colour away from the light, a little under the glaze.
                        size: SIMD4(slab.size.x, slab.size.y, index < puzzles.count && puzzles[index] != nil ? Float(index) : -1, look.isDark ? 0.86 : 0.8)))
            }
            let table = world.table
            shades.append(
                ShadeRow(at: SIMD4(0, 0, -0.073, 0), how: SIMD4(table.radius * 1.5, 0, 0.08, look.isDark ? 0.6 : 0.3)))

            var solids = [
                SolidRow(
                    at: SIMD4(0, 0, 0, table.radius), turn: SIMD4(0, 0, 0, 1), colour: SIMD4(look.white, 1),
                    inner: SIMD4(look.white, 0))
            ]
            for chair in chairs {
                // `turn` goes the way the floor's y does, toward the reader.
                let (c, s) = (cos(chair.turn), -sin(chair.turn))
                // One kept for somebody who has not come is hardly there.
                let own = look.people[min(chair.slot, look.people.count - 1)]
                let colour = chair.isAsked ? own + (look.ground - own) * 0.72 : own
                let half = (atan2(-c, s) + .pi) / 2
                solids.append(
                    SolidRow(
                        at: SIMD4(
                            c * 1.12 * table.radius, s * 1.12 * table.radius, 0,
                            table.radius * (chairs.count > 7 ? 0.62 : 0.84)),
                        turn: SIMD4(0, 0, sin(half), cos(half)), colour: SIMD4(colour, 0),
                        inner: SIMD4(colour * 0.86, 0)))
            }
            var (thrown, behind, inFront): ([ThrownRow], [FigureRow], [FigureRow]) = ([], [], [])
            // The far ones first, so that a near one is drawn over them.
            let order = world.herd.indices.sorted { world.foot(of: $0).y < world.foot(of: $1).y }
            for index in order {
                guard let layer = layers[world.herd[index].kind], world.herd[index].here > 0.02 else { continue }
                let row = figure(world, index, Float(layer), light, look, &thrown)
                let isBefore = world.rider == index || world.foot(of: index).y > world.crystal.at.y
                if isBefore { inFront.append(row) } else { behind.append(row) }
            }
            return pack(shades, laid, solids, thrown, behind, inFront)
        }

        private func figure(
            _ world: FloorWorld, _ index: Int, _ layer: Float, _ light: FloorLight, _ look: FloorLook,
            _ thrown: inout [ThrownRow]
        ) -> FigureRow {
            let animal = world.herd[index]
            let axes = FloorCamera.axes
            let plan = world.foot(of: index)
            let foot = SIMD3(plan.x, -plan.y, plan.z)
            let wide = FloorWorld.width(scale: world.camera.scale)
            let to = light.lampAt - (foot + SIMD3(0, 0, wide * 0.4))

            if plan.z < 0.6 {
                let stands = SIMD3(foot.x, foot.y, 0.006)
                let d = simd_length(light.lampAt - stands) / light.lampReach
                // By day the lamp's is a second, fainter one, and only close by.
                let k = min(1, max(0, 1.25 - d * (look.isDark ? 0.62 : 1.1)))
                let sun = min(1, light.sun.z * 3)
                for (from, dark, spread, most) in [
                    (light.lampAt - stands, k * (look.isDark ? 0.88 : 0.2), 1 + 0.5 * wide / max(0.2, light.lampAt.z), wide * (look.isDark ? 4.2 : 2.4)),
                    (light.sun, look.isDark ? 0 : sun * 0.44, 1.06, wide * 1.9),
                ] where from.z > 0.02 && dark > 0.02 {
                    let flat = SIMD3(from.x, from.y, 0)
                    let along = simd_length(flat)
                    guard along > 1e-3 else { continue }
                    let tall = wide * 0.6554 * 0.8
                    let way = flat / along * -min(most, along / from.z * tall)
                    let across = SIMD3(-way.y, way.x, 0) / simd_length(way)
                    let hop = stands - flat / along * plan.z * 0.6
                    thrown.append(
                        ThrownRow(
                            foot: SIMD4(hop, layer), way: SIMD4(way, spread),
                            wide: SIMD4(across * wide * (across.x < 0 ? -1 : 1), dark * animal.here * (1 - min(0.5, plan.z)))))
                }
            }
            // Lit as what it stands on is.
            var tint = light.sunColour * min(1, max(0, (0.55 * light.sun.z + 0.45 * simd_dot(axes.near, light.sun) + 0.25) / 1.25))
            tint += light.sky
            let d = simd_length(to) / light.lampReach
            let k = 1 / (1 + 5.5 * d * d) * min(1, max(0, (2.1 - d) / 1.6))
            tint += light.lampColour * k * 0.95
            let side = SIMD2(simd_dot(to, axes.right), simd_dot(to, axes.up))
            let from = side / max(0.3, simd_length(side)) * k
            let (c, s) = (cos(animal.lean), sin(animal.lean))
            let grows = wide * (0.6 + 0.4 * animal.here)
            return FigureRow(
                foot: SIMD4(foot, layer),
                x: SIMD4((axes.right * c - axes.up * s) * grows * (1 + animal.squash * 0.5), min(1, animal.here * 1.3)),
                y: SIMD4(axes.right * s + axes.up * c, grows * (1 - min(0.3, max(-0.3, animal.squash)))),
                tint: SIMD4(simd_clamp(tint, .zero, SIMD3(repeating: 1.12)).squareRoot(), 0),
                from: SIMD4(from.x, -from.y, grows * 0.5, 0))
        }

        private func pack(
            _ shades: [ShadeRow], _ slabs: [SlabRow], _ solids: [SolidRow], _ thrown: [ThrownRow], _ behind: [FigureRow],
            _ inFront: [FigureRow]
        ) -> Rows {
            func long<Row>(_ rows: [Row]) -> Int { (rows.count * MemoryLayout<Row>.stride + 255) / 256 * 256 }
            let all = long(shades) + long(slabs) + long(solids) + long(thrown) + long(behind) + long(inFront)
            if (ring[turnOf]?.length ?? 0) < all {
                ring[turnOf] = device.makeBuffer(length: all + 8192, options: .storageModeShared)
            }
            let buffer = ring[turnOf]!
            var offset = 0
            func put<Row>(_ rows: [Row]) -> Rows.Part {
                defer { offset += long(rows) }
                rows.withUnsafeBytes {
                    if let from = $0.baseAddress { buffer.contents().advanced(by: offset).copyMemory(from: from, byteCount: $0.count) }
                }
                return Rows.Part(offset: offset, count: rows.count)
            }
            var out = Rows(buffer: buffer)
            out.shades = put(shades)
            out.slabs = put(slabs)
            out.solids = put(solids)
            out.thrown = put(thrown)
            out.figures = put(behind)
            out.inFront = put(inFront)
            return out
        }
    }
#endif
