// What holds the board's camera (CameraGrip): a pan or a pinch that is taken away, by the system as a palm's is or by the
// Pencil coming down, leaves the camera where it began, and the next one starts from there.

import CoreGraphics
import XCTest

@testable import CrossyUI

final class CameraGripTests: XCTestCase {
    private let home = GridCamera(scale: 1, offset: CGPoint(x: 10, y: 20))
    private let zoomed = GridCamera(scale: 2, offset: CGPoint(x: -60, y: -40))

    func test_aCancelledPinchPutsTheCameraBack_andTheNextPanStartsThere() {
        var (grip, camera) = (CameraGrip(), home)
        XCTAssertEqual(grip.holds(camera), home)
        grip.centroid = CGPoint(x: 5, y: 5)
        grip.owner = .camera
        camera = zoomed
        XCTAssertEqual(grip.holds(camera), home, "one base for the whole of it")
        if let back = grip.isTakenAway() { camera = back }
        XCTAssertEqual(camera, home)
        XCTAssertEqual(grip, CameraGrip(), "nothing of it is left")
        XCTAssertEqual(grip.holds(camera), home)
    }

    func test_onesOwnEndKeepsTheCamera() {
        var grip = CameraGrip()
        _ = grip.holds(home)
        XCTAssertEqual(grip.lifts(), home)
        XCTAssertNil(grip.isTakenAway(), "what has ended cannot be taken back")
    }

    /// The fingers may still be down, and move on: nothing of theirs counts until they have lifted.
    func test_thePencilComingDownPutsTheCameraBack_andTheSameTouchMovesNothingMore() {
        var grip = CameraGrip()
        _ = grip.holds(home)
        XCTAssertEqual(grip.penComesDown(), home)
        XCTAssertNil(grip.holds(zoomed))
        _ = grip.lifts()
        XCTAssertEqual(grip.holds(zoomed), zoomed, "the next touch is an ordinary one")
    }

    func test_thePencilComingDownAloneStopsNothingLater() {
        var grip = CameraGrip()
        XCTAssertNil(grip.penComesDown())
        XCTAssertEqual(grip.holds(home), home)
    }

    func test_aFingerThatBeganUnderThePencilMovesNothing_evenOnceItIsUp() {
        var grip = CameraGrip()
        grip.isRefused()
        XCTAssertNil(grip.holds(home))
        _ = grip.isTakenAway()
        XCTAssertEqual(grip.holds(home), home)
    }

    func test_aPinchWaitsForARealChange_andThenDoesNotJump() {
        var grip = CameraGrip()
        XCTAssertNil(grip.pinches(1.05, waits: 0.12))
        XCTAssertNil(grip.pinches(0.93, waits: 0.12))
        XCTAssertEqual(grip.pinches(1.2, waits: 0.12), 1)
        XCTAssertEqual(grip.pinches(1.8, waits: 0.12)!, 1.5, accuracy: 0.0001)
        XCTAssertEqual(grip.pinches(1.2, waits: 0.12), 1, "and it has begun for good")
        var plain = CameraGrip()
        XCTAssertEqual(plain.pinches(1.01, waits: 0), 1.01)
    }
}
