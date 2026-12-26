#if canImport(Metal)
    import CrossyFloor
    import ImageIO
    import Metal
    import UniformTypeIdentifiers
    import XCTest
    import simd

    @testable import CrossyUI

    /// Pictures of the floor to look at, drawn on the Mac. Only when asked, with the folder they go to:
    /// FLOOR_STILLS=<folder> swift test --filter FloorStills
    @MainActor
    final class FloorStills: XCTestCase {
        static let frame = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 60, right: 12)

        struct Still {
            let name: String
            let count: Int
            let isDark: Bool
            var pose: (inout FloorWorld) -> Void = { _ in }
        }
        static let all: [Still] = [
            Still(name: "25-day", count: 25, isDark: false) { $0.send(to: 6) },
            Still(name: "25-night", count: 25, isDark: true) { $0.send(to: 6) },
            Still(name: "1-day-bare", count: 1, isDark: false) { world in
                world.press(at: .zero)
                world.drag(to: SIMD2(0, -0.9))
            },
            Still(name: "25-day-close", count: 25, isDark: false) { world in
                world.send(to: 6)
                for _ in 0..<1200 where world.step(1 / 120) {}
                world.look(scale: 170, holding: world.crystal.at + SIMD2(0.5, 0.3), under: FloorStills.frame.size / 2)
            },
            Still(name: "200-table-night", count: 200, isDark: true),
            Still(name: "200-table-day", count: 200, isDark: false),
        ]

        func test_stills() async throws {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            let only = ProcessInfo.processInfo.environment["FLOOR_ONLY"]
            for still in Self.all where only.map({ still.name.contains($0) }) ?? true {
                try await draw(still, to: URL(fileURLWithPath: folder))
            }
        }

        private func draw(_ still: Still, to folder: URL) async throws {
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else {
                throw XCTSkip("no Metal device")
            }
            try await renderer.warm()
            let puzzles = FloorFixture.puzzles(still.count)
            let look = FloorLook(still.isDark ? .observatory : .studio)
            renderer.dress(look)
            renderer.lay(puzzles, chairs: FloorFixture.chairs)
            let plan = FloorPlan(puzzles.map(\.stone))
            var world = FloorWorld(plan: plan, tones: puzzles.map { $0.tone(look.people) })
            world.frame = Self.frame
            world.isDark = still.isDark
            world.stand(FloorStands.on(puzzles, plan))
            for one in world.herd { renderer.add(one.kind, picture: try XCTUnwrap(FloorPicture.porcelain(one.kind))) }
            for _ in 0..<600 where world.step(1 / 120) {}
            still.pose(&world)
            for _ in 0..<1200 where world.step(1 / 120) {}

            let (w, h) = (Int(Self.frame.size.x) * 2, Int(Self.frame.size.y) * 2)
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorRenderer.format, width: w, height: h, mipmapped: false)
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .shared
            let target = try XCTUnwrap(device.makeTexture(descriptor: how))
            var work: MTLCommandBuffer?
            XCTAssertTrue(renderer.draw(world, to: target) { work = $0 })
            await work?.completed()
            var bytes = [UInt8](repeating: 0, count: w * h * 4)
            target.getBytes(&bytes, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
            let info = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
            let image = bytes.withUnsafeMutableBytes {
                CGContext(
                    data: $0.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info)?.makeImage()
            }
            let file = folder.appendingPathComponent("\(still.name).png")
            let to = try XCTUnwrap(CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil))
            CGImageDestinationAddImage(to, try XCTUnwrap(image), nil)
            XCTAssertTrue(CGImageDestinationFinalize(to))
        }
    }
#endif
