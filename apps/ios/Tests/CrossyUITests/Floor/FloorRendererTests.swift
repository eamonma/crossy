#if canImport(Metal)
    import CrossyFloor
    import Metal
    import XCTest
    import simd

    @testable import CrossyUI

    /// The floor drawn on the Mac, and points of it read back: that the shaders compile, and that each thing is
    /// where the pure floor says it is and lit as it says.
    @MainActor
    final class FloorRendererTests: XCTestCase {
        /// A picture as numbers, asked for by points of the screen.
        private struct Drawn {
            let bytes: [UInt8]
            let width: Int
            let scale: Float
            func at(_ p: SIMD2<Float>) -> SIMD3<Float> {
                let i = (Int(p.y * scale) * width + Int(p.x * scale)) * 4
                return SIMD3(Float(bytes[i + 2]), Float(bytes[i + 1]), Float(bytes[i])) / 255
            }
            func light(_ p: SIMD2<Float>) -> Float { simd_dot(at(p), SIMD3(0.3, 0.5, 0.2)) }
        }

        private let frame = FloorFrame(size: SIMD2(440, 956), top: 116, left: 12, bottom: 60, right: 12)

        private func floor(_ count: Int, isDark: Bool, animals: Bool = false) async throws -> (FloorRenderer, FloorWorld) {
            guard let device = MTLCreateSystemDefaultDevice(), let renderer = FloorRenderer(device: device) else {
                throw XCTSkip("no Metal device")
            }
            // A machine in a cloud has a stand-in for one, which draws only some of this.
            guard !device.name.contains("Paravirtual") else { throw XCTSkip("not a whole Metal device") }
            try await renderer.warm()
            // The light the crystal gathers comes after what a first frame needs.
            await renderer.kit.finished()
            let puzzles = FloorFixture.puzzles(count)
            let look = FloorLook(isDark ? .observatory : .studio)
            renderer.dress(look)
            renderer.lay(puzzles, chairs: FloorFixture.chairs)
            let plan = FloorPlan(puzzles.map(\.stone))
            var world = FloorWorld(plan: plan, tones: puzzles.map { $0.tone(look.people) })
            world.frame = frame
            world.isDark = isDark
            if animals {
                world.stand(FloorLaid(puzzles.map(\.stone), puzzles).standing())
                for one in world.herd {
                    let picture = try XCTUnwrap(FloorPicture.porcelain(one.kind))
                    renderer.add(one.kind, picture: picture)
                }
            }
            for _ in 0..<1200 where world.step(1 / 120) {}
            return (renderer, world)
        }

        private func draw(_ renderer: FloorRenderer, _ world: FloorWorld, scale: Float = 2) throws -> Drawn {
            let (w, h) = (Int(frame.size.x * scale), Int(frame.size.y * scale))
            let how = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: FloorRenderer.format, width: w, height: h, mipmapped: false)
            how.usage = [.renderTarget, .shaderRead]
            how.storageMode = .shared
            let target = try XCTUnwrap(renderer.device.makeTexture(descriptor: how))
            var work: MTLCommandBuffer?
            XCTAssertTrue(renderer.draw(world, to: target) { work = $0 })
            work?.waitUntilCompleted()
            XCTAssertEqual(work?.status, .completed, "\(String(describing: work?.error))")
            var bytes = [UInt8](repeating: 0, count: w * h * 4)
            target.getBytes(&bytes, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
            return Drawn(bytes: bytes, width: w, scale: scale)
        }

        /// Twelve chairs, every other one kept for somebody who has not come, over ground and over puzzles.
        private static let twelve = (0..<12).map {
            FloorChair(slot: $0, turn: .pi / 2 + Float($0) * .pi / 6, isAsked: $0 % 2 == 1)
        }
        /// The middle of each chair's seat on the screen, where the table does not hide it.
        private func seats(_ world: FloorWorld, _ chairs: [FloorChair]) -> [SIMD2<Float>] {
            FloorFurniture(radius: world.table.radius, turns: chairs.map(\.turn)).chairs.map {
                world.onScreen($0.at + simd_normalize($0.at) * $0.size * 0.12, high: $0.size * 0.26)
            }
        }

        /// Puzzles go, come, and turn over as they play, under the chairs and never up through them. An animal that
        /// stands behind one is behind it.
        func test_nothingOnTheFloorComesUpThroughAChair() async throws {
            for isDark in [false, true] {
                let (renderer, still) = try await floor(25, isDark: isDark, animals: true)
                renderer.lay(FloorFixture.puzzles(25), chairs: Self.twelve)
                func seen(_ world: FloorWorld) throws -> [SIMD3<Float>] {
                    let drawn = try draw(renderer, world)
                    return seats(world, Self.twelve).map(drawn.at)
                }
                func same(_ a: [SIMD3<Float>], _ b: [SIMD3<Float>], _ what: String) {
                    for (index, pair) in zip(a, b).enumerated() {
                        XCTAssertLessThan(simd_reduce_max(simd_abs(pair.0 - pair.1)), 0.03, "\(what): chair \(index)")
                    }
                }
                var world = still
                world.stand([])
                world.raiseTable(true)
                for _ in 0..<600 where world.step(1 / 120) {}
                let rest = try seen(world)
                world.turnBack(to: 0)
                for frame in 0..<300 {
                    world.step(1 / 120)
                    if frame % 12 == 0 { same(try seen(world), rest, "going, frame \(frame)") }
                }
                // Over the ground as over the puzzles.
                for _ in 0..<240 { world.step(1 / 120) }
                same(try seen(world), rest, "gone")
            }
        }
        func test_aPuzzleThatTurnsOverAsItPlays_isUnderTheChairs() async throws {
            let (renderer, still) = try await floor(200, isDark: false)
            renderer.lay(FloorFixture.puzzles(200), chairs: Self.twelve)
            var world = still
            world.send(to: 0)
            for _ in 0..<900 where world.step(1 / 120) {}
            world.sitDown()
            while world.playing == nil { world.step(1 / 120) }
            let look = FloorLook(.studio)
            for _ in 0..<12 {
                for _ in 0..<12 { world.step(1 / 120) }
                let at = seats(world, Self.twelve)
                let playing = try draw(renderer, world)
                for (index, p) in at.enumerated() where !Self.twelve[index].isAsked {
                    // Whatever the light, it is that person's colour, and no puzzle's paper or black.
                    let (own, got) = (look.people[index], playing.at(p))
                    XCTAssertGreaterThan(simd_dot(simd_normalize(own), simd_normalize(got)), 0.94, "chair \(index)")
                }
            }
        }
        /// A chair that is kept is seen to be a chair, in its own colour, and not somebody's.
        func test_aKeptChairIsWhole_andToldFromATakenOne_byDayAndByNight() async throws {
            for isDark in [false, true] {
                let (renderer, still) = try await floor(10, isDark: isDark)
                var world = still
                world.raiseTable(true)
                for _ in 0..<600 where world.step(1 / 120) {}
                func seats(_ asked: Bool) throws -> [SIMD3<Float>] {
                    let chairs = (0..<6).map { FloorChair(slot: $0, turn: .pi / 2 + Float($0) * .pi / 3, isAsked: asked) }
                    renderer.lay(FloorFixture.puzzles(10), chairs: chairs)
                    return try self.seats(world, chairs).map(draw(renderer, world).at)
                }
                let (kept, taken) = (try seats(true), try seats(false))
                let ground = try draw(renderer, world).at(SIMD2(430, 940))
                for (index, pair) in zip(kept, taken).enumerated() {
                    XCTAssertGreaterThan(simd_length(pair.0 - pair.1), 0.15, "chair \(index), dark: \(isDark)")
                    XCTAssertGreaterThan(simd_length(pair.0 - ground), 0.12, "chair \(index), dark: \(isDark)")
                }
            }
        }

        func test_everyCountIsDrawn_byDayAndByNight() async throws {
            for count in FloorFixture.counts {
                for isDark in [false, true] {
                    let (renderer, world) = try await floor(count, isDark: isDark, animals: true)
                    let drawn = try draw(renderer, world)
                    let ground = drawn.light(SIMD2(430, 940))
                    if isDark { XCTAssertLessThan(ground, 0.3) } else { XCTAssertGreaterThan(ground, 0.7) }
                }
            }
        }

        /// The puzzle's own colours, the right way up and the right way round.
        func test_aSquareIsInItsPersonsColour_andABlackOneIsDark_whereTheCameraSaysTheyAre() async throws {
            let (renderer, still) = try await floor(10, isDark: false)
            var world = still
            let puzzles = FloorFixture.puzzles(10)
            let look = FloorLook(.studio)
            world.look(scale: 300, holding: world.plan.slabs[0].middle, under: frame.size / 2)
            for _ in 0..<600 where world.step(1 / 120) {}
            let drawn = try draw(renderer, world)
            let (puzzle, slab) = (puzzles[0], world.plan.slabs[0])
            let (cols, rows) = (puzzle.stone.cols, puzzle.stone.rows)
            var (black, right, all) = (0, 0, 0)
            for cell in puzzle.squares.indices {
                let (c, r) = (cell % cols, cell / cols)
                guard c > 0, r > 0, c < cols - 1, r < rows - 1 else { continue }
                let corner: SIMD2<Float> = slab.middle - slab.size / 2
                let into = SIMD2<Float>(Float(c) + 0.5, Float(r) + 0.5) / Float(15)
                let on: SIMD2<Float> = corner + into
                let at = world.onScreen(on)
                guard at.x > 5, at.y > 5, at.x < 435, at.y < 950, simd_distance(on, world.crystal.at) > 0.6 else { continue }
                let got = drawn.at(at)
                if puzzle.squares[cell] == FloorPuzzle.black {
                    XCTAssertLessThan(simd_reduce_max(got), 0.5, "square \(cell) is black")
                    black += 1
                    continue
                }
                // Only one whose neighbours are the same person's, since the colours run together.
                let round = [-1, 1, -cols, cols].map { puzzle.squares[cell + $0] }
                guard round.allSatisfy({ $0 == puzzle.squares[cell] }) else { continue }
                func hue(_ c: SIMD3<Float>) -> SIMD3<Float> { simd_normalize(c - simd_reduce_min(c) + 0.001) }
                let near = (0..<12).filter { FloorFixture.slots.contains(UInt8($0)) }
                    .max { simd_dot(hue(look.people[$0]), hue(got)) < simd_dot(hue(look.people[$1]), hue(got)) }
                all += 1
                if near == Int(puzzle.squares[cell]) { right += 1 }
            }
            XCTAssertGreaterThan(black, 5)
            XCTAssertGreaterThan(all, 10)
            XCTAssertGreaterThan(Float(right) / Float(max(1, all)), 0.9)
        }

        func test_byNight_itIsBrightNearTheCrystalAndDarkFarFromIt() async throws {
            let (renderer, still) = try await floor(25, isDark: true)
            var world = still
            let far = world.plan.slabs.indices.max {
                simd_length(world.plan.slabs[$0].middle) < simd_length(world.plan.slabs[$1].middle)
            }!
            let spots = world.plan.slabs.indices.filter { $0 != far }.map { world.plan.slabs[$0].middle }
            world.send(to: far)
            for _ in 0..<1200 where world.step(1 / 120) {}
            let drawn = try draw(renderer, world)
            let by = spots.sorted { simd_distance($0, world.crystal.at) < simd_distance($1, world.crystal.at) }
            func bright(_ some: ArraySlice<SIMD2<Float>>) -> Float {
                some.map { spot in
                    var sum: Float = 0
                    for i in -3...3 { for j in -3...3 { sum += drawn.light(world.onScreen(spot + SIMD2(Float(i), Float(j)) * 0.07)) } }
                    return sum / 49
                }.reduce(0, +) / Float(some.count)
            }
            XCTAssertGreaterThan(bright(by.prefix(3)), bright(by.suffix(6)) * 1.35)
        }

        /// While one month has the light every puzzle keeps its own colours: only how much light it has is another.
        func test_aMonthIsLit_andNoHueIsChanged_byDayAndByNight() async throws {
            for isDark in [false, true] {
                let (renderer, still) = try await floor(200, isDark: isDark)
                var world = still
                world.setMonths((0..<200).map { $0 / 17 })
                let rest = try draw(renderer, world)
                XCTAssertEqual(try draw(renderer, still).bytes, rest.bytes, "at rest the floor is as it was")
                world.showMonth(6)
                for _ in 0..<240 { world.step(1 / 120) }
                let lit = try draw(renderer, world)
                /// The light that adds, and which colour that is of.
                func own(_ drawn: Drawn, _ index: Int) -> SIMD3<Float> {
                    var sum = SIMD3<Float>.zero
                    let slab = world.plan.slabs[index]
                    for i in -4...4 {
                        for j in -4...4 {
                            let c = drawn.at(world.onScreen(slab.middle + SIMD2(Float(i), Float(j)) * slab.size * 0.1))
                            sum += c * c / 81
                        }
                    }
                    return sum
                }
                var (month, others): ([Float], [Float]) = ([], [])
                for index in 40..<200 where world.plan.slabs[index].size.x >= 0.9 {
                    let (was, now) = (own(rest, index), own(lit, index))
                    let turned = simd_length(simd_normalize(was) - simd_normalize(now))
                    XCTAssertLessThan(turned, index / 17 == 6 ? 0.12 : 0.03, "\(index)")
                    let much = simd_dot(now, SIMD3(repeating: 1)) / simd_dot(was, SIMD3(repeating: 1))
                    if index / 17 == 6 { month.append(simd_dot(now, SIMD3(repeating: 1))) } else { others.append(much) }
                }
                XCTAssertLessThan(try XCTUnwrap(others.max()), 0.45, "each of the others is let down")
                let dark = (40..<200).filter { $0 / 17 != 6 && world.plan.slabs[$0].size.x >= 0.9 }.map {
                    simd_dot(own(lit, $0), SIMD3(repeating: 1))
                }
                XCTAssertGreaterThan(try XCTUnwrap(month.min()), try XCTUnwrap(dark.max()) * 1.5, "the least of the month over the most of the rest")
            }
        }

        /// The crystal bends what is really under it: where it stands the picture is not what it was, and what is
        /// seen in it changes with what is under it.
        func test_theCrystalShowsWhatIsUnderItBent() async throws {
            let (renderer, still) = try await floor(25, isDark: false)
            var (one, other) = (still, still)
            one.send(to: 3)
            other.send(to: 6)
            for _ in 0..<1200 where one.step(1 / 120) {}
            for _ in 0..<1200 where other.step(1 / 120) {}
            let (a, b) = (try draw(renderer, one), try draw(renderer, other))
            func inside(_ world: FloorWorld) -> [SIMD2<Float>] {
                let mid = one.camera.see(
                    SIMD3(world.crystal.at.x, -world.crystal.at.y, world.crystalSize), in: frame)
                return (-4...4).flatMap { i in (-4...4).map { j in mid.at + SIMD2(Float(i), Float(j)) * world.crystalSize * mid.scale * 0.13 } }
            }
            let (with, without) = (inside(one).map(a.at), inside(one).map(b.at))
            let changed = zip(with, without).filter { simd_distance($0, $1) > 0.08 }.count
            XCTAssertGreaterThan(changed, 30, "of 81 points in the glass")
            // It is glass, and neither black nor blown out.
            let mean = with.reduce(SIMD3<Float>(), +) / Float(with.count)
            XCTAssertGreaterThan(simd_reduce_min(mean), 0.12)
            XCTAssertLessThan(simd_reduce_max(mean), 0.97)
            let spread = with.map { simd_distance($0, mean) }.reduce(0, +) / Float(with.count)
            XCTAssertGreaterThan(spread, 0.05, "something is seen in it")
        }

        /// The sun through the glass: brighter somewhere beside it than the floor is, with its colours apart.
        func test_byDay_theSunIsGatheredBesideTheCrystal_withItsColours() async throws {
            let (renderer, still) = try await floor(1, isDark: false)
            var world = still
            world.press(at: .zero)
            world.drag(to: SIMD2(0, -0.9))
            for _ in 0..<600 where world.step(1 / 120) {}
            let drawn = try draw(renderer, world)
            let plain = drawn.at(world.onScreen(world.crystal.at + SIMD2(-2.2, -1.2)))
            var (brightest, apart): (Float, Float) = (0, 0)
            for i in -30...30 {
                for j in -30...30 {
                    let off = SIMD2(Float(i), Float(j)) * 0.07
                    let far = simd_length(off)
                    guard far > world.crystalSize * 1.5, far < world.crystalSize * 3.2 else { continue }
                    let p = world.onScreen(world.crystal.at + off)
                    guard p.x > 2, p.y > 2, p.x < 438, p.y < 954, world.plan.slab(at: world.crystal.at + off) == nil,
                        simd_length(world.crystal.at + off) > 1
                    else { continue }
                    let got = drawn.at(p)
                    brightest = max(brightest, simd_reduce_min(got))
                    apart = max(apart, abs((got.x - got.z) - (plain.x - plain.z)))
                }
            }
            XCTAssertGreaterThan(brightest, simd_reduce_min(plain) + 0.05)
            XCTAssertGreaterThan(apart, 0.06)
        }

        /// With two hundred in view the table's rim and chairs are still seen round the crystal.
        func test_atTwoHundred_theChairsAreSeenRoundTheCrystalOnTheTable() async throws {
            let (renderer, world) = try await floor(200, isDark: false)
            let drawn = try draw(renderer, world, scale: 3)
            let reach = world.table.radius * 1.12
            let look = FloorLook(.studio)
            for chair in FloorFixture.chairs {
                let at = SIMD2(cos(chair.turn), sin(chair.turn)) * reach * 1.16
                let got = drawn.at(world.onScreen(at, high: world.table.radius * 0.2))
                let want = look.people[chair.slot]
                func hue(_ c: SIMD3<Float>) -> SIMD3<Float> { simd_normalize(c - simd_reduce_min(c) + 0.001) }
                XCTAssertGreaterThan(simd_dot(hue(got), hue(want)), 0.85, "the chair of slot \(chair.slot): \(got)")
            }
        }

        func test_withLessMotion_theFloorFadesOutWhole_beforeTheRinkIsThere() async throws {
            for isDark in [false, true] {
                var (renderer, world) = try await floor(40, isDark: isDark)
                world.isCalm = true
                /// How unlike each other its places are.
                func spread() throws -> Float {
                    let drawn = try draw(renderer, world, scale: 1)
                    let all = stride(from: Float(20), to: 940, by: 23).flatMap { y in
                        stride(from: Float(20), to: 430, by: 23).map { drawn.light(SIMD2($0, y)) }
                    }
                    return all.max()! - all.min()!
                }
                XCTAssertGreaterThan(try spread(), 0.3)
                world.playHockey()
                for _ in 0..<30 { world.step(1 / 120) }
                XCTAssertGreaterThan(try XCTUnwrap(world.hockey?.veil), 0.98)
                XCTAssertLessThan(try spread(), 0.03, "nothing is seen of what changes")
                for _ in 0..<60 { world.step(1 / 120) }
                XCTAssertGreaterThan(try spread(), 0.3)
            }
        }

        func test_anAnimalIsWhitePorcelainWhereItStands() async throws {
            let (renderer, world) = try await floor(25, isDark: false, animals: true)
            let (with, without) = (try draw(renderer, world), try draw(renderer, { var w = world; w.stand([]); for _ in 0..<240 { w.step(1 / 120) }; return w }()))
            XCTAssertGreaterThan(world.herd.count, 5)
            var seen = 0
            for index in world.herd.indices {
                let foot = world.foot(of: index)
                let at = world.onScreen(SIMD2(foot.x, foot.y)) - SIMD2(0, FloorWorld.width(scale: world.camera.scale) * world.camera.scale * 0.14)
                if with.light(at) > 0.7, simd_distance(with.at(at), without.at(at)) > 0.05 { seen += 1 }
            }
            XCTAssertGreaterThan(seen, world.herd.count / 2)
        }
    }
#endif
