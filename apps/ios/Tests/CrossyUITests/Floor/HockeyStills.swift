#if canImport(Metal)
    import ImageIO
    import Metal
    import SwiftUI
    import UniformTypeIdentifiers
    import XCTest
    import simd

    @testable import CrossyFloor
    @testable import CrossyUI

    /// Pictures of air hockey on the floor to look at, drawn on the Mac. Only when asked, with the folder they go to:
    /// HOCKEY_STILLS=<folder> swift test --filter HockeyStills
    @MainActor
    final class HockeyStills: XCTestCase {
        struct Phone {
            let name: String
            let frame: FloorFrame
            let room: (top: Float, bottom: Float)
        }
        nonisolated static let max = Phone(
            name: "max", frame: FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12), room: (110, 34))
        nonisolated static let se = Phone(
            name: "se", frame: FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12), room: (66, 6))

        private func folder() throws -> URL {
            guard let folder = ProcessInfo.processInfo.environment["HOCKEY_STILLS"] else { throw XCTSkip("not asked for") }
            return URL(fileURLWithPath: folder)
        }
        private func ready(_ count: Int, _ isDark: Bool, _ phone: Phone, kinds: [String]? = nil) async throws -> (FloorRenderer, FloorWorld) {
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else {
                throw XCTSkip("no Metal device")
            }
            try await renderer.warm()
            await renderer.kit.finished()
            let laid = FloorFixture.laid(count)
            let look = FloorLook(isDark ? .observatory : .studio)
            renderer.dress(look)
            renderer.lay(laid.puzzles, chairs: FloorFixture.chairs)
            var world = FloorWorld(plan: laid.plan, tones: laid.puzzles.map { $0?.tone(look.people) })
            (world.frame, world.hockeyRoom, world.isDark) = (phone.frame, phone.room, isDark)
            world.chairs = FloorFixture.chairs.map(\.turn)
            world.stand(laid.standing())
            for one in world.herd { renderer.add(one.kind, picture: try XCTUnwrap(FloorPicture.porcelain(one.kind))) }
            _ = run(&world, 5)
            return (renderer, world)
        }
        @discardableResult
        private func run(_ world: inout FloorWorld, _ seconds: Float) -> [FloorTold] {
            for _ in 0..<Int(seconds * 120) { world.step(1 / 120) }
            return world.takeTold()
        }
        private func write(_ image: CGImage?, _ name: String) throws {
            let file = try folder().appendingPathComponent("\(name).png")
            let to = try XCTUnwrap(CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil))
            CGImageDestinationAddImage(to, try XCTUnwrap(image), nil)
            XCTAssertTrue(CGImageDestinationFinalize(to))
        }
        private func shoot(_ world: FloorWorld, _ renderer: FloorRenderer, _ name: String, scale: Float = 3) async throws {
            try write(await FloorGlimpse.image(of: world, by: renderer, scale: scale), name)
        }
        /// Some way into a rally: the glass on its way up the ice, both mallets out.
        private func rally(_ world: inout FloorWorld, against kind: String? = nil) {
            world.playHockey(against: kind)
            run(&world, 1.3)
            world.hockey!.match.place(SIMD2(150, world.hockey!.match.rink.bottom - 150))
            let from = world.hockey!.match.rink.middle + SIMD2(70, 190)
            world.hockey!.match.start(HockeyPuck(at: from, speed: SIMD2(620, -640)))
            run(&world, 0.14)
        }

        func test_rinks() async throws {
            _ = try folder()
            for phone in [Self.max, Self.se] {
                for count in [3, 40, 300] {
                    for isDark in [false, true] {
                        var (renderer, world) = try await ready(count, isDark, phone)
                        rally(&world)
                        try await shoot(world, renderer, "rink-\(phone.name)-\(count)-\(isDark ? "night" : "day")")
                    }
                }
            }
        }

        /// With what is written over it, as on the phone.
        func test_screens() async throws {
            _ = try folder()
            for (phone, top, isDark, score, won) in [
                (Self.max, CGFloat(62), false, HockeyScore(mine: 2, theirs: 3), Bool?.none), (Self.se, 20, true, HockeyScore(mine: 5, theirs: 4), true),
            ] {
                var (renderer, world) = try await ready(40, isDark, phone)
                rally(&world, against: "ice-breaker")
                let drawn = await FloorGlimpse.image(of: world, by: renderer, scale: 3)
                let image = try XCTUnwrap(drawn)
                let size = phone.frame.size
                let screen = ZStack(alignment: .top) {
                    Image(decorative: image, scale: 3)
                    FloorHockeyBar(now: .init(kind: "ice-breaker", score: score, hasWon: won)) {}.padding(.top, top)
                }
                .frame(width: CGFloat(size.x), height: CGFloat(size.y)).environment(\.colorScheme, isDark ? .dark : .light)
                let made = ImageRenderer(content: screen)
                made.scale = 3
                try write(made.cgImage, "screen-\(phone.name)-\(isDark ? "night" : "day")")
            }
        }

        func test_animals() async throws {
            _ = try folder()
            for kind in ["closer", "sprinter", "can-opener", "ice-breaker"] {
                var (renderer, world) = try await ready(40, kind == "sprinter" || kind == "ice-breaker", Self.max)
                rally(&world, against: kind)
                run(&world, 0.12)
                try await shoot(world, renderer, "animal-\(kind)")
            }
        }

        func test_goal() async throws {
            _ = try folder()
            for isDark in [false, true] {
                for side in [HockeyRink.Side.far, .near] {
                    var (renderer, world) = try await ready(40, isDark, Self.max)
                    rally(&world)
                    let rink = world.hockey!.match.rink
                    let y = side == .far ? rink.top + 22 : rink.bottom - 22
                    world.hockey!.match.start(HockeyPuck(at: SIMD2(236, y), speed: SIMD2(60, side == .far ? -900 : 900)))
                    for shot in 0..<4 {
                        run(&world, 0.075)
                        try await shoot(world, renderer, "goal-\(isDark ? "night" : "day")-\(side == .far ? "far" : "near")-\(shot)", scale: 2)
                    }
                    run(&world, 0.36)
                    try await shoot(world, renderer, "goal-\(isDark ? "night" : "day")-\(side == .far ? "far" : "near")-up", scale: 2)
                }
            }
        }

        /// The wall as it comes, every twelfth of a second or so.
        func test_rising() async throws {
            _ = try folder()
            for (count, isDark) in [(3, false), (40, true), (300, false)] {
                var (renderer, world) = try await ready(count, isDark, Self.max)
                world.playHockey()
                for shot in 0..<9 {
                    try await shoot(world, renderer, "rising-\(count)-\(isDark ? "night" : "day")-\(shot)", scale: 2)
                    run(&world, 0.125)
                }
                world.leaveHockey()
                for shot in 0..<9 {
                    try await shoot(world, renderer, "leaving-\(count)-\(isDark ? "night" : "day")-\(shot)", scale: 2)
                    run(&world, 0.125)
                }
            }
        }

        /// The mallets by the table as somebody finds them, and close to.
        func test_mallets() async throws {
            _ = try folder()
            for phone in [Self.max, Self.se] {
                for count in [3, 40, 300] {
                    for isDark in [false, true] {
                        var (renderer, world) = try await ready(count, isDark, phone)
                        world.open(hockey: true, isOut: true)
                        _ = run(&world, 3)
                        try await shoot(world, renderer, "mallets-\(phone.name)-\(count)-\(isDark ? "night" : "day")")
                        world.send(to: min(count - 1, 4))
                        _ = run(&world, 4)
                        try await shoot(world, renderer, "mallets-away-\(phone.name)-\(count)-\(isDark ? "night" : "day")")
                    }
                }
            }
        }

        private func flick(_ world: inout FloorWorld, _ way: SIMD2<Float>, _ speed: Float) {
            world.press(at: world.crystal.at)
            let from = world.crystal.at
            for i in 1...14 {
                world.drag(to: from + way * speed * Float(i) / 120 / world.camera.scale)
                world.step(1 / 120)
            }
            world.letGo(speed: way * speed)
        }
        /// The animal coming with them, from the moment the glass is flicked.
        func test_coming() async throws {
            _ = try folder()
            for (count, isDark) in [(3, false), (40, false), (300, true)] {
                var (renderer, world) = try await ready(count, isDark, Self.max)
                world.open(hockey: true, isOut: false)
                flick(&world, simd_normalize(SIMD2(0.5, 0.9)), 900)
                for _ in 0..<1200 where world.mallets == nil { world.step(1 / 120) }
                for shot in 0..<12 {
                    try await shoot(world, renderer, String(format: "coming-%d-%02d", count, shot), scale: 2)
                    run(&world, 0.21)
                }
            }
        }
        /// The wall showing itself, a picture at each time the glass meets it, and then the mallet taken.
        func test_wall() async throws {
            _ = try folder()
            for (count, isDark) in [(3, true), (40, false), (300, false)] {
                var (renderer, world) = try await ready(count, isDark, Self.max)
                world.open(hockey: true, isOut: false)
                var (shot, turn, met) = (0, Float(0.5), 0)
                for _ in 0..<40 where world.fence?.isWhole != true {
                    flick(&world, SIMD2(cos(turn), sin(turn)), 1500)
                    for _ in 0..<110 {
                        world.step(1 / 120)
                        guard let now = world.fence?.count, now != met else { continue }
                        met = now
                        run(&world, 0.07)
                        try await shoot(world, renderer, String(format: "wall-%d-%02d", count, shot), scale: 2)
                        shot += 1
                    }
                    turn += 2.2
                }
                run(&world, 2.5)
                try await shoot(world, renderer, "wall-\(count)-whole", scale: 3)
                world.takeMallet(finger: nil)
                for k in 0..<8 {
                    try await shoot(world, renderer, "wall-\(count)-taken-\(k)", scale: 2)
                    run(&world, 0.14)
                }
            }
        }
        /// The mallet by the table taken by a finger that goes on.
        func test_taken() async throws {
            _ = try folder()
            var (renderer, world) = try await ready(40, false, Self.max)
            world.open(hockey: true, isOut: true)
            run(&world, 3)
            let from = world.camera.see(world.malletPose(.near)!.at, in: world.frame).at
            world.takeMallet(finger: from)
            for k in 0..<9 {
                try await shoot(world, renderer, "taken-\(k)", scale: 2)
                for i in 0..<15 {
                    world.pointHockey(from + (SIMD2(240, 740) - from) * min(1, Float(k * 15 + i) / 90))
                    world.step(1 / 120)
                }
            }
            world.leaveHockey()
            for k in 0..<9 {
                try await shoot(world, renderer, "put-back-\(k)", scale: 2)
                run(&world, 0.16)
            }
        }

        /// With less motion: the way in and out, which fades, and the mallets that are simply there after a flick.
        func test_calm() async throws {
            _ = try folder()
            for isDark in [false, true] {
                var (renderer, world) = try await ready(40, isDark, Self.max)
                world.isCalm = true
                world.open(hockey: true, isOut: false)
                flick(&world, simd_normalize(SIMD2(0.5, 0.9)), 900)
                run(&world, 0.3)
                let name = "calm-\(isDark ? "night" : "day")"
                try await shoot(world, renderer, "\(name)-mallets", scale: 2)
                world.takeMallet(finger: nil)
                for k in 0..<6 {
                    try await shoot(world, renderer, "\(name)-comes-\(k)", scale: 2)
                    run(&world, 0.1)
                }
                world.hockey!.match.start(HockeyPuck(at: SIMD2(280, 600), speed: SIMD2(620, -640)))
                run(&world, 0.14)
                try await shoot(world, renderer, "\(name)-plays", scale: 2)
                world.leaveHockey()
                for k in 0..<6 {
                    try await shoot(world, renderer, "\(name)-goes-\(k)", scale: 2)
                    run(&world, 0.1)
                }
            }
        }

        /// How long a frame takes while it is played, on this Mac, beside the floor's own at rest and with the glass slid.
        func test_times() async throws {
            _ = try folder()
            for count in [3, 40, 300] {
                var (renderer, world) = try await ready(count, true, Self.max)
                func time(_ name: String, _ each: (inout FloorWorld, Int) -> Void) async {
                    var (gpu, cpu): ([Double], [Double]) = ([], [])
                    let how = MTLTextureDescriptor.texture2DDescriptor(
                        pixelFormat: FloorRenderer.format, width: 1320, height: 2868, mipmapped: false)
                    how.usage = .renderTarget
                    how.storageMode = .private
                    let target = renderer.device.makeTexture(descriptor: how)!
                    for k in 0..<240 {
                        let began = Date()
                        each(&world, k)
                        world.step(1 / 120)
                        var work: MTLCommandBuffer?
                        renderer.draw(world, to: target) { work = $0 }
                        cpu.append(Date().timeIntervalSince(began) * 1000)
                        await work?.completed()
                        gpu.append((work!.gpuEndTime - work!.gpuStartTime) * 1000)
                    }
                    print(String(format: "TIMES %3d %-8@ chip %.2f ms (worst %.2f)  step and send %.2f ms (worst %.2f)", count, name as NSString, gpu.sorted()[120], gpu.max()!, cpu.sorted()[120], cpu.max()!))
                }
                world.press(at: .zero)
                await time("slid") { world, k in world.drag(to: SIMD2(sin(Float(k) / 20), cos(Float(k) / 20)) * 1.2) }
                world.letGo(speed: .zero)
                world.playHockey()
                run(&world, 1.2)
                await time("played") { world, k in
                    let glass = world.onScreen(world.crystal.at)
                    world.pointHockey(SIMD2(glass.x, Swift.max(600, glass.y + 80 - Float(k % 20) * 3)))
                }
            }
        }
    }
#endif
