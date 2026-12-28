#if canImport(Metal) && DEBUG
    import CrossyFloor
    import CrossyLongPlayer
    import CrossyProtocol
    import ImageIO
    import Metal
    import UniformTypeIdentifiers
    import XCTest
    import simd

    @testable import CrossyUI

    /// Pictures of the backs of puzzles to look at, drawn on the Mac: the hard ones, by day and by night. Only when
    /// asked, with the folder they go to: FLOOR_STILLS=<folder> swift test --filter FloorBackStills
    @MainActor
    final class FloorBackStills: XCTestCase {
        private static let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // Floor
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
            .deletingLastPathComponent()  // apps
            .deletingLastPathComponent()  // repo root

        private func folder() throws -> URL {
            guard let folder = ProcessInfo.processInfo.environment["FLOOR_STILLS"] else { throw XCTSkip("not asked for") }
            return URL(fileURLWithPath: folder)
        }
        private func renderer() async throws -> FloorRenderer {
            guard let device = MTLCreateSystemDefaultDevice(), !device.name.contains("Paravirtual"),
                let renderer = FloorRenderer(device: device)
            else { throw XCTSkip("no whole Metal device") }
            try await renderer.warm()
            await renderer.kit.finished()
            return renderer
        }

        // MARK: As the crystal is given them

        private struct Case: Decodable {
            struct Dark: Decodable { let dark: Bool }
            let given: BackFacts
            let dark: Bool
            private enum CodingKeys: String, CodingKey { case given }
            init(from decoder: any Decoder) throws {
                let o = try decoder.container(keyedBy: CodingKeys.self)
                given = try o.decode(BackFacts.self, forKey: .given)
                dark = try o.decode(Dark.self, forKey: .given).dark
            }
        }
        private struct Cases: Decodable { let baked: [Case] }

        /// The three cases of baked.json, level and tipped, beside the web's own pictures of them. The light is the same
        /// arithmetic on both, so they are the same picture but for what WebP loses.
        func test_theBacksAreTheWebsOwnPictures() async throws {
            let renderer = try await renderer()
            let asked = ProcessInfo.processInfo.environment["FLOOR_STILLS"].map { URL(fileURLWithPath: $0) }
            let state = try XCTUnwrap(renderer.kit.drawn["under"])
            let file = Self.root.appendingPathComponent("vectors/long-player/baked.json")
            let cases = try JSONDecoder().decode(Cases.self, from: Data(contentsOf: file)).baked
            for (one, name) in zip(cases, ["day", "mini-night", "other-day"]) {
                let plan = LongPlayer.plan(one.given, own: FloorBackFace.width)
                let baked = LongPlayer.bake(plan, dark: one.dark, faces: FloorBackFace.faces(plan))
                let key = FloorBackKey(gameId: name, isDark: one.dark, facts: one.given)
                renderer.backs.keep(key, try XCTUnwrap(FloorBack(baked, on: renderer.device)))
                for (pose, turn, tip) in [("level", Float(0), Float(0)), ("tipped", 0.35, -0.15)] {
                    let axes = FloorCamera.axes
                    let facing = simd_quatf(simd_float3x3(columns: (axes.right, axes.up, axes.near)))
                    let held = facing * simd_quatf(angle: .pi + turn, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: tip, axis: SIMD3(1, 0, 0))
                    let mine = try picture(of: key, held, one.dark, renderer, state)
                    let web = Self.root.appendingPathComponent("design/crews/long-player/\(name)-\(pose).webp")
                    let theirs = try bytes(of: web)
                    let far = apart(mine, theirs)
                    if let asked { try save(mine, "crystal-\(name)-\(pose)", asked) }
                    XCTAssertLessThan(far, 3.5, "\(name), \(pose): so many of 255 apart, on the whole")
                }
            }
        }
        /// What is drawn for the crystal, read back: red, green, blue and how much of it there is.
        private func picture(
            of key: FloorBackKey, _ turn: simd_quatf, _ isDark: Bool, _ renderer: FloorRenderer, _ state: MTLRenderPipelineState
        ) throws -> [UInt8] {
            let side = FloorBacks.side
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorKit.format, width: side, height: side, mipmapped: false)
            how.storageMode = .shared
            let to = try XCTUnwrap(renderer.device.makeTexture(descriptor: how))
            let work = try XCTUnwrap(renderer.device.makeCommandQueue()?.makeCommandBuffer())
            renderer.backs.draw(key, there: 1, half: SIMD2(1, 1), turn: turn, isDark: isDark, by: state, work)
            let pen = try XCTUnwrap(work.makeBlitCommandEncoder())
            pen.copy(
                from: try XCTUnwrap(renderer.backs.picture), sourceSlice: 0, sourceLevel: 0,
                sourceOrigin: MTLOrigin(), sourceSize: MTLSize(width: side, height: side, depth: 1), to: to,
                destinationSlice: 0, destinationLevel: 0, destinationOrigin: MTLOrigin())
            pen.endEncoding()
            work.commit()
            work.waitUntilCompleted()
            XCTAssertEqual(work.status, .completed)
            var bytes = [UInt8](repeating: 0, count: side * side * 4)
            to.getBytes(&bytes, bytesPerRow: side * 4, from: MTLRegionMake2D(0, 0, side, side), mipmapLevel: 0)
            for i in stride(from: 0, to: bytes.count, by: 4) { bytes.swapAt(i, i + 2) }
            return bytes
        }
        private func bytes(of file: URL) throws -> [UInt8] {
            let source = try XCTUnwrap(CGImageSourceCreateWithURL(file as CFURL, nil))
            let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
            let side = FloorBacks.side
            XCTAssertEqual([image.width, image.height], [side, side])
            var bytes = [UInt8](repeating: 0, count: side * side * 4)
            let g = CGContext(
                data: &bytes, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
            g?.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
            return bytes
        }
        /// How far apart two are where mine is whole, on the whole.
        private func apart(_ mine: [UInt8], _ theirs: [UInt8]) -> Double {
            var (sum, count) = (0, 0)
            for i in stride(from: 0, to: mine.count, by: 4) where mine[i + 3] == 255 {
                for c in 0..<3 { sum += abs(Int(mine[i + c]) - Int(theirs[i + c])) }
                count += 3
            }
            return Double(sum) / Double(max(1, count))
        }
        private func save(_ bytes: [UInt8], _ name: String, _ folder: URL) throws {
            let side = FloorBacks.side
            let data = try XCTUnwrap(CGDataProvider(data: Data(bytes) as CFData))
            let image = CGImage(
                width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                provider: data, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
            try write(image, name, folder)
        }

        // MARK: In the hand

        private struct Hard {
            let name: String
            let title: String?
            let rows: Int
            let cols: Int
            let people: Int
            let seconds: Double?
            var others = 0
            /// How many squares nobody is known to have placed.
            var unknown = 0
        }
        private static let hard = [
            Hard(name: "four", title: "Second Breakfast", rows: 15, cols: 15, people: 4, seconds: 2460),
            Hard(name: "one", title: "Quiet Carriage", rows: 15, cols: 15, people: 1, seconds: 3780),
            Hard(name: "nine", title: "A Short History of Nearly Every Sandwich", rows: 15, cols: 15, people: 9, seconds: 8040),
            Hard(name: "mini", title: "Espresso", rows: 5, cols: 5, people: 2, seconds: 130),
            Hard(name: "sunday", title: "Off the Rails", rows: 21, cols: 21, people: 6, seconds: 6720),
            Hard(name: "untitled", title: nil, rows: 16, cols: 15, people: 3, seconds: nil),
            Hard(name: "other", title: "Left Luggage", rows: 15, cols: 15, people: 3, seconds: 3060, others: 1),
            Hard(name: "unknown", title: "Half Past", rows: 15, cols: 15, people: 3, seconds: 1500, others: 3, unknown: 70),
            Hard(name: "nothing", title: "Before We Kept Count", rows: 15, cols: 15, people: 2, seconds: nil, unknown: 999),
            Hard(name: "twelve", title: "House Full", rows: 15, cols: 15, people: 12, seconds: 2220),
            Hard(name: "narrow", title: "Tall Story", rows: 21, cols: 13, people: 4, seconds: 5100),
        ]
        private static let names = [
            ("Mara Oyelaran", "Maximiliana Oyelaran-Whitlock"), ("Ivo", "the quick brown fox"),
            ("Sena Aydın", "Søren Kjærgaard-Østergård"), ("Tomas", "Sena Aydın"),
            ("June Park", "Bartholomew Featherstonehaugh"), ("Priya Raman", "Agnieszka Wiśniewska"), ("Theo", "Ivo"),
            ("Wren Castellanos", "さくら"), ("Lou", "Theodora Papadimitriou"), ("Dag Holm", "Konstantina Papadopoulou"),
            ("Bea", "Wolfgang Amadeus Hollenstein"), ("Noor", "June Park"),
        ]
        private static let slots = [2, 1, 0, 4, 8, 6, 3, 9, 10, 5, 7, 11]
        private static func crew(long: Bool) -> [CrewPerson] {
            zip(names, slots).enumerated().map { i, one in
                CrewPerson(
                    userId: "p\(i)", name: long ? one.0.1 : one.0.0, avatarUrl: nil, slot: one.1,
                    joinedAt: "2026-08-30T19:00:00.000Z", asked: false)
            }
        }
        private static func tile(_ hard: Hard, _ number: Int) -> CrewTile {
            var dice = FloorFixture.Dice(seed: UInt64(number) + 5)
            let all = hard.rows * hard.cols
            let isBlack = (0..<all).map { _ in dice.next() < 0.16 }
            let there = (0..<hard.people).map { "p\($0)" }
            let white = (0..<all).filter { !isBlack[$0] }
            let order = Array(white.prefix(max(0, white.count - hard.unknown)))
            var squares = [Int?](repeating: nil, count: all)
            var at = 0
            while at < order.count {
                // Everybody works at once, a few squares at a time.
                let who = Int(pow(dice.next(), 1.3) * Float(hard.people + hard.others))
                for _ in 0..<(1 + Int(-log(dice.next() + 0.01) * 3)) where at < order.count {
                    squares[order[at]] = who
                    at += 1
                }
            }
            let mask = (0..<hard.rows).map { y in String((0..<hard.cols).map { isBlack[y * hard.cols + $0] ? "#" : "." }) }
            let gone = (0..<hard.others).map { CrewTile.Painter(userId: nil, slot: $0 == 0 ? 7 : nil) }
            return CrewTile(
                number: number, stone: nil,
                face: CrewPuzzleFace(gameId: hard.name, title: hard.title, rows: hard.rows, cols: hard.cols, mask: mask),
                solve: CrewSolve(seconds: hard.seconds, by: there, others: hard.others),
                completedAt: String(format: "2026-%02d-%02dT19:00:00.000Z", 12 - number % 4, 10 + number), open: true,
                people: there.enumerated().map { .init(userId: $1, slot: slots[$0]) } + gone, squares: squares, order: order,
                lead: nil)
        }

        private static let phones: [(name: String, frame: FloorFrame)] = [
            ("small", FloorFrame(size: SIMD2(375, 667), top: 116, left: 12, bottom: 112, right: 12)),
            ("large", FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 146, right: 12)),
        ]

        func test_backs() async throws {
            let folder = try folder()
            let renderer = try await renderer()
            let only = ProcessInfo.processInfo.environment["FLOOR_ONLY"]
            let tiles = Self.hard.enumerated().map { Self.tile($1, $0 + 1) }
            for (phone, frame) in Self.phones {
                for isDark in [false, true] {
                    for (tile, isLong) in tiles.map({ ($0, false) }) + [(tiles[2], true), (tiles[9], true)] {
                        let long = isLong ? "-long" : ""
                        let name = "\(tile.face.gameId)\(long)-\(isDark ? "night" : "day")-\(phone)"
                        guard only.map(name.contains) ?? true else { continue }
                        var world = try hold(tile, Self.crew(long: isLong), frame, isDark, renderer)
                        for _ in 0..<360 { world.step(1 / 120) }
                        try write(await FloorGlimpse.image(of: world, by: renderer, scale: phone == "small" ? 2 : 3), name, folder)
                    }
                }
            }
        }
        /// Each held at rest with its front to the reader, and then its back, which is as large.
        func test_sizes() async throws {
            let folder = try folder()
            let renderer = try await renderer()
            for (phone, frame) in Self.phones {
                for isDark in [false, true] {
                    for (index, hard) in Self.hard.enumerated() where ["four", "mini", "sunday", "untitled", "narrow"].contains(hard.name) {
                        var world = try hold(Self.tile(hard, index + 1), Self.crew(long: false), frame, isDark, renderer)
                        for side in ["back", "front"] {
                            for _ in 0..<600 { world.step(1 / 120) }
                            let name = "\(hard.name)-\(phone)-\(isDark ? "night" : "day")-\(side)"
                            try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), name, folder)
                            world.turnOver()
                        }
                    }
                }
            }
        }
        /// All the way over under a finger, for the back to be seen to come to its size.
        func test_goingOver() async throws {
            let folder = try folder()
            let renderer = try await renderer()
            for (index, isDark) in [(0, false), (10, true)] {
                let hard = Self.hard[index]
                var world = try hold(Self.tile(hard, index + 1), Self.crew(long: false), Self.phones[1].frame, isDark, renderer)
                world.turnOver()
                for _ in 0..<600 { world.step(1 / 120) }
                _ = world.pressHand(at: world.hand.middle)
                for shot in 0..<12 {
                    world.turnHand(by: SIMD2(Float(shot) / 11 * .pi * 0.92 * world.hand.radius, 0))
                    world.step(1 / 120)
                    let name = "over-\(hard.name)-" + String(format: "%02d", shot)
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), name, folder)
                }
            }
        }
        /// Turned under a finger, past its back and tipped, for the light on it to be seen to go round.
        func test_turning() async throws {
            let folder = try folder()
            let renderer = try await renderer()
            for isDark in [false, true] {
                var world = try hold(Self.tile(Self.hard[0], 1), Self.crew(long: false), Self.phones[1].frame, isDark, renderer)
                for _ in 0..<360 { world.step(1 / 120) }
                _ = world.pressHand(at: world.hand.middle)
                for shot in 0..<8 {
                    let across = Float(shot) / 7 * 1.4 - 0.7
                    world.turnHand(by: SIMD2(across * world.hand.radius * 0.92, sin(across * 2) * 60))
                    world.step(1 / 120)
                    let name = "turning-\(isDark ? "night" : "day")-\(shot)"
                    try write(await FloorGlimpse.image(of: world, by: renderer, scale: 2), name, folder)
                }
            }
        }

        /// A floor of this puzzle alone, that in the hand with its back to the reader.
        private func hold(
            _ tile: CrewTile, _ people: [CrewPerson], _ frame: FloorFrame, _ isDark: Bool, _ renderer: FloorRenderer
        ) throws -> FloorWorld {
            let look = FloorLook(isDark ? .observatory : .studio)
            let stone = CrewStone(number: 1, x: -tile.face.cols / 2, y: 12, cols: tile.face.cols, rows: tile.face.rows)
            let laid = FloorLaid(stones: [stone], tiles: [1: tile])
            renderer.dress(look)
            renderer.lay(laid.puzzles, chairs: FloorFixture.chairs)
            var world = FloorWorld(plan: laid.plan, tones: laid.puzzles.map { $0?.tone(look.people) })
            (world.frame, world.isDark) = (frame, isDark)
            world.paint([true])
            let facts = FloorWords(people: people, you: "p0").back(of: tile)
            let key = FloorBackKey(gameId: tile.face.gameId, isDark: isDark, facts: facts)
            renderer.backs.keep(key, try XCTUnwrap(FloorBack(key.bake(), on: renderer.device)))
            (renderer.back, world.backReady) = (key, 0)
            world.takeUp(0)
            for _ in 0..<300 { world.step(1 / 120) }
            world.turnOver()
            return world
        }
        private func write(_ image: CGImage?, _ name: String, _ folder: URL) throws {
            let file = folder.appendingPathComponent("\(name).png")
            let to = try XCTUnwrap(CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil))
            CGImageDestinationAddImage(to, try XCTUnwrap(image), nil)
            XCTAssertTrue(CGImageDestinationFinalize(to))
        }
    }
#endif
