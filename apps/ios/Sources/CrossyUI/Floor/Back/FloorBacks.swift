// Puts the back of the puzzle in the hand where the crystal looks at it, lit as the hand has turned it. It keeps the
// last few that were baked, on the graphics chip and nowhere else. The twin of
// apps/web/src/crews/floor/back/undersides.ts.

#if canImport(Metal)
    import CrossyFloor
    import CrossyLongPlayer
    import Metal
    import simd

    /// A baked back on the graphics chip.
    struct FloorBack: @unchecked Sendable {
        fileprivate let shape: MTLTexture
        fileprivate let coat: MTLTexture
        fileprivate let pin: Baked.Pin?

        /// Eight million bytes to hand over, so this is not for the main thread either.
        init?(_ baked: Baked, on device: MTLDevice) {
            func put(_ bytes: [UInt8]) -> MTLTexture? {
                // Linear in every sense: no colour space, and no smaller sizes of it.
                let how = MTLTextureDescriptor.texture2DDescriptor(
                    pixelFormat: .rgba8Unorm, width: baked.wide, height: baked.tall, mipmapped: false)
                how.usage = .shaderRead
                how.storageMode = .shared
                let texture = device.makeTexture(descriptor: how)
                texture?.replace(
                    region: MTLRegionMake2D(0, 0, baked.wide, baked.tall), mipmapLevel: 0, withBytes: bytes,
                    bytesPerRow: baked.wide * 4)
                return texture
            }
            guard let shape = put(baked.shape), let coat = put(baked.coat) else { return nil }
            (self.shape, self.coat, pin) = (shape, coat, baked.pin)
        }
    }

    @MainActor
    final class FloorBacks {
        /// As in the shader.
        private struct Under {
            var size = SIMD4<Float>.zero, clay = SIMD4<Float>.zero, pin = SIMD4<Float>.zero
            var sun = SIMD4<Float>.zero, sunColour = SIMD4<Float>.zero, sky = SIMD4<Float>.zero, earth = SIMD4<Float>.zero
            var up = SIMD4<Float>.zero, view = SIMD4<Float>.zero, key = SIMD4<Float>.zero, bar = SIMD4<Float>.zero
        }
        /// Points a side of what the crystal looks at, how many sizes of that there are, and how many backs are kept.
        static let side = 1024
        /// How much of it the longer side of a puzzle takes: nearly all, and room for a smooth edge.
        nonisolated static let share: Float = 0.98
        private static let sizes = 4
        private static let keeps = 3

        private let device: MTLDevice
        /// The last used is the last.
        private var kept: [(key: FloorBackKey, back: FloorBack)] = []
        /// What the crystal is given to look at. Made when a back is first looked at.
        private(set) lazy var picture: MTLTexture? = {
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorKit.format, width: Self.side, height: Self.side, mipmapped: true)
            how.mipmapLevelCount = Self.sizes
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .private
            return device.makeTexture(descriptor: how)
        }()

        /// What stands in for a back that is not there yet, of which nothing is seen.
        private lazy var blank: MTLTexture? = {
            let how = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
            how.usage = .shaderRead
            how.storageMode = .shared
            let texture = device.makeTexture(descriptor: how)
            texture?.replace(
                region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [128, 128, 128, 200] as [UInt8],
                bytesPerRow: 4)
            return texture
        }()

        init(_ device: MTLDevice) { self.device = device }

        func has(_ key: FloorBackKey) -> Bool { kept.contains { $0.key == key } }
        func keep(_ key: FloorBackKey, _ back: FloorBack) {
            kept.removeAll { $0.key == key }
            kept.append((key, back))
            if kept.count > Self.keeps { kept.removeFirst() }
        }

        /// Half of the whole picture, when half the sides of the puzzle in it are these.
        static func across(_ half: SIMD2<Float>) -> Float { max(half.x, half.y) / share }

        /// Draws it into `picture`. `half` is half its sides, `turn` how the crystal has it, and `there` how far it
        /// has come up on the clay.
        func draw(
            _ key: FloorBackKey?, there: Float, half: SIMD2<Float>, turn: simd_quatf, isDark: Bool,
            by state: MTLRenderPipelineState, _ work: MTLCommandBuffer
        ) {
            guard let picture else { return }
            let back = key.flatMap { key in kept.last { $0.key == key }?.back }
            if let key, let back, kept.last?.key != key { keep(key, back) }
            var under = lit(turn, isDark)
            let share = half / max(half.x, half.y)
            under.size = SIMD4(share.x, share.y, back == nil ? 0 : there, isDark ? 1 : 0)
            if let pin = back?.pin { under.pin = SIMD4(Float(pin.x), Float(pin.y), Float(pin.r), 0) }
            let pass = MTLRenderPassDescriptor()
            pass.colorAttachments[0].texture = picture
            pass.colorAttachments[0].loadAction = .clear
            pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
            pass.colorAttachments[0].storeAction = .store
            guard let pen = work.makeRenderCommandEncoder(descriptor: pass) else { return }
            pen.setRenderPipelineState(state)
            pen.setVertexBytes(&under, length: MemoryLayout<Under>.stride, index: 0)
            pen.setFragmentBytes(&under, length: MemoryLayout<Under>.stride, index: 0)
            pen.setFragmentTexture(back?.shape ?? blank, index: 0)
            pen.setFragmentTexture(back?.coat ?? blank, index: 1)
            pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
            pen.endEncoding()
            guard let pen = work.makeBlitCommandEncoder() else { return }
            pen.generateMipmaps(for: picture)
            pen.endEncoding()
        }

        /// The lights stand still and the puzzle turns, so they are put into its own space: right, up and out as
        /// whoever looks at its back has them.
        private func lit(_ turn: simd_quatf, _ isDark: Bool) -> Under {
            let axes = FloorCamera.axes
            let right: SIMD3<Float> = turn.act(SIMD3<Float>(-1, 0, 0))
            let up: SIMD3<Float> = turn.act(SIMD3<Float>(0, 1, 0))
            let out: SIMD3<Float> = turn.act(SIMD3<Float>(0, 0, -1))
            func asIt(_ way: SIMD3<Float>) -> SIMD4<Float> {
                SIMD4(simd_dot(right, way), simd_dot(up, way), simd_dot(out, way), 0)
            }
            func three(_ v: [Double]) -> SIMD3<Float> { SIMD3(Float(v[0]), Float(v[1]), Float(v[2])) }
            func asReader(_ v: [Double]) -> SIMD4<Float> {
                let way = simd_normalize(three(v))
                let across: SIMD3<Float> = axes.right * way.x + axes.up * way.y
                return asIt(across + axes.near * way.z)
            }
            let all = LongPlayer.numbers
            let kind = isDark ? all.light.night : all.light.day
            let clay = all.colours(dark: isDark).clay
            var under = Under()
            under.clay = SIMD4(three([clay.red, clay.green, clay.blue]) / 255, 0)
            (under.sun, under.key, under.bar) = (asReader(all.light.sun), asReader(all.light.key), asReader(all.light.bar))
            (under.view, under.up) = (asIt(axes.near), asIt(SIMD3(0, 0, 1)))
            under.sunColour = SIMD4(three(kind.sun), 0)
            (under.sky, under.earth) = (SIMD4(three(kind.sky), 0), SIMD4(three(kind.earth), 0))
            return under
        }
    }
#endif
