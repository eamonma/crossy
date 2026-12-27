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

    /// Pictures of the floor to look at, drawn on the Mac. Only when asked, with the folder they go to:
    /// FLOOR_STILLS=<folder> swift test --filter FloorStills
    @MainActor
    final class FloorStills: XCTestCase {
        static let frame = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12)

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
        static let small: [Still] = [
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
            for still in Self.all + Self.counts + Self.small + Self.held + Self.table + Self.playing where only.map({ still.name.contains($0) }) ?? true {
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
                    FloorCard(said: FloorWords.table(25), isDark: isDark)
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
            world.stand(FloorLaid(puzzles.map(\.stone), puzzles).standing())
            for one in world.herd { renderer.add(one.kind, picture: try XCTUnwrap(FloorPicture.porcelain(one.kind))) }
            for _ in 0..<600 where world.step(1 / 120) {}
            still.pose(&world)
            if Self.all.contains(where: { $0.name == still.name }) { for _ in 0..<1200 where world.step(1 / 120) {} }
            renderer.press(
                FloorPicture.words(
                    FloorPressed(date: "November 30, 2026", names: ["You", "Ivo", "Sena Aydın", "Tomas"], foot: "189 squares"),
                    look: look))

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
