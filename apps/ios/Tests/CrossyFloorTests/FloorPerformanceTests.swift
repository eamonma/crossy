import CrossyFloor
import XCTest
import simd

/// Every puzzle played, one after another in the order they were solved, and at the end one picture of them all.
final class FloorPerformanceTests: XCTestCase {
    func test_eachPlaysInItsTurn_andEndsWhole() {
        var playing = FloorPerformance(count: 80, isCalm: false)
        var (first, last) = (0, 0)
        var seconds: Float = 0
        var most: Float = 0
        while playing.step(1 / 60) {
            seconds += 1 / 60
            let (a, z) = (playing.slab(0), playing.slab(79))
            if a.along > 0.5, a.settled < 1 { first += 1 }
            if a.along == 1, z.along < 0.5 { last += 1 }
            most = max(most, playing.picture)
            for one in [a, z] {
                XCTAssertTrue((0...1).contains(one.along) && (0...1).contains(one.settled))
                XCTAssertGreaterThanOrEqual(one.up, 0)
            }
        }
        XCTAssertGreaterThan(first, 10)
        XCTAssertGreaterThan(last, 60, "the last one is still to come when the first is done")
        XCTAssertGreaterThan(most, 0.99)
        XCTAssertLessThan(seconds, 20)
        XCTAssertEqual(playing.begun, 80)
        let end = playing.slab(79)
        XCTAssertEqual(end.along, 1)
        XCTAssertEqual(end.settled, 1, accuracy: 0.01)
    }

    func test_fewPuzzlesMakeNoPicture() {
        // Fewer than sixty leave gaps the picture is lost in.
        for count in [6, 25, 59] {
            var playing = FloorPerformance(count: count, isCalm: false)
            while playing.step(1 / 60) { XCTAssertEqual(playing.picture, 0) }
        }
    }

    func test_stopped_everythingIsBackInAThirdOfASecond() {
        var playing = FloorPerformance(count: 80, isCalm: false)
        for _ in 0..<150 { _ = playing.step(1 / 60) }
        playing.stop()
        var frames = 0
        while playing.step(1 / 60) { frames += 1 }
        XCTAssertLessThan(frames, 20)
        for i in 0..<80 {
            XCTAssertEqual(playing.slab(i).along, 1, accuracy: 0.01)
            XCTAssertEqual(playing.slab(i).up, 0, accuracy: 0.01)
        }
    }

    func test_withLessMotion_nothingTurnsOrRises_andOnlyThePictureComesAndGoes() {
        var playing = FloorPerformance(count: 80, isCalm: true)
        var most: Float = 0
        while playing.step(1 / 60) {
            for i in [0, 40, 79] {
                XCTAssertEqual(playing.slab(i).turn, 0)
                XCTAssertEqual(playing.slab(i).up, 0)
                XCTAssertEqual(playing.slab(i).along, 1)
            }
            most = max(most, playing.picture)
        }
        XCTAssertGreaterThan(most, 0.99)
    }

    // MARK: On the floor

    func test_setBackOnTheTable_itAllPlays_andAnyTouchStopsIt() {
        var world = Floors.world()
        _ = world.runOut()
        world.send(to: 0)
        _ = world.runOut()
        XCTAssertNil(world.playing)
        world.sitDown()
        world.run(1.5)
        XCTAssertNotNil(world.playing)
        world.touch()
        world.run(0.5)
        XCTAssertNil(world.playing)
        XCTAssertTrue(world.runOut())
        world.sitDown()
        XCTAssertTrue(world.runOut(40), "it ends by itself, and then nothing is drawn")
        XCTAssertNil(world.playing)
    }

    /// Opening the floor is not setting the crystal down.
    func test_comingIn_nothingPlaysByItself() {
        var world = Floors.world()
        for _ in 0..<600 {
            world.step(1 / 120)
            XCTAssertNil(world.playing)
        }
    }
}
