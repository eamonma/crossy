#if canImport(Metal)
    import CrossyFloor
    import Metal
    import XCTest
    import simd

    @testable import CrossyUI

    /// How long the floor's frames take on this Mac with two hundred puzzles, at an iPhone's size and density: for a
    /// change to be measured against what was there. Only when asked:
    /// FLOOR_FRAMES=1 swift test --filter FloorFrames
    @MainActor
    final class FloorFrames: XCTestCase {
        func test_twoHundredPuzzles() async throws {
            guard ProcessInfo.processInfo.environment["FLOOR_FRAMES"] != nil else { throw XCTSkip("not asked for") }
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else {
                throw XCTSkip("no Metal device")
            }
            try await renderer.warm()
            await renderer.kit.finished()
            let answer = FloorFixture.answer(200)
            let laid = FloorLaid(stones: answer.stones, tiles: answer.tiles)
            for isDark in [false, true] {
                let look = FloorLook(isDark ? .observatory : .studio)
                renderer.dress(look)
                renderer.lay(laid.puzzles, chairs: FloorFixture.chairs)
                for kind in laid.standing().map(\.kind) where !renderer.has(kind) {
                    renderer.add(kind, picture: try XCTUnwrap(FloorPicture.porcelain(kind)))
                }
                var world = FloorWorld(plan: laid.plan, tones: laid.puzzles.map { $0?.tone(look.people) })
                world.frame = FloorStills.frame
                world.isDark = isDark
                ready(&world, laid)
                for _ in 0..<600 where world.step(1 / 120) {}
                // A slow hand, round and round over the floor, and then every puzzle played.
                world.press(at: world.crystal.at)
                try measure("slow hand, \(isDark ? "night" : "day")", &world, renderer) { world, i in
                    let a = Float(i) / 900 * 2 * .pi
                    world.drag(to: SIMD2(cos(a) * 3.5, sin(a) * 6))
                }
                XCTAssertNotNil(world.rings.month, "a month is lit while it is measured")
                world.letGo(speed: .zero)
                world.sitDown()
                try measure("every puzzle plays, \(isDark ? "night" : "day")", &world, renderer) { _, _ in }
            }
        }
        private func ready(_ world: inout FloorWorld, _ laid: FloorLaid) {
            world.stand(laid.standing())
            world.setMonths(laid.months)
        }

        private func measure(
            _ name: String, _ world: inout FloorWorld, _ renderer: FloorRenderer, _ hand: (inout FloorWorld, Int) -> Void
        ) throws {
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorRenderer.format, width: 1320, height: 2868, mipmapped: false)
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .private
            let target = try XCTUnwrap(renderer.device.makeTexture(descriptor: how))
            var (steps, sends, draws): ([Double], [Double], [Double]) = ([], [], [])
            for i in 0..<900 {
                hand(&world, i)
                let began = CFAbsoluteTimeGetCurrent()
                world.step(1 / 120)
                _ = world.takeTold()
                let stepped = CFAbsoluteTimeGetCurrent()
                var work: MTLCommandBuffer?
                XCTAssertTrue(renderer.draw(world, to: target) { work = $0 })
                let sent = CFAbsoluteTimeGetCurrent()
                work?.waitUntilCompleted()
                guard i >= 60, let work else { continue }
                steps.append(stepped - began)
                sends.append(sent - stepped)
                draws.append(work.gpuEndTime - work.gpuStartTime)
            }
            func said(_ all: [Double]) -> String {
                let all = all.sorted()
                return String(format: "%.2f ms, 95 of 100 under %.2f", all[all.count / 2] * 1000, all[all.count * 95 / 100] * 1000)
            }
            print("FRAMES \(name): moves \(said(steps)); sends \(said(sends)); draws \(said(draws))")
        }
    }
#endif
