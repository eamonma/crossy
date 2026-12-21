// The duck (design/solve/FLARE.md F9): a state of the board, not a flare's private effect. A
// request names the squares that stay forward and how long the board steps back; one duck
// runs at a time, and a newer request replaces the one running. The flare is its first
// caller, so these tests speak only the duck's own interface. Time arrives as data.

import XCTest

@testable import CrossyUI

final class BoardDuckTests: XCTestCase {
    private let forward: Set<Int> = [3, 4, 5]

    func test_atRestNothingIsDucked_F9() {
        let duck = BoardDuck()
        XCTAssertNil(duck.current)
        XCTAssertEqual(duck.level(at: 100), 0)
        XCTAssertFalse(duck.isRunning(at: 100))
    }

    func test_theDefaultShapeIsDownHoldBack_150_600_250_F9() {
        let shape = BoardDuck.Shape.standard
        XCTAssertEqual(shape.down, 0.15, accuracy: 1e-9)
        XCTAssertEqual(shape.hold, 0.6, accuracy: 1e-9)
        XCTAssertEqual(shape.back, 0.25, accuracy: 1e-9)
        XCTAssertEqual(shape.total, 1.0, accuracy: 1e-9)
    }

    func test_theLevelStepsDownHoldsThenRecovers_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 10)

        XCTAssertEqual(duck.level(at: 10), 0, accuracy: 1e-9, "starts from rest")
        let halfway = duck.level(at: 10.075)
        XCTAssertGreaterThan(halfway, 0)
        XCTAssertLessThan(halfway, 1)
        XCTAssertEqual(duck.level(at: 10.15), 1, accuracy: 1e-9, "down after 150 ms")
        XCTAssertEqual(duck.level(at: 10.5), 1, accuracy: 1e-9, "held")
        XCTAssertEqual(duck.level(at: 10.75), 1, accuracy: 1e-9, "held for 600 ms")
        let recovering = duck.level(at: 10.875)
        XCTAssertGreaterThan(recovering, 0)
        XCTAssertLessThan(recovering, 1)
        XCTAssertEqual(duck.level(at: 11.0), 0, accuracy: 1e-9, "back after 250 ms more")
        XCTAssertEqual(duck.level(at: 30), 0)
        XCTAssertTrue(duck.isRunning(at: 10.9))
        XCTAssertFalse(duck.isRunning(at: 11.01))
    }

    func test_theLevelNeverRunsBackwardsOnTheWayDown_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0)
        var last = -1.0
        for step in 0...15 {
            let level = duck.level(at: Double(step) / 100)
            XCTAssertGreaterThanOrEqual(level, last)
            last = level
        }
    }

    func test_onlyTheRequestedSquaresAndTheViewersOwnStayForward_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0)
        XCTAssertTrue(duck.isForward(4, alsoForward: []))
        XCTAssertFalse(duck.isForward(9, alsoForward: []))
        XCTAssertTrue(duck.isForward(9, alsoForward: [9, 10]), "the viewer's own word and square")
        XCTAssertEqual(
            duck.dimming(cell: 9, alsoForward: [], at: 0.5), BoardDuck.depth, accuracy: 1e-9)
        XCTAssertEqual(duck.dimming(cell: 4, alsoForward: [], at: 0.5), 0)
    }

    func test_aNewerRequestReplacesTheOneRunning_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0)
        duck.request(forward: [20], at: 0.5)
        XCTAssertEqual(duck.current?.forward, [20])
        XCTAssertFalse(duck.isForward(4, alsoForward: []), "the older forward set is gone")
        XCTAssertEqual(duck.level(at: 0.5), 0, accuracy: 1e-9, "the new duck starts its own shape")
        XCTAssertEqual(duck.level(at: 0.8), 1, accuracy: 1e-9)
    }

    func test_aRequestCanNameItsOwnLength_F9() {
        var duck = BoardDuck()
        duck.request(
            forward: forward, at: 0, shape: BoardDuck.Shape(down: 0.1, hold: 2, back: 0.1))
        XCTAssertEqual(duck.level(at: 1.5), 1, accuracy: 1e-9)
        XCTAssertEqual(duck.level(at: 2.2), 0, accuracy: 1e-9)
    }

    func test_expireDropsAFinishedDuckAndKeepsARunningOne_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0)
        duck.expire(at: 0.5)
        XCTAssertNotNil(duck.current)
        duck.expire(at: 1.0)
        XCTAssertNil(duck.current)
    }

    func test_reducedMotionNeverDucks_F17() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0, reduceMotion: true)
        XCTAssertNil(duck.current, "no duck animation and no dip")
        XCTAssertEqual(duck.level(at: 0.5), 0)
    }

    func test_clearStopsTheDuckAtOnce_F9() {
        var duck = BoardDuck()
        duck.request(forward: forward, at: 0)
        duck.clear()
        XCTAssertEqual(duck.level(at: 0.5), 0)
    }

    func test_theDepthStepsBackWithoutDisappearing_F9() {
        XCTAssertGreaterThan(BoardDuck.depth, 0.3)
        XCTAssertLessThan(BoardDuck.depth, 0.8)
    }
}
