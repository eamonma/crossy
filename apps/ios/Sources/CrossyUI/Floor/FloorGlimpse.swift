// A still picture of a crew's floor, for the crew's page: the last puzzle they solved with the crystal on it, and
// the table beside. It is drawn once for what is there, by the floor's own renderer.

#if canImport(Metal)
    import CoreGraphics
    import CrossyFloor
    import Metal
    import simd

    @MainActor
    enum FloorGlimpse {
        /// `size` in points, `scale` pixels to a point. Nil where there is no Metal.
        static func draw(
            _ laid: FloorLaid, chairs: [FloorChair], look: FloorLook, size: SIMD2<Float>, scale: Float
        ) async -> CGImage? {
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else { return nil }
            do { try await renderer.warm() } catch { return nil }
            // It is drawn once, so with everything.
            await renderer.kit.finished()
            renderer.dress(look)
            renderer.lay(laid.puzzles, chairs: chairs)
            for kind in laid.standing().map(\.kind) {
                if let picture = await Task.detached(operation: { FloorPicture.porcelain(kind) }).value {
                    renderer.add(kind, picture: picture)
                }
            }
            return await image(of: posed(laid, look: look, size: size), by: renderer, scale: scale)
        }

        static func posed(_ laid: FloorLaid, look: FloorLook, size: SIMD2<Float>) -> FloorWorld {
            var world = FloorWorld(plan: laid.plan, tones: laid.puzzles.map { $0?.tone(look.people) })
            world.isDark = look.isDark
            world.isCalm = true
            world.stand(laid.standing())
            world.paint(laid.puzzles.map { $0 != nil })
            world.frame = FloorFrame(size: size)
            // Close enough to make out, whatever the size of the floor.
            let newest = laid.plan.slabs.last?.middle ?? .zero
            let far = simd_length(newest)
            world.camera = FloorCamera(
                at: newest - newest / max(far, 0.01) * min(far * 0.38, 0.55), scale: size.y / 2.6)
            if let last = laid.plan.slabs.indices.last { world.send(to: last) }
            for _ in 0..<1200 where world.step(1 / 60) {}
            return world
        }

        static func image(of world: FloorWorld, by renderer: FloorRenderer, scale: Float) async -> CGImage? {
            let (w, h) = (Int(world.frame.size.x * scale), Int(world.frame.size.y * scale))
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorRenderer.format, width: w, height: h, mipmapped: false)
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .shared
            guard w > 0, h > 0, let target = renderer.device.makeTexture(descriptor: how) else { return nil }
            var work: MTLCommandBuffer?
            guard renderer.draw(world, to: target, end: { work = $0 }) else { return nil }
            await work?.completed()
            let info = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
            guard work?.status == .completed, let space = CGColorSpace(name: CGColorSpace.sRGB),
                let to = CGContext(
                    data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: info),
                let bytes = to.data
            else { return nil }
            target.getBytes(bytes, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
            return to.makeImage()
        }
    }
#endif
