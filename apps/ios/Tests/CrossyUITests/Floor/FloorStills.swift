#if canImport(Metal)
    import CrossyCopy
    import CrossyFloor
    import ImageIO
    import Metal
    import SwiftUI
    import UniformTypeIdentifiers
    import XCTest
    import simd

    @testable import CrossyUI

    extension FloorChair {
        /// Six people, of whom three have been asked and have not come.
        fileprivate static let kept = (0..<6).map { i in
            let turn: Float = Float.pi / 2 + Float(i) * Float.pi / 3
            return FloorChair(slot: i, turn: turn, isAsked: i % 2 == 1)
        }
    }

    /// Pictures of the floor to look at, drawn on the Mac. Only when asked, with the folder they go to:
    /// FLOOR_STILLS=<folder> swift test --filter FloorStills
    @MainActor
    final class FloorStills: XCTestCase {
        nonisolated static let frame = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12)

        struct Still {
            let name: String
            let count: Int
            let isDark: Bool
            var frame = FloorStills.frame
            var chairs = FloorFixture.chairs
            var pose: (inout FloorWorld) -> Void = { _ in }
        }
        nonisolated static let small = FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12)
        /// Chairs kept for people who have been asked and have not come, one over a puzzle and one over the ground.
        static let kept: [Still] = [false, true].flatMap { isDark in
            [("rest", false), ("up", true)].map { name, isUp in
                Still(
                    name: "kept-\(isDark ? "night" : "day")-\(name)", count: 10, isDark: isDark,
                    chairs: FloorChair.kept, pose: after(2) { $0.raiseTable(isUp) })
            }
        }
        /// The table up, and turned back far enough for some to have gone, on a small phone and a large one.
        static let tables: [Still] = [1, 3, 10, 25, 200].flatMap { count in
            [(false, small, "small"), (true, small, "small"), (false, frame, "large"), (true, frame, "large")].flatMap { isDark, frame, size in
                let name = "tables-\(count)-\(isDark ? "night" : "day")-\(size)"
                return [
                    Still(name: "\(name)-rest", count: count, isDark: isDark, frame: frame),
                    Still(name: "\(name)-up", count: count, isDark: isDark, frame: frame, pose: after(2) { world in
                        world.raiseTable(true)
                        world.setSound(isDark)
                    }),
                    Still(name: "\(name)-back", count: count, isDark: isDark, frame: frame, pose: after(4) { $0.turnBack(to: count - max(1, min(5, count / 3))) }),
                ]
            }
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
        static func after(_ seconds: Float, _ change: @escaping (inout FloorWorld) -> Void) -> (inout FloorWorld) -> Void {
            { world in
                change(&world)
                for _ in 0..<Int(seconds * 120) { world.step(1 / 120) }
            }
        }
        static let held: [Still] = [false, true].flatMap { isDark in
            let light = isDark ? "night" : "day"
            let takeUp: (inout FloorWorld) -> Void = { $0.takeUp(6) }
            return [
                Still(name: "held-rising-\(light)", count: 25, isDark: isDark, pose: after(0.75, takeUp)),
                Still(name: "held-\(light)", count: 25, isDark: isDark, pose: after(3, takeUp)),
                Still(name: "held-turning-\(light)", count: 25, isDark: isDark) { world in
                    after(3, takeUp)(&world)
                    _ = world.pressHand(at: world.hand.middle)
                    world.turnHand(by: SIMD2(world.hand.radius * 0.8, 20))
                    world.step(1 / 120)
                },
                Still(name: "held-back-\(light)", count: 25, isDark: isDark) { world in
                    after(3, takeUp)(&world)
                    after(3) { $0.turnOver() }(&world)
                },
                Still(name: "held-playing-\(light)", count: 25, isDark: isDark) { world in
                    after(3, takeUp)(&world)
                    _ = world.pressHand(at: world.hand.middle)
                    world.turnHand(by: SIMD2(-world.hand.radius * 0.55, 0))
                    for _ in 0..<60 { world.step(1 / 120) }
                },
            ]
        }
        /// Every count, day and night, with the crystal out among them.
        static let counts: [Still] = FloorFixture.counts.flatMap { count in
            [false, true].map { isDark in
                Still(name: "count-\(count)-\(isDark ? "night" : "day")", count: count, isDark: isDark, pose: after(6) { world in
                    world.send(to: count * 3 / 5)
                })
            }
        }
        static let few: [Still] = [
            Still(name: "held-mini-day", count: 25, isDark: false, pose: after(3) { $0.takeUp(7) }),
            Still(name: "held-200-night", count: 200, isDark: true, pose: after(3) { $0.takeUp(150) }),
        ]
        static let table: [Still] = [
            Still(name: "table-up-night", count: 50, isDark: true, pose: after(2) { $0.raiseTable(true); $0.setSound(true) }),
            Still(name: "table-up-day", count: 200, isDark: false, pose: after(2) { $0.raiseTable(true) }),
            Still(name: "table-back-day", count: 50, isDark: false, pose: after(6) { world in
                world.stand(FloorFixture.laid(50).standing(shown: 17))
                world.turnBack(to: 17)
            }),
        ]
        /// At rest and with a month lit, under a hand that has slowed on it.
        static let rings: [Still] = [40, 200].flatMap { count in
            [false, true].flatMap { isDark in
                let name = "rings-\(count)-\(isDark ? "night" : "day")"
                return [Still(name: "\(name)-rest", count: count, isDark: isDark)]
                    + [count * 3 / 4, count - 6].map { slab in
                        Still(name: "\(name)-\(slab)", count: count, isDark: isDark, pose: after(2) { world in
                            let answer = FloorFixture.answer(count)
                            let months = FloorLaid(stones: answer.stones, tiles: answer.tiles).months
                            world.setMonths(FloorFixture.solvedOrder(count).map { months[$0] })
                            world.press(at: .zero)
                            world.drag(to: world.plan.slabs[slab].middle)
                        })
                    }
            }
        }
        static let playing: [Still] = [25, 200].flatMap { count in
            [Float(1.35), 3, 6, 9.5, 12.6].map { seconds in
                Still(name: "playing-\(count)-\(seconds)", count: count, isDark: count == 200, pose: after(seconds) { world in
                    world.send(to: 0)
                    for _ in 0..<600 { world.step(1 / 120) }
                    world.sitDown()
                    while world.playing == nil { world.step(1 / 120) }
                })
            }
        }

        func test_stills() async throws {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            let only = ProcessInfo.processInfo.environment["FLOOR_ONLY"]
            for still in Self.all + Self.counts + Self.few + Self.held + Self.table + Self.kept + Self.tables + Self.rings + Self.playing where only.map({ still.name.contains($0) }) ?? true {
                try await draw(still, to: URL(fileURLWithPath: folder))
            }
        }

        func test_glimpses() async throws {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            for (count, isDark) in [(1, false), (10, true), (25, false), (200, true)] {
                let image = await FloorGlimpse.draw(
                    FloorFixture.laid(count), chairs: FloorFixture.chairs, look: FloorLook(isDark ? .observatory : .studio),
                    size: SIMD2(370, 230), scale: 2)
                try write(image, "glimpse-\(count)-\(isDark ? "night" : "day")", URL(fileURLWithPath: folder))
            }
        }

        func test_cards() throws {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            let words = FloorWords(people: FloorFixture.people, you: FloorFixture.you)
            let tiles = FloorFixture.answer(25).tiles
            for isDark in [false, true] {
                let look = FloorLook(isDark ? .observatory : .studio).ground
                let cards = VStack(spacing: 26) {
                    FloorCard(said: words.puzzle(tiles[7]!), isDark: isDark)
                    FloorCard(said: words.puzzle(tiles[8]!, isUp: true), isDark: isDark, button: Copy.crews.page.openPuzzle)
                    FloorCard(said: words.closed(tiles[5]!), isDark: isDark)
                    FloorCard(said: FloorWords.table(25), room: FloorWords.longest(tiles), isDark: isDark)
                    FloorCard(said: FloorWords.night(8, of: 25, newest: tiles[8]), room: FloorWords.longest(tiles), isDark: isDark)
                    FloorCard(said: words.animal(tiles[4]!)!, isDark: isDark)
                    FloorCard(said: FloorSaid(Copy.crews.laid.soundOn), isDark: isDark)
                }
                .padding(30).frame(width: 440)
                .background(Color(red: Double(look.x) * (isDark ? 0.4 : 1), green: Double(look.y) * (isDark ? 0.4 : 1), blue: Double(look.z) * (isDark ? 0.45 : 1)))
                let renderer = ImageRenderer(content: cards)
                renderer.scale = 2
                try write(renderer.cgImage, "cards-\(isDark ? "night" : "day")", URL(fileURLWithPath: folder))
            }
        }

        /// The table turned by a finger, let go, and home again, one picture every twelfth of a second or so, and
        /// where the table was in each frame between them.
        func test_turning() async throws {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            let to = URL(fileURLWithPath: folder)
            for (count, isDark) in [(3, false), (25, true)] {
                let (renderer, made) = try await ready(Still(name: "", count: count, isDark: isDark))
                var world = made
                world.raiseTable(true)
                for _ in 0..<240 { world.step(1 / 120) }
                let (middle, radius) = world.tableSeen
                let reach: Float = radius * 0.8
                func finger(_ angle: Float) -> SIMD2<Float> { middle + SIMD2<Float>(cos(angle), sin(angle)) * reach }
                var (angle, table) = (Float.pi / 2, "frame  middle x  middle y  radius  finger  table  puzzles\n")
                world.takeTable(at: finger(angle))
                let whole: Float = Float(count) / 12 * 2 * Float.pi
                let far: Int = Int(min(whole, 3.6) / 1.6 * 120)
                var shot = 0
                for frame in 0..<far + 300 {
                    if frame < far {
                        angle -= 1.6 / 120
                        world.turnTable(to: finger(angle))
                    } else if frame == far {
                        world.letGoTable(at: finger(angle), speed: .zero)
                    }
                    world.step(1 / 120)
                    let seen = world.tableSeen
                    let numbers: [Float] = [seen.at.x, seen.at.y, seen.radius, angle - Float.pi / 2, world.turning.turn]
                    let row = numbers.map { String(format: "%8.3f", $0) }
                    table += String(format: "%5d ", frame) + row.joined(separator: " ") + "  \(world.shown)\n"
                    guard frame % ((far + 300) / 14) == 0 else { continue }
                    let image = await FloorGlimpse.image(of: world, by: renderer, scale: 2)
                    try write(image, String(format: "turning-%d-%02d", count, shot), to)
                    shot += 1
                }
                try table.write(to: to.appendingPathComponent("turning-\(count).txt"), atomically: true, encoding: .utf8)
            }
            for isDark in [false, true] {
                let light = isDark ? "night" : "day"
                // The bell, pressed.
                var (renderer, world) = try await ready(Still(name: "", count: 3, isDark: isDark))
                for shot in 0..<4 {
                    if shot == 1 { world.pressBell(true) }
                    if shot == 2 {
                        world.pressBell(false)
                        world.setSound(true)
                    }
                    for _ in 0..<(shot == 3 ? 90 : 9) { world.step(1 / 120) }
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), "bell-\(light)-\(shot)", to)
                }
                // The rim's hint.
                (renderer, world) = try await ready(Still(name: "", count: 10, isDark: isDark))
                world.arrive(hints: true)
                while world.turning.turn == 0 { world.step(1 / 120) }
                for shot in 0..<9 {
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), "hint-\(light)-\(shot)", to)
                    for _ in 0..<9 { world.step(1 / 120) }
                }
                // Taken up.
                (renderer, world) = try await ready(Still(name: "", count: 10, isDark: isDark))
                world.takeUp(2)
                while world.held == nil { world.step(1 / 120) }
                for shot in 0..<14 {
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), String(format: "swing-\(light)-%02d", shot), to)
                    for _ in 0..<9 { world.step(1 / 120) }
                }
                // One that goes from under a chair, and comes back.
                (renderer, world) = try await ready(Still(name: "", count: 10, isDark: isDark, chairs: FloorChair.kept))
                world.raiseTable(true)
                for _ in 0..<240 { world.step(1 / 120) }
                world.turnBack(to: 0)
                for shot in 0..<12 {
                    for _ in 0..<13 { world.step(1 / 120) }
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), String(format: "going-\(light)-%02d", shot), to)
                }
            }
            // Less motion: they fade.
            var (renderer, world) = try await ready(Still(name: "", count: 10, isDark: false))
            world.isCalm = true
            world.turnBack(to: 7)
            while world.shown > 7 { world.step(1 / 120) }
            for shot in 0..<4 {
                try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), "fade-\(shot)", to)
                for _ in 0..<9 { world.step(1 / 120) }
            }
        }

        private func ready(_ still: Still) async throws -> (FloorRenderer, FloorWorld) {
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else {
                throw XCTSkip("no Metal device")
            }
            try await renderer.warm()
            let puzzles = FloorFixture.puzzles(still.count)
            let look = FloorLook(still.isDark ? .observatory : .studio)
            renderer.dress(look)
            renderer.lay(puzzles, chairs: still.chairs)
            let plan = FloorPlan(puzzles.map(\.stone))
            var world = FloorWorld(plan: plan, tones: puzzles.map { $0.tone(look.people) })
            world.frame = still.frame
            world.isDark = still.isDark
            world.stand(FloorLaid(puzzles.map(\.stone), puzzles).standing())
            for one in world.herd { renderer.add(one.kind, picture: try XCTUnwrap(FloorPicture.porcelain(one.kind))) }
            for _ in 0..<600 where world.step(1 / 120) {}
            return (renderer, world)
        }
        private func draw(_ still: Still, to folder: URL) async throws {
            let (renderer, made) = try await ready(still)
            var world = made
            still.pose(&world)
            if Self.all.contains(where: { $0.name == still.name }) { for _ in 0..<1200 where world.step(1 / 120) {} }
            let image = await FloorGlimpse.image(of: world, by: renderer, scale: 2)
            try write(image, still.name, folder)
        }
        private func write(_ image: CGImage?, _ name: String, _ folder: URL) throws {
            let file = folder.appendingPathComponent("\(name).png")
            let to = try XCTUnwrap(CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil))
            CGImageDestinationAddImage(to, try XCTUnwrap(image), nil)
            XCTAssertTrue(CGImageDestinationFinalize(to))
        }
    }
#endif
