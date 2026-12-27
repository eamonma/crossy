import CrossyFloor
import XCTest
import simd

/// The animals: one gets up on a crystal that comes gently, the others are shoved aside.
final class FloorHerdTests: XCTestCase {
    private func world() -> FloorWorld {
        var world = Floors.world(animals: [.init(kind: "closer", slab: 0, spot: SIMD2(1.3, 0))])
        _ = world.runOut()
        return world
    }
    private func drag(_ world: inout FloorWorld, to end: SIMD2<Float>, over seconds: Float) -> [FloorTold] {
        let from = world.crystal.at
        world.press(at: from)
        var told: [FloorTold] = []
        for i in 1...Int(seconds * 120) {
            world.drag(to: from + (end - from) * Float(i) / (seconds * 120))
            world.step(1 / 120)
            told += world.takeTold()
        }
        return told
    }

    func test_comeUponGently_itGetsUp_andRides() {
        var world = world()
        let told = drag(&world, to: SIMD2(1.2, 0), over: 1.2)
        XCTAssertTrue(told.contains(.climbs))
        XCTAssertEqual(world.rider, 0)
        world.run(1)
        let foot = world.foot(of: 0)
        XCTAssertEqual(foot.x, world.crystal.at.x, accuracy: 0.02)
        XCTAssertGreaterThan(foot.z, world.crystalSize * 0.9)
    }

    func test_comeUponFast_itIsShovedOverTheGlaze_andStopsOnTheFloor() {
        var world = world()
        let told = drag(&world, to: SIMD2(1.2, 0), over: 0.1) + world.run(3)
        XCTAssertNil(world.rider, "one that was shoved does not get up on what shoved it")
        XCTAssertTrue(told.contains { if case .bump = $0 { true } else { false } })
        let at = world.herd[0].at
        XCTAssertLessThan(simd_distance(at, world.plan.nearest(to: at)), 1e-3)
        XCTAssertGreaterThan(simd_distance(at, world.crystal.at), 0.3)
    }

    func test_aHardThrowLeavesTheRiderBehind() {
        var world = world()
        _ = drag(&world, to: SIMD2(1.2, 0), over: 1.2)
        world.run(0.5)
        world.letGo(speed: SIMD2(-1400, 0))
        XCTAssertNil(world.rider)
    }

    func test_whenTheCrystalIsOnTheTable_itsRiderWalksHome() {
        var world = world()
        _ = drag(&world, to: SIMD2(1.2, 0), over: 1.2)
        world.run(0.5)
        _ = drag(&world, to: SIMD2(0.05, 0), over: 1)
        world.letGo(speed: .zero)
        world.run(6)
        XCTAssertNil(world.rider)
        XCTAssertLessThan(simd_distance(world.herd[0].at, SIMD2(1.3, 0)), 0.02)
        XCTAssertTrue(world.runOut())
    }

    func test_theyAreNeverTooSmallToMakeOut() {
        XCTAssertEqual(FloorWorld.width(scale: 26) * 26, 36, accuracy: 0.01)
        XCTAssertEqual(FloorWorld.width(scale: 200), 0.86, accuracy: 0.01)
    }
}
