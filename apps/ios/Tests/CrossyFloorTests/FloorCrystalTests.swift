import CrossyFloor
import XCTest
import simd

/// How the crystal moves: after the finger, on when it is let go, never off the floor, and down on the table.
final class FloorCrystalTests: XCTestCase {
    /// Presses the crystal and draws it to a point of the floor over so many seconds.
    private func drag(_ world: inout FloorWorld, to end: SIMD2<Float>, over seconds: Float) -> [FloorTold] {
        let from = world.crystal.at
        XCTAssertTrue(world.takesCrystal(at: world.onScreen(from)))
        world.press(at: from)
        var told: [FloorTold] = []
        let n = Int(seconds * 120)
        for i in 1...n {
            world.drag(to: from + (end - from) * Float(i) / Float(n))
            world.step(1 / 120)
            told += world.takeTold()
        }
        return told
    }

    func test_itStartsOnTheTable_andIsStillAndLit() {
        var world = Floors.world()
        XCTAssertTrue(world.crystal.isOnTable)
        XCTAssertTrue(world.runOut())
        XCTAssertGreaterThan(world.lamp, 0.9)
    }

    func test_aFloorOfAnySizeOpensWithAllOfItInView_andStaysWholeWhenTheScreenChanges() {
        let long = FloorPlan((0..<12).map { FloorStone(number: $0 + 1, x: -7, y: 12 + $0 * 16, cols: 15, rows: 15) })
        for plan in [Floors.few, long] {
            var world = FloorWorld(plan: plan, tones: [])
            world.frame = Floors.phone
            XCTAssertEqual(world.camera, FloorCamera.whole(plan.edges, in: Floors.phone))
            XCTAssertFalse(world.isNear)
            world.frame = FloorFrame(size: SIMD2(956, 440))
            XCTAssertEqual(world.camera, world.whole)
        }
    }

