import XCTest
import simd

@testable import CrossyFloor

/// Up to be turned, the table and its chairs stand over the puzzles round them, and nothing goes through them.
final class FloorFurnitureTests: XCTestCase {
    private static func turns(_ count: Int) -> [Float] {
        (0..<count).map { .pi / 2 + Float($0) / Float(count) * 2 * .pi }
    }
    private static let counts = [1, 2, 3, 5, 8, 12, 13, 25, 60, 200]

    /// All the way round and home again, and home with the table on its way down.
    func test_aPuzzleThatGoesOrComes_neverMeetsAChairOrTheTable() {
        for count in Self.counts {
            var world = Floors.world(Floors.crew(count))
            _ = world.runOut()
            world.raiseTable(true)
            _ = world.runOut()
            world.turnBack(to: max(0, count - 12))
            var (moving, worst): (Int, Float) = (0, -.infinity)
            var isHome = false
            for _ in 0..<2400 {
                if !world.step(1 / 120) {
                    if isHome { break }
                    isHome = true
                    world.raiseTable(false)
                    world.turnForward()
                }
                let going = world.here.indices.filter { world.here[$0] > 0 && world.here[$0] < 1 }
                moving += going.count
                guard !going.isEmpty else { continue }
                let rooms = (1...12).map { FloorFurniture(radius: world.table.radius, turns: Self.turns($0)) }
                for index in going {
                    let (slab, now) = (world.plan.slabs[index], world.lies(index))
                    for across in stride(from: Float(-0.5), through: 0.5, by: 0.5) {
                        for up in stride(from: Float(-0.5), through: 0.5, by: 0.5) {
                            let on = world.turn(of: index).act(SIMD3(across * slab.size.x, up * slab.size.y, 0)) * now.size
                            let (p, high) = (slab.middle + SIMD2(on.x, -on.y), now.high + on.z)
                            for room in rooms { if let cover = room.cover(at: p) { worst = max(worst, high - cover) } }
                        }
                    }
                }
            }
            XCTAssertTrue(isHome)
            XCTAssertGreaterThan(moving, 0, "\(count): some went, and came")
            XCTAssertLessThan(worst, 0, "\(count): a puzzle was so far up through what stands over it")
        }
    }

    /// It is seen to go: smaller, further off and fainter, and each of those one way all along.
    func test_aPuzzleIsSeenToGo_andToCome() {
        for isCalm in [false, true] {
            var world = Floors.world(Floors.crew(3))
            world.isCalm = isCalm
            _ = world.runOut()
            world.turnBack(to: 2)
            var last = world.lies(2)
            var frames = 0
            while world.here[2] > 0 {
                world.step(1 / 120)
                let now = world.lies(2)
                XCTAssertLessThanOrEqual(now.high, last.high)
                XCTAssertLessThanOrEqual(now.size, last.size)
                XCTAssertGreaterThanOrEqual(now.faded, last.faded)
                if now.faded > 0.1, now.faded < 0.9 { frames += 1 }
                if isCalm { XCTAssertEqual([now.high, now.size], [0, 1], "it only fades") }
                last = now
            }
            XCTAssertEqual(last.faded, 1)
            XCTAssertGreaterThan(frames, 12)
        }
    }

    /// Set down from a table that is up, the crystal has the floor play once that is down. Whoever presses the table
    /// again has every puzzle flat before it is over them.
    func test_theFloorPlaysOnlyWithTheTableDown_andLiesFlatWhenItComesUp() {
        var world = Floors.world(Floors.crew(25))
        _ = world.runOut()
        world.raiseTable(true)
        _ = world.runOut()
        let up = world.table.radius
        world.send(to: 3)
        world.raiseTable(true)
        world.run(2)
        world.sitDown()
        while world.playing == nil { world.step(1 / 120) }
        for _ in 0..<120 {
            world.step(1 / 120)
            let isFlat = world.plan.slabs.indices.allSatisfy { world.plays($0).map { $0.up == 0 && $0.turn == 0 } ?? true }
            if world.raised > 0.2 { XCTAssertTrue(isFlat) }
        }
        XCTAssertGreaterThan(world.plan.slabs.indices.map { world.plays($0)?.up ?? 0 }.max()!, 0.2, "they turn over")
        world.touch()
        world.raiseTable(true)
        for _ in 0..<60 {
            world.step(1 / 120)
            guard world.raised > 0.2 else { continue }
            XCTAssertTrue(world.plan.slabs.indices.allSatisfy { world.plays($0).map { $0.up == 0 && $0.turn == 0 } ?? true })
        }
        XCTAssertGreaterThan(world.table.radius, up * 0.9)
    }
}
