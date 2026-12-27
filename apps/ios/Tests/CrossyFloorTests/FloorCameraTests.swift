import CrossyFloor
import XCTest
import simd

/// The one view over the floor, for fingers and for drawing.
final class FloorCameraTests: XCTestCase {
    private let frame = Floors.phone

    func test_aPointOfTheFloorIsWhereAFingerFindsIt() {
        let camera = FloorCamera(at: SIMD2(0.4, -0.7), scale: 82)
        for point in [SIMD2<Float>(0, 0), SIMD2(1.5, -2), SIMD2(-0.3, 3)] {
            let seen = camera.see(SIMD3(point.x, -point.y, 0), in: frame)
            let back = camera.floor(at: seen.at, in: frame)
            XCTAssertEqual(back.x, point.x, accuracy: 1e-3)
            XCTAssertEqual(back.y, point.y, accuracy: 1e-3)
        }
    }

    /// What the shaders multiply by puts a thing where `see` says it is.
    func test_theMatrixAndTheFingerAgree() {
        let camera = FloorCamera(at: SIMD2(0.4, -0.7), scale: 82)
        for point in [SIMD3<Float>(0, 0, 0), SIMD3(1.5, 2, 0.6), SIMD3(-1, -3, -0.07)] {
            let clip = camera.matrix(in: frame) * SIMD4(point, 1)
            let seen = camera.see(point, in: frame).at
            XCTAssertEqual((clip.x / clip.w * 0.5 + 0.5) * frame.size.x, seen.x, accuracy: 0.02)
            XCTAssertEqual((0.5 - clip.y / clip.w * 0.5) * frame.size.y, seen.y, accuracy: 0.02)
            XCTAssertTrue((0...1).contains(clip.z / clip.w))
        }
        let (low, high) = (SIMD4<Float>(0, 0, 0, 1), SIMD4<Float>(0, 0, 1, 1))
        let (a, b) = (camera.matrix(in: frame) * low, camera.matrix(in: frame) * high)
        XCTAssertGreaterThan(a.z / a.w, b.z / b.w, "what is nearer the reader has less depth")
    }

    func test_theWholeFloorFitsBetweenWhatStandsOverIt() {
        for plan in [Floors.few, FloorPlan([FloorStone(number: 1, x: 12, y: -7, cols: 15, rows: 15)])] {
            let camera = FloorCamera.whole(plan.edges, in: frame)
            let e = plan.edges
            for corner in [SIMD2(e.left, e.top), SIMD2(e.right, e.top), SIMD2(e.left, e.bottom), SIMD2(e.right, e.bottom)] {
                let at = camera.see(SIMD3(corner.x, -corner.y, 0), in: frame).at
                XCTAssertGreaterThan(at.x, frame.left - 1)
                XCTAssertLessThan(at.x, frame.size.x - frame.right + 1)
                XCTAssertGreaterThan(at.y, frame.top - 1)
                XCTAssertLessThan(at.y, frame.size.y - frame.bottom + 1)
            }
            XCTAssertLessThanOrEqual(camera.scale, FloorCamera.largest * 440 + 0.01)
        }
    }

    func test_comingCloser_whatIsUnderTheFingersStaysThere() {
        let edges = FloorBox(left: -4, top: -6, right: 4, bottom: 6)
        let whole = FloorCamera.whole(edges, in: frame)
        let fingers = SIMD2<Float>(250, 500)
        let held = whole.floor(at: fingers, in: frame)
        let near = whole.moved(scale: whole.scale * 2, holding: held, under: fingers, whole: whole, edges: edges, in: frame)
        XCTAssertEqual(near.scale, whole.scale * 2, accuracy: 0.01)
        let now = near.floor(at: fingers, in: frame)
        XCTAssertEqual(now.x, held.x, accuracy: 0.02)
        XCTAssertEqual(now.y, held.y, accuracy: 0.02)
    }

    func test_itGoesNoFurtherOutThanTheWhole() {
        let edges = FloorBox(left: -4, top: -6, right: 4, bottom: 6)
        let whole = FloorCamera.whole(edges, in: frame)
        let out = whole.moved(scale: 3, holding: .zero, under: SIMD2(1, 1), whole: whole, edges: edges, in: frame)
        XCTAssertEqual(out, whole)
    }
}