    func test_itComesAfterTheFinger_andGetsThere() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(1.3, 0), over: 0.15)
        XCTAssertLessThan(world.crystal.at.x, 1.25, "it is heavy, so it is behind")
        XCTAssertGreaterThan(world.crystal.at.x, 0.3)
        world.run(1)
        XCTAssertEqual(world.crystal.at.x, 1.3, accuracy: 0.01)
        XCTAssertFalse(world.crystal.isOnTable)
    }

    func test_heldStill_nothingMovesAndNothingIsDrawn() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(1.3, 0), over: 0.3)
        XCTAssertTrue(world.runOut(), "a finger that keeps still asks for no frame")
    }

    func test_thrown_itGoesOnSlowerAndSlower_andStopsSquareOnAPuzzle() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(0, 0.95), over: 0.5)
        world.letGo(speed: SIMD2(0, 420))
        let from = world.crystal.at.y
        world.run(0.2)
        XCTAssertGreaterThan(world.crystal.at.y, from + 0.1)
        XCTAssertTrue(world.runOut())
        let under = world.plan.slab(at: world.crystal.at)
        XCTAssertNotNil(under)
        XCTAssertLessThan(simd_distance(world.crystal.at, world.plan.slabs[under!].middle), 0.02)
    }

    func test_aThrowGoesAsFarInTheHandAtEveryCount() {
        // The same throw on a floor drawn half as large goes twice as many squares.
        func far(_ scale: Float) -> Float {
            var crystal = FloorCrystal()
            crystal.slide(speed: SIMD2(900, 0), scale: scale)
            var was: Float = 0
            for _ in 0..<900 {
                crystal.glide(1 / 120, scale: scale)
                was = crystal.at.x
            }
            return was * scale
        }
        XCTAssertEqual(far(120), far(60), accuracy: 1)
        XCTAssertGreaterThan(far(120), 200)
    }

    func test_theFloorsEdgeStopsIt_andIsFelt() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(1.3, 0), over: 0.4)
        world.letGo(speed: SIMD2(2600, 0))
        var most: Float = 0
        var hits: [Float] = []
        for _ in 0..<600 {
            world.step(1 / 120)
            most = max(most, world.crystal.at.x)
            for case .edge(let force) in world.takeTold() { hits.append(force) }
        }
        XCTAssertLessThanOrEqual(most, 26.5 / 15 + FloorPlan.margin + 1e-4)
        XCTAssertFalse(hits.isEmpty)
        XCTAssertGreaterThan(hits[0], 0.4)
    }

    func test_aFingerCannotDrawItOffTheFloor() {
        var world = Floors.world()
        _ = world.runOut()
        let told = drag(&world, to: SIMD2(9, 0), over: 0.6)
        world.run(1)
        XCTAssertLessThanOrEqual(world.crystal.at.x, 26.5 / 15 + FloorPlan.margin + 0.02)
        XCTAssertEqual(told.filter { if case .edge = $0 { true } else { false } }.count, 1, "met once, felt once")
    }

    func test_oneTickForEachStoneItComesOver_andNoneOnBareGround() {
        var world = Floors.world()
        _ = world.runOut()
        let first = drag(&world, to: SIMD2(0, 1.4), over: 0.6)
        XCTAssertEqual(first.filter { if case .joint = $0 { true } else { false } }.count, 1)
        world.run(1)
        world.letGo(speed: .zero)
        _ = world.runOut()
        let next = drag(&world, to: SIMD2(0, 2), over: 0.6)
        XCTAssertEqual(next.filter { if case .joint = $0 { true } else { false } }.count, 1)
    }

    func test_aSlabDipsOnTheSideTheCrystalComesFrom() {
        var world = Floors.world()
        _ = world.runOut()
        // Down from the table on to the stone toward the reader, by its far side.
        world.press(at: .zero)
        var lowest: Float = 0
        for i in 1...60 {
            world.drag(to: SIMD2(0, min(1, Float(i) / 36)))
            world.step(1 / 120)
            // Away from the reader is up in what is drawn.
            lowest = min(lowest, world.turn(of: 2).act(SIMD3(0, 0.5, 0)).z)
        }
        XCTAssertLessThan(lowest, -0.009)
    }

    func test_setDownOnTheTable_itKnocksOnce_andLightsTheWholeFloorUntilATouch() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(1.3, 0), over: 0.4)
        world.run(0.5)
        XCTAssertLessThan(world.reach, 0.05)
        _ = { world.letGo(speed: .zero) }()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(0.1, 0.1), over: 0.5)
        world.run(0.4)
        XCTAssertGreaterThan(world.crystal.high, world.table.top, "over the table it is held above that")
        world.letGo(speed: .zero)
        let told = world.run(3)
        XCTAssertEqual(told.filter { if case .table = $0 { true } else { false } }.count, 1)
        XCTAssertTrue(world.crystal.isOnTable)
        XCTAssertEqual(world.crystal.high, world.table.top, accuracy: 0.01)
        XCTAssertGreaterThan(world.reach, 0.95)
        XCTAssertTrue(world.runOut(), "a lit floor at rest draws nothing")
        world.touch()
        world.run(2)
        XCTAssertLessThan(world.reach, 0.05)
    }

    func test_touchedOnItsWayDown_itStillSitsDown() {
        var world = Floors.world()
        _ = world.runOut()
        world.send(to: 0)
        _ = world.runOut()
        world.sitDown()
        world.run(0.15)
        world.press(at: world.crystal.at)
        world.run(0.2)
        world.letGo(speed: .zero)
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.crystal.at, .zero)
        XCTAssertEqual(world.crystal.high, world.table.top, accuracy: 0.01)
    }

    /// With two hundred puzzles in view the table is smaller than the crystal, so it comes up to hold it.
    func test_theTableIsSeenRoundTheCrystalAtEveryScale() {
        for scale in [Float(20), 26, 40, 80, 160] {
            var world = Floors.world()
            world.camera = FloorCamera(at: .zero, scale: scale)
            _ = world.runOut()
            XCTAssertLessThan(world.crystalSize, world.table.radius * 0.66, "\(scale)")
            XCTAssertGreaterThan(world.crystalSize * scale, 24, "\(scale): large enough to take hold of")
        }
    }

    func test_aFastThrowOverTheTableTurnsBackFromIt() {
        var world = Floors.world()
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(-1.3, 0), over: 0.4)
        world.run(0.6)
        world.letGo(speed: SIMD2(1500, 0))
        let told = world.run(3)
        XCTAssertLessThan(world.crystal.at.x, 0)
        XCTAssertTrue(told.contains { if case .edge = $0 { true } else { false } })
    }

    func test_sentToAPuzzle_itGoesThereByItself() {
        var world = Floors.world()
        _ = world.runOut()
        world.send(to: 2)
        XCTAssertTrue(world.runOut())
        XCTAssertLessThan(simd_distance(world.crystal.at, world.plan.slabs[2].middle), 0.02)
    }

    func test_withLessMotion_aThrowDoesNotGlide_andNothingRocks() {
        var world = Floors.world()
        world.isCalm = true
        _ = world.runOut()
        _ = drag(&world, to: SIMD2(1.3, 0), over: 0.4)
        world.run(0.5)
        world.letGo(speed: SIMD2(-1500, 0))
        world.run(0.5)
        XCTAssertGreaterThan(world.crystal.at.x, 1)
        XCTAssertLessThan(world.rocking.map { max(abs($0.tilt.x), abs($0.tilt.y)) }.max()!, 0.02)
    }
}
