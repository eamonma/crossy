import CoreGraphics
import XCTest

@testable import CrossyUI

// The camera sheet's zoom and tap to focus, as numbers (CodeZoom, CodeFocus): the code is on a TV
// across the room, small in the frame, so the window zooms by a pinch from 1x to the lesser of the
// camera's reach and 8x, a double-tap toggles 1x and 2x, a screen reader steps it, and a tap
// says where to focus and meter. The camera piece only carries these numbers to the lens.

final class CodeZoomTests: XCTestCase {
    private func zoom(reach: Double) -> CodeZoom {
        var zoom = CodeZoom()
        zoom.reached(reach)
        return zoom
    }

    // MARK: Reach

    func test_theZoomOpensAt1x_andGoesNowhereUntilTheCameraSaysHowFar() {
        var zoom = CodeZoom()
        XCTAssertEqual(zoom.factor, 1)
        XCTAssertEqual(zoom.reach, 1)
        zoom.pinchBegan()
        zoom.pinched(3)
        XCTAssertEqual(zoom.factor, 1, "no camera has said it zooms")
    }

    func test_theReachIsTheLesserOfTheCamerasAnd8x() {
        XCTAssertEqual(zoom(reach: 15).reach, 8, "a phone's 15x digital zoom is mush at 8x already")
        XCTAssertEqual(zoom(reach: 5).reach, 5)
        XCTAssertEqual(zoom(reach: 0.5).reach, 1, "never under the wide lens's own picture")
    }

    func test_aCameraThatReachesLessPullsTheFactorIn() {
        var zoom = zoom(reach: 8)
        zoom.pinchBegan()
        zoom.pinched(4)
        zoom.reached(3)
        XCTAssertEqual(zoom.factor, 3)
    }

    // MARK: Pinch

    func test_aPinchScalesTheFactorItStartedFrom_clampedTo1xAndTheReach() {
        var zoom = zoom(reach: 8)
        zoom.pinchBegan()
        zoom.pinched(2)
        XCTAssertEqual(zoom.factor, 2)
        zoom.pinched(20)
        XCTAssertEqual(zoom.factor, 8, "never past the reach")
        zoom.pinched(0.2)
        XCTAssertEqual(zoom.factor, 1, "never under 1x")
        zoom.pinched(2)
        zoom.pinchEnded()

        // The next pinch starts from where the last one left it.
        zoom.pinchBegan()
        zoom.pinched(1.3)
        XCTAssertEqual(zoom.factor, 2.6, accuracy: 1e-9)
        XCTAssertTrue(zoom.pinching)
        zoom.pinchEnded()
        XCTAssertFalse(zoom.pinching)
    }

    func test_aPinchIsFollowedAtOnce_aDoubleTapIsRampedTo() {
        var zoom = zoom(reach: 8)
        zoom.pinchBegan()
        zoom.pinched(1.5)
        XCTAssertFalse(zoom.ramps, "the lens follows the fingers, no ramp behind them")
        zoom.pinchEnded()
        zoom.doubleTapped()
        XCTAssertTrue(zoom.ramps)
        zoom.pinchBegan()
        XCTAssertFalse(zoom.ramps)
    }

    // MARK: Double-tap

    func test_aDoubleTapToggles1xAnd2x() {
        var zoom = zoom(reach: 8)
        zoom.doubleTapped()
        XCTAssertEqual(zoom.factor, 2)
        zoom.doubleTapped()
        XCTAssertEqual(zoom.factor, 1)

        // Anywhere past 1x goes back to 1x.
        zoom.pinchBegan()
        zoom.pinched(2.6)
        zoom.pinchEnded()
        zoom.doubleTapped()
        XCTAssertEqual(zoom.factor, 1)
    }

    func test_aDoubleTapGoesNoFurtherThanTheReach() {
        var short = zoom(reach: 1.5)
        short.doubleTapped()
        XCTAssertEqual(short.factor, 1.5)
        var none = zoom(reach: 1)
        none.doubleTapped()
        XCTAssertEqual(none.factor, 1)
    }

    // MARK: A screen reader's steps

    func test_aScreenReaderStepsThrough1x2x4x8x_withinTheReach() {
        var zoom = zoom(reach: 8)
        var seen: [Double] = []
        for _ in 0..<4 {
            zoom.stepIn()
            seen.append(zoom.factor)
        }
        XCTAssertEqual(seen, [2, 4, 8, 8])
        XCTAssertTrue(zoom.ramps)
        zoom.stepOut()
        XCTAssertEqual(zoom.factor, 4)

        var short = self.zoom(reach: 3)
        short.stepIn()
        short.stepIn()
        XCTAssertEqual(short.factor, 3, "the last step is the reach itself")
        short.stepIn()
        XCTAssertEqual(short.factor, 3)
    }

    func test_aStepFromBetweenStopsGoesToTheNextOne() {
        var zoom = zoom(reach: 8)
        zoom.pinchBegan()
        zoom.pinched(2.6)
        zoom.pinchEnded()
        var inward = zoom
        inward.stepIn()
        XCTAssertEqual(inward.factor, 4)
        zoom.stepOut()
        XCTAssertEqual(zoom.factor, 2)
        zoom.stepOut()
        zoom.stepOut()
        XCTAssertEqual(zoom.factor, 1)
    }

    // MARK: The readout

    func test_theReadoutIsTheFactorToATenth() {
        var zoom = zoom(reach: 8)
        XCTAssertEqual(zoom.readout, "1")
        zoom.pinchBegan()
        zoom.pinched(2)
        XCTAssertEqual(zoom.readout, "2", "a whole factor has no decimal")
        zoom.pinched(2.64)
        XCTAssertEqual(zoom.readout, "2.6")
        zoom.pinched(2.96)
        XCTAssertEqual(zoom.readout, "3")
        zoom.pinched(7.96)
        XCTAssertEqual(zoom.readout, "8")
        zoom.pinched(1.05)
        XCTAssertEqual(zoom.readout, "1.1")
    }

    // MARK: Tap to focus

    func test_aTapIsAPointOfThePictureFromItsTopLeft() throws {
        let point = try XCTUnwrap(
            CodeFocus.point(at: CGPoint(x: 30, y: 150), in: CGSize(width: 300, height: 200)))
        XCTAssertEqual(point.x, 0.1, accuracy: 1e-9)
        XCTAssertEqual(point.y, 0.75, accuracy: 1e-9)
    }

    func test_aTapOutsideThePictureIsHeldToItsEdge_andAnEmptyPictureTakesNone() throws {
        let point = try XCTUnwrap(
            CodeFocus.point(at: CGPoint(x: -10, y: 400), in: CGSize(width: 300, height: 200)))
        XCTAssertEqual(point.x, 0)
        XCTAssertEqual(point.y, 1)
        XCTAssertNil(CodeFocus.point(at: .zero, in: .zero))
    }

    func test_theFocusMarkGoesWithinASecond_andTheLensFreesItselfAfterAFewMore() {
        XCTAssertLessThanOrEqual(CodeFocus.markLinger, .seconds(1))
        XCTAssertGreaterThan(CodeFocus.hold, CodeFocus.markLinger)
        XCTAssertGreaterThanOrEqual(CodeFocus.hold, .seconds(3))
        XCTAssertLessThanOrEqual(CodeFocus.hold, .seconds(6))
        XCTAssertLessThanOrEqual(CodeZoom.readoutLinger, .seconds(1))
    }
}
