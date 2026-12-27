import CrossyFloor
import XCTest

/// Where the puzzles lie and what is under a point. The table's own square has its middle at 0, 0
/// (PROTOCOL.md section 12d), and one unit here is fifteen squares.
final class FloorPlanTests: XCTestCase {
    func test_aStoneOfTrueSizeLiesFromTheMiddleOfTheTablesOwnSquare() {
        let slab = FloorPlan([FloorStone(number: 1, x: -7, y: 12, cols: 15, rows: 21)]).slabs[0]
        XCTAssertEqual(slab.size.x, 1, accuracy: 1e-5)
        XCTAssertEqual(slab.size.y, 1.4, accuracy: 1e-5)
        // Squares -7 to 7 are even about the middle.
        XCTAssertEqual(slab.middle.x, 0, accuracy: 1e-5)
        // Squares 12 to 32.
        XCTAssertEqual(slab.middle.y, 22.0 / 15, accuracy: 1e-5)
    }

    func test_aPointIsOnTheStoneWhoseSquaresHoldIt_andOnNoneInAJoint() {
        let plan = Floors.few
        XCTAssertEqual(plan.slab(at: SIMD2(12.0 / 15, 0)), 0)
        XCTAssertEqual(plan.slab(at: SIMD2(-1.2, 0.2)), 1)
        XCTAssertEqual(plan.slab(at: SIMD2(0, 28.0 / 15)), 3)
        // The empty square between the third stone, 12 to 26, and the fourth, from 28.
        XCTAssertNil(plan.slab(at: SIMD2(0, 27.0 / 15)))
        XCTAssertNil(plan.slab(at: .zero))
        XCTAssertNil(plan.slab(at: SIMD2(9, 9)))
    }

    func test_theCloserStoneIsTheOneWhoseEdgeIsNearest_andNotWhoseMiddleIs() {
        let plan = FloorPlan([
            FloorStone(number: 1, x: 12, y: 0, cols: 21, rows: 21), FloorStone(number: 2, x: 0, y: 12, cols: 5, rows: 5),
        ])
        XCTAssertEqual(plan.closest(to: SIMD2(11.0 / 15, 5.0 / 15)), 0)
    }

    func test_theFloorEndsALittlePastItsStones_andAPointOutsideComesBackToItsEdge() {
        let plan = Floors.few
        let on = SIMD2<Float>(1.2, 0.1)
        XCTAssertEqual(plan.nearest(to: on), on)
        let off = plan.nearest(to: SIMD2(5, 0.1))
        XCTAssertEqual(off.y, 0.1, accuracy: 1e-5)
        XCTAssertEqual(off.x, 26.5 / 15 + FloorPlan.margin, accuracy: 1e-4)
    }

    func test_theTableIsFloorWithNoPuzzleAtAll() {
        let plan = FloorPlan([])
        XCTAssertEqual(plan.nearest(to: SIMD2(0.3, 0.2)), SIMD2(0.3, 0.2))
        XCTAssertLessThan(plan.edges.right, 1)
        XCTAssertGreaterThan(plan.edges.right, 0.7)
    }

    func test_stonesOneSquareApartAreNeighbours_andFarOnesAreNot() {
        let plan = Floors.few
        XCTAssertEqual(plan.neighbours[2], [3])
        XCTAssertEqual(plan.neighbours[0], [])
    }

    func test_theEdgesHoldEveryStone() {
        let edges = Floors.few.edges
        XCTAssertEqual(edges.left, -27.5 / 15, accuracy: 1e-4)
        XCTAssertEqual(edges.right, 26.5 / 15, accuracy: 1e-4)
        XCTAssertEqual(edges.bottom, 32.5 / 15, accuracy: 1e-4)
    }
}
