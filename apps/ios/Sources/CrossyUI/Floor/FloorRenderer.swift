// Draws the floor in Metal. The puzzles are painted once, on the phone's graphics chip, and a frame is a few
// rows of numbers for each thing that is there. The scene is drawn first, and the crystal over it, which is
// given that scene to look at. Nothing here knows of a view, so the tests draw with it on the Mac.

#if canImport(Metal)
    import CrossyFloor
    import CrossyLongPlayer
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
            var turn = SIMD4<Float>(0, 0, 0, 1), holds = SIMD4<Float>(), picture = SIMD4<Float>(), shows = SIMD4<Float>()
            var ground = SIMD4<Float>(), far = SIMD4<Float>(), shade = SIMD4<Float>(), paper = SIMD4<Float>()
            var block = SIMD4<Float>(), clay = SIMD4<Float>(), notch = SIMD4<Float>(), seat = SIMD4<Float>()
            var rink = SIMD4<Float>(), goal = SIMD4<Float>(), score = SIMD4<Float>(), mark = SIMD4<Float>(0, -0.074, 0, 0)
            var fence = SIMD4<Float>(0, 0, 1, 1)
        }
        private struct SlabRow {
            var at: SIMD4<Float>, turn: SIMD4<Float>, size: SIMD4<Float>
            var more = SIMD4<Float>(1, 1, 1, 0), light = SIMD4<Float>(0, 0, 0, 1), month = SIMD4<Float>(1, 0, 0, 0)
        }
        private struct ShadeRow { var at: SIMD4<Float>, how: SIMD4<Float> }
        private struct SolidRow { var at: SIMD4<Float>, turn: SIMD4<Float>, colour: SIMD4<Float>, inner: SIMD4<Float> }
        private struct FigureRow { var foot: SIMD4<Float>, x: SIMD4<Float>, y: SIMD4<Float>, tint: SIMD4<Float>, from: SIMD4<Float> }
        private struct ThrownRow { var foot: SIMD4<Float>, way: SIMD4<Float>, wide: SIMD4<Float> }
        private struct PuzzleRow { var first: UInt32, cols: UInt32, rows: UInt32, pad: UInt32 = 0 }
        private struct Corner { var place: (Float, Float, Float), way: (Float, Float, Float), part: Float }

        private struct Shape {
            let corners: MTLBuffer
            let count: Int
        }

        let device: MTLDevice
        private let queue: MTLCommandQueue
        /// What it draws with, which it shares with every other floor.
        let kit: FloorKit
        private(set) var isReady = false
        private let slab, table, chair, foot, dome, button, crystal, mallet, malletFlat, post: Shape
        /// Air hockey's wall, for a rink so long.
        private var wall: (half: SIMD2<Float>, shape: Shape, gaps: Shape)?
        /// The corners of the crystal's shoulder, which are drawn finer than the rest.
        private let shoulder: Range<Int>
        private let nearest: MTLDepthStencilState
        private let looksOnly: MTLDepthStencilState
        /// Over everything, however near that is.
        private let over: MTLDepthStencilState

        private var look: FloorLook?
        private var puzzles: [FloorPuzzle?] = []
        private var chairs: [FloorChair] = []
        private var squares: MTLBuffer?
        private var whens: MTLBuffer?
        /// The puzzle in the hand, square on, for the crystal to look at; and the backs of those that have been there.
        private let board, boardMany, boardDepth: MTLTexture
        let backs: FloorBacks
        /// The back of the puzzle in the hand.
        var back: FloorBackKey?
        private static let boardSide = 768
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

        nonisolated static let format = FloorKit.format
        private nonisolated static let samples = FloorKit.samples
        private static let pictureSide = 256

        init?(device: MTLDevice, kit: FloorKit? = nil) {
            func shape(_ corners: [FloorCorner]) -> Shape? { Self.shape(corners, on: device) }
            func depthState(writes: Bool, isOver: Bool = false) -> MTLDepthStencilState? {
                let how = MTLDepthStencilDescriptor()
                how.depthCompareFunction = isOver ? .always : .less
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
            let square = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: Self.format, width: Self.boardSide, height: Self.boardSide, mipmapped: false)
            square.usage = [.renderTarget, .shaderRead]
            square.storageMode = .private
            let board = device.makeTexture(descriptor: square)
            square.textureType = .type2DMultisample
            square.sampleCount = Self.samples
            square.usage = .renderTarget
            #if os(iOS)
                square.storageMode = .memoryless
            #endif
            let boardMany = device.makeTexture(descriptor: square)
            square.pixelFormat = .depth32Float
            let boardDepth = device.makeTexture(descriptor: square)
            let stand = Self.stack(.rgba8Unorm, side: Self.pictureSide, layers: EndgameAnimals.kinds.count)
            guard let queue = device.makeCommandQueue(), let slab = shape(FloorShapes.slab()),
                let table = shape(FloorShapes.table()), let chair = shape(FloorShapes.chair()), let foot = shape(FloorShapes.foot()),
                let dome = shape(FloorShapes.dome()), let button = shape(FloorShapes.button()),
                let mallet = shape(FloorShapes.mallet()), let post = shape(FloorShapes.post()),
                let malletFlat = shape(FloorShapes.mallet(hasKnob: false)),
                let crystal = shape(FloorShapes.crystal()), let nearest = depthState(writes: true),
                let looksOnly = depthState(writes: false), let over = depthState(writes: false, isOver: true), let caustic, let causticMany, let causticRaw,
                let board, let boardMany, let boardDepth,
                let net = device.makeBuffer(bytes: corners, length: corners.count * 4, options: .storageModeShared),
                let pictures = device.makeTexture(descriptor: stand)
            else { return nil }
            (self.device, self.queue) = (device, queue)
            self.kit = kit ?? FloorKit.shared(device)
            let parts = FloorShapes.crystal().map(\.part)
            shoulder = (parts.firstIndex(of: 2) ?? 0)..<((parts.lastIndex(of: 2) ?? -1) + 1)
            (self.slab, self.table, self.chair, self.crystal) = (slab, table, chair, crystal)
            (self.foot, self.dome, self.button) = (foot, dome, button)
            (self.mallet, self.malletFlat, self.post) = (mallet, malletFlat, post)
            (self.board, self.boardMany, self.boardDepth, backs) = (board, boardMany, boardDepth, FloorBacks(device))
            (self.causticMany, self.causticRaw, self.net) = (causticMany, causticRaw, net)
            (self.nearest, self.looksOnly, self.over, self.caustic, self.pictures) = (nearest, looksOnly, over, caustic, pictures)
        }

        private static func shape(_ corners: [FloorCorner], on device: MTLDevice) -> Shape? {
            let packed = corners.map {
                Corner(place: ($0.place.x, $0.place.y, $0.place.z), way: ($0.way.x, $0.way.y, $0.way.z), part: $0.part)
            }
            return device.makeBuffer(
                bytes: packed, length: packed.count * MemoryLayout<Corner>.stride, options: .storageModeShared
            ).map { Shape(corners: $0, count: packed.count) }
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

        /// Waits for the shaders. Nothing is drawn before they are compiled, and it throws what keeps them from being.
        func warm() async throws {
            guard !isReady else { return }
            try await kit.ready()
            isReady = true
        }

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
            var whens: [UInt16] = []
            for puzzle in self.puzzles {
                guard let puzzle else {
                    rows.append(PuzzleRow(first: 0, cols: 0, rows: 0))
                    continue
                }
                rows.append(PuzzleRow(first: UInt32(first), cols: UInt32(puzzle.stone.cols), rows: UInt32(puzzle.stone.rows)))
                all += puzzle.squares
                var when = [UInt16](repeating: .max, count: puzzle.squares.count)
                for (index, cell) in puzzle.order.enumerated() where when.indices.contains(cell) { when[cell] = UInt16(clamping: index) }
                whens += when
                first += puzzle.squares.count
            }
            guard !rows.isEmpty else { return }
            // A buffer of nothing is no buffer.
            if all.isEmpty { (all, whens) = ([0], [0]) }
            self.whens = device.makeBuffer(bytes: whens, length: whens.count * 2, options: .storageModeShared)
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
            guard isReady, let look else { return false }
            size(target.width, target.height)
            guard let scene, let many, let depth, let work = queue.makeCommandBuffer() else { return false }
            // Never for good: a chip that has stopped would take the whole app with it.
            guard room.wait(timeout: .now() + 1) == .success else { return false }
            work.addCompletedHandler { [room] _ in room.signal() }
            paint(work, look)
            let light = world.light
            // Under an even light the glass gathers none, and that is not worked out for each step on the way there.
            if world.evened == 0 { gather(work, sun: light.sun) }

            var page = page(world, light, look, density: Float(target.width) / max(1, world.frame.size.x))
            turnOf = (turnOf + 1) % 3
            let hockey = kit.drawn["ice"] == nil ? nil : world.hockey
            let heights = kit.drawn["wall"] == nil ? nil : world.wallHeights
            if heights != nil { build(world.rinkHalf, world.rink) }
            let rows = rows(world, light, look)
            let long = MemoryLayout<Page>.stride
            var seen = board
            if let held = world.held {
                if isBack(world), let state = kit.drawn["under"], let picture = backs.picture {
                    let turn = world.crystalPose.turn
                    backs.draw(back, there: held.back, half: world.backHalf, turn: turn, isDark: look.isDark, by: state, work)
                    seen = picture
                } else {
                    drawBoard(rows, light, look, page, work)
                }
            }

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
                pen.setRenderPipelineState(kit.drawn["ground"]!)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

                pen.setRenderPipelineState(kit.drawn["shade"]!)
                pen.setVertexBuffer(rows.buffer, offset: rows.shades.offset, index: 1)
                pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: rows.shades.count)

                pen.setDepthStencilState(nearest)
                pen.setCullMode(.back)
                if rows.slabs.count > 0, let field, let blocks {
                    pen.setRenderPipelineState(kit.drawn["slab"]!)
                    pen.setVertexBuffer(slab.corners, offset: 0, index: 1)
                    pen.setVertexBuffer(rows.buffer, offset: rows.slabs.offset, index: 2)
                    puzzles(for: pen, field, blocks, look)
                    pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: slab.count, instanceCount: rows.slabs.count)
                }
                pen.setCullMode(.none)
                if hockey != nil {
                    pen.setRenderPipelineState(kit.drawn["ice"]!)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
                }
                if rows.onIce.count > 0 {
                    pen.setDepthStencilState(looksOnly)
                    pen.setRenderPipelineState(kit.drawn["shade"]!)
                    pen.setVertexBuffer(rows.buffer, offset: rows.onIce.offset, index: 1)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: rows.onIce.count)
                    pen.setDepthStencilState(nearest)
                }
                pen.setRenderPipelineState(kit.drawn["solid"]!)
                let stride = MemoryLayout<SolidRow>.stride
                let bells = world.bell.here > 0.01 ? 1 : 0
                for (shape, from, count) in [
                    (table, 0, 1), (chair, 1, chairs.count), (foot, 1 + chairs.count, bells), (dome, 2 + chairs.count, bells),
                    (button, 3 + chairs.count, bells),
                ] where count > 0 {
                    pen.setVertexBuffer(shape.corners, offset: 0, index: 1)
                    pen.setVertexBuffer(rows.buffer, offset: rows.solids.offset + from * stride, index: 2)
                    pen.setFragmentBuffer(rows.buffer, offset: rows.solids.offset + from * stride, index: 2)
                    pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: shape.count, instanceCount: count)
                }
                drawRink(rows, heights, isFlat: world.isFarStoodOn, pen)
                pen.setDepthStencilState(looksOnly)
                draw(rows.thrown, "thrown", rows.buffer, pen)
                draw(rows.figures, "figure", rows.buffer, pen)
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
                pen.setFragmentTexture(seen, index: 1)
                pen.setDepthStencilState(looksOnly)
                pen.setRenderPipelineState(kit.drawn["copy"]!)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
                if hockey != nil {
                    // What is under the ice is not seen, and what stands before the glass is.
                    pen.setDepthStencilState(nearest)
                    pen.setRenderPipelineState(kit.drawn["lid"]!)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
                }
                pen.setCullMode(.back)
                pen.setVertexBuffer(crystal.corners, offset: 0, index: 1)
                for (name, part) in [
                    ("gem", 0..<shoulder.lowerBound), ("gem", shoulder.upperBound..<crystal.count), ("edge", shoulder),
                ] where !part.isEmpty {
                    pen.setRenderPipelineState(kit.drawn[name] ?? kit.drawn["gem"]!)
                    pen.drawPrimitives(type: .triangle, vertexStart: part.lowerBound, vertexCount: part.count)
                }
                pen.setCullMode(.none)
                if isBack(world), let plate = kit.drawn["plate"] {
                    pen.setRenderPipelineState(plate)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
                }
                if hockey != nil {
                    page.mark.y = FloorHockey.ice
                    pen.setFragmentBytes(&page, length: long, index: 0)
                    pen.setFragmentTexture(caustic, index: 0)
                    pen.setRenderPipelineState(kit.drawn["solid"]!)
                    pen.setVertexBytes(&page, length: long, index: 0)
                    drawRink(rows, heights, isFlat: world.isFarStoodOn, pen)
                    pen.setDepthStencilState(looksOnly)
                }
                // Whoever stands before the crystal, or on it, is not behind the glass.
                draw(rows.inFront, "figure", rows.buffer, pen)
                if hockey != nil, page.goal.w > 0 {
                    pen.setDepthStencilState(over)
                    pen.setRenderPipelineState(kit.drawn["veil"]!)
                    pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
                }
                pen.endEncoding()
            }
            end(work)
            work.commit()
            return true
        }

        /// The wall, its posts and the two mallets, as much of them as there is.
        private func drawRink(_ rows: Rows, _ heights: (wall: [Float], gaps: [Float])?, isFlat: Bool, _ pen: MTLRenderCommandEncoder) {
            for (shape, part) in [(post, rows.posts), (isFlat ? malletFlat : mallet, rows.far), (mallet, rows.near)] where part.count > 0 {
                pen.setVertexBuffer(shape.corners, offset: 0, index: 1)
                pen.setVertexBuffer(rows.buffer, offset: part.offset, index: 2)
                pen.setFragmentBuffer(rows.buffer, offset: part.offset, index: 2)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: shape.count, instanceCount: part.count)
            }
            guard let wall, let heights, rows.wall.count > 0 else { return }
            pen.setRenderPipelineState(kit.drawn["wall"]!)
            for (shape, high) in [(wall.shape, heights.wall), (wall.gaps, heights.gaps)] where high.contains(where: { $0 > 0.002 }) {
                pen.setVertexBuffer(shape.corners, offset: 0, index: 1)
                pen.setVertexBuffer(rows.buffer, offset: rows.wall.offset, index: 2)
                pen.setVertexBytes(high, length: high.count * 4, index: 3)
                pen.setFragmentBuffer(rows.buffer, offset: rows.wall.offset, index: 2)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: shape.count)
            }
        }
        private func build(_ half: SIMD2<Float>, _ rink: HockeyRink) {
            guard wall?.half != half else { return }
            let (per, tall) = (Float(HockeyRink.perPlace), FloorHockey.wall)
            let mouth = Float(rink.mouth) / per
            let made = [false, true].map { gaps in
                Self.shape(
                    FloorShapes.rink(
                        half: half, corner: Float(HockeyRink.corner) / per, mouth: mouth, high: tall.high,
                        thick: tall.thick, gaps: gaps), on: device)
            }
            guard let shape = made[0], let gaps = made[1] else { return }
            wall = (half, shape, gaps)
        }

        /// What the slabs are painted from.
        private func puzzles(for pen: MTLRenderCommandEncoder, _ field: MTLTexture, _ blocks: MTLTexture, _ look: FloorLook) {
            var people = look.people.map { SIMD4($0, 1) }
            for (index, texture) in [field, blocks, pictures].enumerated() { pen.setFragmentTexture(texture, index: index + 1) }
            pen.setFragmentBuffer(squares, offset: 0, index: 1)
            pen.setFragmentBuffer(whens, offset: 0, index: 2)
            pen.setFragmentBuffer(puzzleRows, offset: 0, index: 3)
            pen.setFragmentBytes(&people, length: people.count * MemoryLayout<SIMD4<Float>>.stride, index: 4)
        }

        /// The puzzle in the hand by itself, square on and evenly lit, for the crystal to look at.
        private func drawBoard(
            _ rows: Rows, _ light: FloorLight, _ look: FloorLook, _ scene: Page, _ work: MTLCommandBuffer
        ) {
            guard rows.held.count > 0, let field, let blocks else { return }
            var page = scene
            let focal: Float = 30 / 0.95
            page.view = simd_float4x4(columns: (
                SIMD4(2 * focal, 0, 0, 0), SIMD4(0, 2 * focal, 0, 0), SIMD4(0, 0, -2, -1), SIMD4(0, 0, 20, 30)))
            page.eye = SIMD4(0, 0, 30, focal)
            page.sun = SIMD4(simd_normalize(SIMD3(-0.4, 0.5, 0.9)), scene.sun.w)
            if look.isDark { (page.sunColour, page.sky) = (SIMD4(0.75, 0.8, 0.95, 0), SIMD4(0.5, 0.54, 0.66, 0.7)) }
            page.lamp = SIMD4(0, 0, 1000, 1)
            page.lampColour = .zero
            page.table.w = 0
            page.glow.w = 0
            page.holds.z = 0
            page.shows.x = 0
            let pass = MTLRenderPassDescriptor()
            pass.colorAttachments[0].texture = boardMany
            pass.colorAttachments[0].resolveTexture = board
            pass.colorAttachments[0].loadAction = .clear
            pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
            pass.colorAttachments[0].storeAction = .multisampleResolve
            pass.depthAttachment.texture = boardDepth
            pass.depthAttachment.clearDepth = 1
            pass.depthAttachment.storeAction = .dontCare
            guard let pen = work.makeRenderCommandEncoder(descriptor: pass) else { return }
            pen.setFrontFacing(.counterClockwise)
            pen.setCullMode(.back)
            pen.setDepthStencilState(nearest)
            pen.setRenderPipelineState(kit.drawn["slab"]!)
            pen.setVertexBytes(&page, length: MemoryLayout<Page>.stride, index: 0)
            pen.setFragmentBytes(&page, length: MemoryLayout<Page>.stride, index: 0)
            pen.setFragmentTexture(caustic, index: 0)
            pen.setVertexBuffer(slab.corners, offset: 0, index: 1)
            pen.setVertexBuffer(rows.buffer, offset: rows.held.offset, index: 2)
            puzzles(for: pen, field, blocks, look)
            pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: slab.count)
            pen.endEncoding()
        }

        private func draw(
            _ some: Rows.Part, _ name: String, _ buffer: MTLBuffer, _ pen: MTLRenderCommandEncoder
        ) {
            guard some.count > 0 else { return }
            pen.setRenderPipelineState(kit.drawn[name]!)
            pen.setVertexBuffer(buffer, offset: some.offset, index: 1)
            pen.setFragmentBuffer(buffer, offset: some.offset, index: 1)
            pen.setFragmentTexture(pictures, index: 0)
            pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: some.count)
        }

        /// The puzzles in their people's colours, all of them again when those change.
        private func paint(_ work: MTLCommandBuffer, _ look: FloorLook) {
            if isUnpainted, let field, let blocks, let squares, let puzzleRows,
                let pen = work.makeComputeCommandEncoder()
            {
                var people = look.people.map { SIMD4($0, 1) }
                pen.setBuffer(squares, offset: 0, index: 0)
                pen.setBuffer(puzzleRows, offset: 0, index: 1)
                pen.setBytes(&people, length: people.count * MemoryLayout<SIMD4<Float>>.stride, index: 2)
                for (name, texture) in [("field", field), ("blocks", blocks)] {
                    guard let state = kit.painted[name] else { continue }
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
        private func gather(_ work: MTLCommandBuffer, sun: SIMD3<Float>) {
            guard kit.gathers, simd_distance(sun, causticFor) > 0.005, let light = kit.drawn["caustic"],
                let kept = kit.drawn["kept"], let soft = kit.drawn["soft"]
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

        /// The back of the puzzle in the hand is to the reader, and there is all it takes to draw that.
        private func isBack(_ world: FloorWorld) -> Bool {
            guard let held = world.held, held.up > 0.02, held.isOver else { return false }
            return kit.drawn["under"] != nil && kit.drawn["plate"] != nil
        }
        private func page(_ world: FloorWorld, _ light: FloorLight, _ look: FloorLook, density: Float) -> Page {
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
            // Down in the ice it keeps the sun from nothing.
            let high = table.top - table.sunk
            page.table = SIMD4(0, 0, high * 0.96, high > 0.03 ? table.radius * 0.97 : 0)
            if let hockey = world.hockey { page.mark = SIMD4(0.2, -0.074, hockey.iced, world.evened) }
            let rink = world.rinkStands
            page.fence = SIMD4(rink.middle.x, -rink.middle.y, rink.size.x, rink.size.y)
            if let hockey = world.hockey {
                let per = Float(HockeyRink.perPlace)
                page.rink = SIMD4(hockey.half.x, hockey.half.y, Float(HockeyRink.corner) / per, hockey.iced)
                page.goal = SIMD4(
                    Float(hockey.match.rink.mouth) / per / 2, FloorHockey.wall.high * hockey.walled, FloorHockey.pocket, hockey.veil)
                if let lit = hockey.lit {
                    let colour = lit.side == .far ? rim(.near, look) : SIMD3(1, 0.9, 0.72)
                    page.score = SIMD4(colour, smooth(lit.much) * (lit.side == .far ? 1 : -1))
                }
            }
            let pose = world.crystalPose
            page.gem = SIMD4(pose.at, pose.size)
            page.turn = pose.turn.vector
            // The picture of its back is so many points of the screen across, and is laid over the crystal.
            let isBack = isBack(world)
            let foot = Float(LongPlayer.numbers.held.half)
            let half = isBack ? FloorBacks.across(world.backHalf) : foot
            let across = 2 * half * world.hand.radius * density
            let smaller = isBack ? log2(max(1, Float(FloorBacks.side) / max(1, across))) : 0
            page.holds = SIMD4(world.inGlass, world.held?.isOver == true ? -1 : 1, world.dim, smaller)
            page.shows = SIMD4(0, 0, isBack ? foot / half : FloorWorld.inHand / world.frontHalf, isBack ? 1 : 0)
            if let playing = world.playing, playing.picture > 0, let star = star(world) {
                let (at, size) = world.pictured
                page.picture = SIMD4(
                    at.x / frame.size.x * 2 - 1, 1 - at.y / frame.size.y * 2, size / frame.size.x, size / frame.size.y)
                (page.shows.x, page.shows.y) = (playing.picture, Float(star))
            }
            page.glow = SIMD4(world.glow, kit.gathers ? world.gathers : 0)
            (page.ground, page.far, page.shade) = (SIMD4(look.ground, 0), SIMD4(look.far, 0), SIMD4(look.shade, 0))
            (page.paper, page.block, page.clay) = (SIMD4(look.paper, 0), SIMD4(look.block, 0), SIMD4(look.clay, 0))
            (page.notch, page.seat) = (SIMD4(look.notch, 0), SIMD4(look.seat, 0))
            return page
        }

        private func smooth(_ much: Float) -> Float { min(1, max(0, much * 1.6)) }
        /// The colour on a mallet's rim: the reader's own, and nobody's at the far end, as no animal wears anybody's.
        private func rim(_ side: HockeyRink.Side, _ look: FloorLook) -> SIMD3<Float> {
            if side == .far { return look.isDark ? SIMD3(0.95, 0.89, 0.78) : SIMD3(0.17, 0.165, 0.18) }
            // The reader's chair is at the foot of the table.
            let chair = chairs.min { abs(remainder($0.turn - .pi / 2, 2 * .pi)) < abs(remainder($1.turn - .pi / 2, 2 * .pi)) }
            return look.people[min(chair?.slot ?? 0, look.people.count - 1)]
        }

        // MARK: - The rows

        private struct Rows {
            struct Part {
                var offset = 0
                var count = 0
            }
            let buffer: MTLBuffer
            var shades = Part(), slabs = Part(), solids = Part(), thrown = Part(), figures = Part(), inFront = Part()
            var held = Part()
            /// Air hockey's: the wall, its posts, each mallet, and what those keep from what they stand on.
            var wall = Part(), posts = Part(), far = Part(), near = Part(), onIce = Part()
        }

        private func rows(_ world: FloorWorld, _ light: FloorLight, _ look: FloorLook) -> Rows {
            let slabs = world.plan.slabs
            var shades: [ShadeRow] = []
            var laid: [SlabRow] = []
            shades.reserveCapacity(slabs.count + 1)
            laid.reserveCapacity(slabs.count)
            let isUp = (world.held?.up ?? 0) > 0.02
            var held: [SlabRow] = []
            let seen = world.hockey?.isUp == true ? world.frame.size / 2 / world.camera.scale * 1.12 : SIMD2(repeating: .infinity)
            for index in slabs.indices where world.here[index] > 0.01 {
                let (slab, rocking) = (slabs[index], world.rocking[index])
                // Close up on the rink there are puzzles far out of view.
                let off = simd_abs(slab.middle - world.camera.at) - slab.size / 2
                if off.x > seen.x || off.y > seen.y { continue }
                let layer = index < puzzles.count && puzzles[index] != nil ? Float(index) : -1
                let count = index < puzzles.count ? Float(puzzles[index]?.order.count ?? 0) : 0
                let month = SIMD4(world.ringLight(index), world.ringEven(index), 0, 0)
                if let now = world.held, now.slab == index {
                    // In the crystal, square on for that to look at.
                    held.append(
                        SlabRow(
                            at: SIMD4(0, 0, 0, world.painted[index]), turn: now.isOver ? SIMD4(0, 1, 0, 0) : SIMD4(0, 0, 0, 1),
                            size: SIMD4(slab.size.x, slab.size.y, layer, 1),
                            more: SIMD4(1 / max(slab.size.x, slab.size.y), now.along, now.settled, count),
                            light: SIMD4(world.behind, 0)))
                    // And on the crystal's foot, until that has it to itself.
                    let lying = world.lying(index)
                    let far = simd_clamp((now.up - 0.35) / 0.15, 0, 1)
                    let (x, y) = (slab.middle.x + 0.02, -slab.middle.y - 0.035)
                    let dark: Float = (look.isDark ? 0.7 : 0.42) * lying.shade
                    if dark > 0 {
                        let how = SIMD4(slab.size.x, slab.size.y, 0.045 + 0.2 * (1 - lying.shade), dark)
                        shades.append(ShadeRow(at: SIMD4(x, y, -0.074, -rocking.turn), how: how))
                    }
                    if far < 1 {
                        laid.append(
                            SlabRow(
                                at: SIMD4(lying.at, world.painted[index]), turn: lying.turn.vector,
                                size: SIMD4(slab.size.x, slab.size.y, layer, look.isDark ? 0.86 : 0.8),
                                more: SIMD4(lying.size, now.along, now.settled, count), light: SIMD4(0, far, 0, 1), month: month))
                    }
                    continue
                }
                let (here, lies) = (world.here[index], world.lies(index))
                let plays = world.plays(index)
                let up = lies.high + (plays?.up ?? 0)
                var turn = world.turn(of: index)
                if let plays, plays.turn != 0 { turn = turn * simd_quatf(angle: plays.turn, axis: SIMD3(0, 1, 0)) }
                let own: Float = look.isDark ? 0.86 : 0.8
                let keeps = own + (1 - own) * world.ringColour(index)
                let (x, y) = (slab.middle.x, -slab.middle.y)
                shades.append(
                    ShadeRow(
                        at: SIMD4(x + 0.02, y - 0.035, -0.074, -rocking.turn),
                        how: SIMD4(slab.size.x, slab.size.y, 0.045, (look.isDark ? 0.7 : 0.42) * max(0, 1 - max(0, up) * 1.6) * here)))
                laid.append(
                    SlabRow(
                        at: SIMD4(x, y, up, world.painted[index]), turn: turn.vector,
                        // Every board keeps its colour away from the light, a little under the glaze.
                        size: SIMD4(
                            slab.size.x, slab.size.y, layer, plays == nil || world.playing?.isStopped == true ? keeps : 1),
                        more: SIMD4(max(0.01, lies.size), plays?.along ?? 1, plays?.settled ?? 1, count),
                        light: SIMD4(0, lies.faded, 0, 1), month: month))
            }
            let table = world.table
            let iced = world.hockey?.iced ?? 0
            shades.append(
                ShadeRow(at: SIMD4(0, 0, -0.073, 0), how: SIMD4(table.radius * 1.5, 0, 0.08, (look.isDark ? 0.6 : 0.3) * (1 - iced))))

            var solids = [
                SolidRow(
                    at: SIMD4(0, 0, -table.sunk, table.radius),
                    // It is seen to turn, by its ribs and its dimple.
                    turn: simd_quatf(angle: -world.turning.turn, axis: SIMD3(0, 0, 1)).vector,
                    colour: SIMD4(look.white, 1 + min(1, max(0, world.turnedBack * 6 - 0.4))),
                    inner: SIMD4(look.white, Float(chairs.count)))
            ]
            let furniture = FloorFurniture(radius: table.radius, turns: chairs.map(\.turn))
            for (chair, stands) in zip(chairs, furniture.chairs) {
                // `turn` goes the way the floor's y does, toward the reader.
                let half = (atan2(-cos(chair.turn), -sin(chair.turn)) + .pi) / 2
                let colour = look.people[min(chair.slot, look.people.count - 1)]
                // One kept for somebody who has not come is of glass.
                solids.append(
                    SolidRow(
                        at: SIMD4(stands.at.x, -stands.at.y, -stands.size * 0.85 * iced, stands.size), turn: SIMD4(0, 0, sin(half), cos(half)),
                        colour: SIMD4(colour, chair.isAsked ? 4 : 0), inner: SIMD4(colour * 0.86, 0)))
            }
            let (bell, dome) = (world.bellPose, world.domePose)
            let goes = dome.turn.act(SIMD3(0, 0, -FloorShapes.buttonGoes * world.bell.down * dome.size))
            for (at, turn) in [(bell.at, bell.turn), (dome.at, dome.turn), (dome.at + goes, dome.turn)] {
                solids.append(
                    SolidRow(
                        at: SIMD4(at, bell.size), turn: turn.vector, colour: SIMD4(look.white, 3),
                        inner: SIMD4(look.brass, world.bell.hasSound ? 1 : 0)))
            }
            // What it keeps from the ground: away from the sun a little, and close all round.
            for (by, soft, dark, size) in [(Float(0.05), Float(0.14), Float(0.34), Float(2.04)), (0.3, 0.3, 0.26, 1.7)] {
                shades.append(
                    ShadeRow(
                        at: SIMD4(bell.at.x + by * bell.size, bell.at.y - by * 0.7 * bell.size, -0.073, 0),
                        how: SIMD4(size * bell.size, 0, soft * bell.size, (look.isDark ? dark * 1.5 : dark) * world.bell.here)))
            }
            var (thrown, behind, inFront): ([ThrownRow], [FigureRow], [FigureRow]) = ([], [], [])
            // The far ones first, so that a near one is drawn over them.
            let order = world.herd.indices.sorted { world.foot(of: $0).y < world.foot(of: $1).y }
            for index in order {
                guard let layer = layers[world.herd[index].kind], world.presence(index) > 0.02 else { continue }
                var row = figure(world, index, Float(layer), light, look, &thrown)
                row.x.w *= world.presence(index) / world.herd[index].here
                // As much light as the puzzle it stands on has.
                let on = world.rider == index ? nil : world.plan.slab(at: world.herd[index].at)
                row.tint *= SIMD4(repeating: ((1 - world.dim) * min(on.map(world.ringLight) ?? 1, 1 / (1 - world.dim))).squareRoot())
                // Over all of the table and its chairs, or under all of them.
                row.from.z = furniture.isBehind(world.herd[index].at, wide: world.width) ? 0.035 : max(row.from.z, table.radius * 0.9)
                if world.hockey?.kind == world.herd[index].kind {
                    // On its mallet, over all of that, and under a glass that is nearer.
                    row.from.z = 0.1
                    inFront.append(row)
                    continue
                }
                if world.carriesMallets(index) {
                    // What it carries is before it.
                    row.from.z = 0
                    behind.append(row)
                    continue
                }
                // Only on the floor, where nothing of the table's is before it.
                let isBefore =
                    world.rider == index
                    || (!isUp && world.crystal.high < 0.06 && world.foot(of: index).y > world.crystal.at.y)
                if isBefore { inFront.append(row) } else { behind.append(row) }
            }
            return pack(shades, laid, solids, thrown, behind, inFront, held, rink(world, look))
        }
        private struct Rink {
            var wall: [SolidRow] = [], posts: [SolidRow] = [], far: [SolidRow] = [], near: [SolidRow] = []
            var shades: [ShadeRow] = []
        }
        private func rink(_ world: FloorWorld, _ look: FloorLook) -> Rink {
            var out = Rink()
            let flat = SIMD4<Float>(0, 0, 0, 1)
            let clay = SIMD4(look.white, 0)
            func mix(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
            if world.hockey != nil || world.fence != nil {
                out.wall = [SolidRow(at: SIMD4(0, 0, 0, FloorHockey.wall.high), turn: flat, colour: clay, inner: SIMD4(look.white, -1))]
            }
            if let up = world.hockey?.walled, up > 0 {
                let (rink, half) = (world.rinkStands, world.rinkHalf)
                let mouth = Float(world.rink.mouth / HockeyRink.perPlace) / 2
                let size = (rink.size.x + rink.size.y) / 2
                for x: Float in [-1, 1] {
                    for y: Float in [-1, 1] {
                        let at = SIMD2(rink.middle.x, -rink.middle.y) + SIMD2(x * (mouth + 0.026), y * (half.y + 0.05)) * rink.size
                        out.posts.append(
                            SolidRow(
                                at: SIMD4(at.x, at.y, -(1 - up) * 0.18 * size, 0.056 * min(1, up * 5) * size), turn: flat,
                                colour: SIMD4(look.white, 3), inner: SIMD4(look.brass, 0)))
                    }
                }
            }
            for side in [HockeyRink.Side.far, .near] {
                guard let pose = world.malletPose(side) else { continue }
                // By night the floor's light is all by the table, and what stands to be taken is of a lighter clay for that.
                let light: Float = look.isDark ? mix(1.42, 1, world.hockey?.lighted ?? 0) : 1
                let row = SolidRow(
                    at: SIMD4(pose.at, pose.size), turn: flat, colour: SIMD4(look.white * light, 0),
                    inner: SIMD4(rim(side, look) * light, 0))
                if side == .far { out.far = [row] } else { out.near = [row] }
                // What it keeps from what it stands on, less the higher it is over that.
                let up = max(0, pose.at.z - FloorHockey.ice)
                let dark = max(0, 1 - up / pose.size) * world.malletsThere
                guard dark > 0.01 else { continue }
                let on = world.hockey != nil ? FloorHockey.ice : pose.at.z > -0.03 ? 0 : -FloorShapes.thick
                for (by, soft, much) in [(Float(0.05), Float(0.18), Float(0.36)), (0.24, 0.36, look.isDark ? 0.16 : 0.26)] {
                    out.shades.append(
                        ShadeRow(
                            at: SIMD4(pose.at.x + by * pose.size, pose.at.y - by * 0.8 * pose.size, on + 0.003, 0),
                            how: SIMD4(pose.size * 2.02, 0, soft * pose.size, much * dark)))
                }
            }
            return out
        }

        /// Animals plain enough to be made out in a few hundred squares, for the picture they all make.
        private static let plain = [
            "proofreader", "second-wind", "sprinter", "ice-breaker", "slow-cooker", "all-hands", "can-opener", "saboteur",
            "safecracker", "house-sitter", "potluck", "closer",
        ]
        private func star(_ world: FloorWorld) -> Int? {
            let here = Set(world.herd.map(\.kind))
            return (Self.plain.first { here.contains($0) && has($0) } ?? here.sorted().first(where: has)).flatMap { layers[$0] }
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
                    (light.lampAt - stands, k * (look.isDark ? 0.88 : 0.2) * (1 - world.evened), 1 + 0.5 * wide / max(0.2, light.lampAt.z), wide * (world.hockey != nil ? 1.1 : look.isDark ? 4.2 : 2.4)),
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
                            wide: SIMD4(across * wide * (across.x < 0 ? -1 : 1), dark * world.presence(index) * (1 - min(0.5, plan.z)))))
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
            _ inFront: [FigureRow], _ held: [SlabRow], _ rink: Rink
        ) -> Rows {
            func long<Row>(_ rows: [Row]) -> Int { (rows.count * MemoryLayout<Row>.stride + 255) / 256 * 256 }
            let all = long(shades) + long(slabs) + long(solids) + long(thrown) + long(behind) + long(inFront) + long(held)
                + long(rink.wall) + long(rink.posts) + long(rink.far) + long(rink.near) + long(rink.shades)
            if (ring[turnOf]?.length ?? 0) < all {
                ring[turnOf] = device.makeBuffer(length: all + 8192, options: .storageModeShared)
            }
            let buffer = ring[turnOf]!
            var offset = 0
            func put<Row: BitwiseCopyable>(_ rows: [Row]) -> Rows.Part {
                defer { offset += long(rows) }
                if !rows.isEmpty {
                    buffer.contents().advanced(by: offset).copyMemory(from: rows, byteCount: rows.count * MemoryLayout<Row>.stride)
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
            out.held = put(held)
            (out.wall, out.posts) = (put(rink.wall), put(rink.posts))
            (out.far, out.near, out.onIce) = (put(rink.far), put(rink.near), put(rink.shades))
            return out
        }
    }
#endif
