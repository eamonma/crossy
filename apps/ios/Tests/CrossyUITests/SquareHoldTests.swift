import CoreGraphics
import XCTest

@testable import CrossyUI

// Hold a square (design/solve/REBUS.md R2): a press held about 450 ms on a playable square opens
// an entry there. A finger that moves more than a few points first is a pan or a swipe, not a
// hold, and the lift after a hold does nothing more. The recognizer is a pure fold over the
// touch's samples, so the board's gestures keep their own work and the rule is pinned here.

final class SquareHoldTests: XCTestCase {
    private let start = CGPoint(x: 100, y: 100)

    func test_R2_aStillPressHeldAbout450msFiresOnce_atWhereItStarted() {
        var hold = SquareHold()
        hold.touch(at: start, time: 10)
        XCTAssertNil(hold.due(at: 10.3), "not yet")
        XCTAssertEqual(hold.due(at: 10 + SquareHold.duration), start)
        XCTAssertNil(hold.due(at: 11), "a hold fires once")
        XCTAssertEqual(SquareHold.duration, 0.45, accuracy: 0.001)
    }

    func test_R2_aSmallTremorIsStillAHold() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        hold.touch(at: CGPoint(x: 103, y: 102), time: 0.2)
        XCTAssertEqual(hold.due(at: 0.5), start)
    }

    func test_R2_aFingerThatMovesFirstIsAPanOrASwipe_neverAHold() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        hold.touch(at: CGPoint(x: 100 + SquareHold.slop + 1, y: 100), time: 0.1)
        XCTAssertNil(hold.due(at: 0.6))
        // Coming back does not rearm it: the touch is a drag now.
        hold.touch(at: start, time: 0.3)
        XCTAssertNil(hold.due(at: 0.9))
    }

    func test_R2_aSecondFingerIsAPinch_neverAHold() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        hold.cancel()
        XCTAssertNil(hold.due(at: 1))
    }

    func test_R2_theLiftAfterAHoldDoesNothingMore() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        _ = hold.due(at: 0.5)
        XCTAssertTrue(hold.lift(), "the lift that ends a hold is swallowed, never a tap")
        XCTAssertTrue(hold.takeTap(), "the tap that lift would make is the hold's")
        XCTAssertFalse(hold.takeTap(), "and only that one")
    }

    func test_R2_aQuickTapIsATap() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        XCTAssertNil(hold.due(at: 0.2))
        XCTAssertFalse(hold.lift())
        XCTAssertFalse(hold.takeTap())
        XCTAssertNil(hold.due(at: 0.6), "a lifted finger never fires later")
        // The next touch starts clean.
        hold.touch(at: start, time: 5)
        XCTAssertEqual(hold.due(at: 5.5), start)
    }

    func test_R2_theTapThatFollowsAHeldLiftIsSwallowed_inEitherOrder() {
        // SwiftUI may deliver the tap's end before or after the drag's end. Either way the
        // tap of a touch that held is not a tap.
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        _ = hold.due(at: 0.5)
        XCTAssertTrue(hold.swallowsTap, "a tap arriving before the lift is swallowed")
        XCTAssertTrue(hold.takeTap())
        XCTAssertFalse(hold.takeTap(), "only once")
    }

    func test_R2_aHeldTouchThatMadeNoTapNeverEatsTheNextTouchsTap() {
        var hold = SquareHold()
        hold.touch(at: start, time: 0)
        _ = hold.due(at: 0.5)
        _ = hold.lift()
        hold.touch(at: start, time: 3)
        _ = hold.lift()
        XCTAssertFalse(hold.takeTap())
    }
}
