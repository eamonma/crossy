import XCTest
import simd

@testable import CrossyFloor

/// The table turned back in time, twelve puzzles to a turn, and forward to today again by itself.
final class FloorTurningTests: XCTestCase {
    private func far(_ turning: inout FloorTurning, by radians: Float) {
        _ = turning.take(at: 0)
        for i in 1...20 { turning.drag(to: remainder(radians * Float(i) / 20, 2 * .pi)) }
    }

    func test_aWholeTurnToTheLeft_isTwelvePuzzlesBack() {
        var turning = FloorTurning(count: 30)
        far(&turning, by: -2 * .pi)
        XCTAssertEqual(turning.shown, 18, accuracy: 0.05)
    }

    func test_pastTodayAndBeforeTheFirst_itLeansAndGoesNoFurther() {
        var turning = FloorTurning(count: 5)
        far(&turning, by: 4)
        XCTAssertEqual(turning.shown, 5)
        XCTAssertLessThan(turning.turn, 0.6)
        turning.letGo(speed: 0)
        far(&turning, by: -9)
        XCTAssertEqual(turning.shown, 0)
    }

    func test_letGo_itWaitsAMoment_andWindsForwardToToday() {
        var turning = FloorTurning(count: 30)
        far(&turning, by: -3)
        turning.letGo(speed: 0)
        for _ in 0..<60 { _ = turning.step(1 / 120, isCalm: false) }
        XCTAssertEqual(turning.shown, 30 - 3 / (2 * .pi) * 12, accuracy: 0.1)
        for _ in 0..<1200 where turning.step(1 / 120, isCalm: false) {}
        XCTAssertEqual(turning.turn, 0)
        XCTAssertEqual(turning.shown, 30)
    }

    func test_heldByAnAdjustment_itStaysUntilItIsLetGo() {
        var turning = FloorTurning(count: 30)
        turning.hold(12)
        for _ in 0..<600 where turning.step(1 / 120, isCalm: false) {}
        XCTAssertEqual(turning.shown, 12, accuracy: 0.05)
        XCTAssertFalse(turning.step(1 / 120, isCalm: false))
    }

    // MARK: On the floor

    func test_theFloorIsAsItWasThen_andSaysEachPuzzleItGoesPast() {
        var world = Floors.world()
        _ = world.runOut()
        world.turnBack(to: 2)
        let told = world.run(3)
        XCTAssertEqual(world.shown, 2)
        XCTAssertEqual(world.here, [1, 1, 0, 0])
        XCTAssertEqual(told.filter { $0 == .night }.count, 2)
        world.turnForward()
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.here, [1, 1, 1, 1])
        XCTAssertEqual(world.shown, 4)
    }

    func test_aPuzzleThatIsNotThereYet_isNotUnderTheCrystalOrAFinger() {
        var world = Floors.world()
        _ = world.runOut()
        world.turnBack(to: 2)
        world.run(3)
        XCTAssertNil(world.slab(at: world.plan.slabs[3].middle))
        XCTAssertEqual(world.slab(at: world.plan.slabs[1].middle), 1)
    }

    /// Pressed in its place, the table comes up large enough to turn by its rim, the crystal still in its seat.
    func test_theTableComesUpToBeTurned_andGoesDownAgain() {
        for scale in [Float(26), 80, 150] {
            var world = Floors.world()
            world.camera = FloorCamera(at: .zero, scale: scale)
            _ = world.runOut()
            let was = world.table.radius * scale
            world.raiseTable(true)
            XCTAssertTrue(world.runOut())
            let now = world.table.radius * scale
            XCTAssertGreaterThan(now, was * 1.04)
            XCTAssertGreaterThan(now, 84)
            XCTAssertGreaterThan(now - world.crystalSize * scale, 30, "a rim to turn it by")
            world.raiseTable(false)
            _ = world.runOut()
            XCTAssertEqual(world.table.radius * scale, was, accuracy: 0.1)
        }
    }

    func test_comingIn_theTableIsUpForAMoment_andGoesDownByItself() {
        var world = Floors.world()
        world.arrive()
        world.run(1)
        XCTAssertTrue(world.isRaised)
        XCTAssertTrue(world.runOut())
        XCTAssertFalse(world.isRaised)
        world.isCalm = true
        world.arrive()
        XCTAssertFalse(world.isRaised)
    }

    func test_animalsStandWhereTheyStoodThen() {
        let spots = [SIMD2<Float>(1.3, 0), SIMD2(-1.3, 0)]
        var world = Floors.world(animals: [.init(kind: "closer", slab: 3, spot: spots[0])])
        _ = world.runOut()
        world.stand([.init(kind: "closer", slab: 1, spot: spots[1])])
        world.run(5)
        XCTAssertEqual(world.herd.count, 1)
        XCTAssertLessThan(simd_distance(world.herd[0].at, spots[1]), 0.02, "it walks there")
        world.stand([])
        world.run(2)
        XCTAssertEqual(world.herd.count, 0)
    }

    func test_theBell_standsWhileThereIsSound() {
        var world = Floors.world()
        _ = world.runOut()
        XCTAssertEqual(world.bell.stands, 0)
        world.setSound(true)
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.bell.stands, 1)
        world.setSound(false)
        XCTAssertTrue(world.runOut())
        XCTAssertEqual(world.bell.stands, 0)
    }
}
