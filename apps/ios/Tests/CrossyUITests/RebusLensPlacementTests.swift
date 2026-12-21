import CoreGraphics
import XCTest

@testable import CrossyUI

// Where the rebus lens stands (design/solve/REBUS.md R6, R8), the Swift twin of
// apps/web/src/ui/lensPlacement.ts plus the phone's own joinery: the board may be zoomed and
// panned, so the lens is placed against its square's on-screen rect and kept inside the
// board's visible window, flipping to the other side when its own side has no room.

final class RebusLensPlacementTests: XCTestCase {
    // MARK: - R6 the side, off the word

    func test_R6_acrossStandsAboveItsSquare_belowItOnTheTopRow() {
        XCTAssertEqual(
            RebusLensPlacement.place(cols: 15, rows: 15, cell: 7 * 15 + 7, isAcross: true).side,
            .above)
        XCTAssertEqual(
            RebusLensPlacement.place(cols: 15, rows: 15, cell: 7, isAcross: true).side, .below)
    }

    func test_R6_downStandsBesideItsSquare_onTheSideWithMoreRoom() {
        XCTAssertEqual(
            RebusLensPlacement.place(cols: 15, rows: 15, cell: 7 * 15 + 2, isAcross: false).side,
            .right)
        XCTAssertEqual(
            RebusLensPlacement.place(cols: 15, rows: 15, cell: 7 * 15 + 12, isAcross: false).side,
            .left)
    }

    func test_R6_flushWithTheSquareNearTheBoardsEdges_centredElsewhere() {
        func align(_ col: Int) -> RebusLensPlacement.Align {
            RebusLensPlacement.place(cols: 15, rows: 15, cell: 5 * 15 + col, isAcross: true).align
        }
        XCTAssertEqual(align(0), .start)
        XCTAssertEqual(align(4), .start)
        XCTAssertEqual(align(7), .center)
        XCTAssertEqual(align(10), .end)
        XCTAssertEqual(align(14), .end)
        func downAlign(_ row: Int) -> RebusLensPlacement.Align {
            RebusLensPlacement.place(cols: 15, rows: 15, cell: row * 15 + 3, isAcross: false).align
        }
        XCTAssertEqual(downAlign(0), .start)
        XCTAssertEqual(downAlign(7), .center)
        XCTAssertEqual(downAlign(14), .end)
    }

    // MARK: - R6 the frame against the square's on-screen rect

    private let square = CGRect(x: 100, y: 200, width: 30, height: 30)
    private let lens = CGSize(width: 120, height: 48)
    private let bounds = CGRect(x: 0, y: 0, width: 390, height: 500)

    func test_R6_aboveSitsAGapOverTheSquare_neverOverItsRow() {
        let frame = RebusLensPlacement.frame(
            square: square, lens: lens,
            placement: .init(side: .above, align: .center), bounds: bounds)
        XCTAssertEqual(frame.maxY, square.minY - RebusLensPlacement.gap, accuracy: 0.001)
        XCTAssertEqual(frame.midX, square.midX, accuracy: 0.001)
    }

    func test_R6_startAndEndAreFlushWithTheSquaresOwnSides() {
        let start = RebusLensPlacement.frame(
            square: square, lens: lens, placement: .init(side: .below, align: .start),
            bounds: bounds)
        XCTAssertEqual(start.minX, square.minX, accuracy: 0.001)
        XCTAssertEqual(start.minY, square.maxY + RebusLensPlacement.gap, accuracy: 0.001)
        let end = RebusLensPlacement.frame(
            square: square, lens: lens, placement: .init(side: .below, align: .end), bounds: bounds)
        XCTAssertEqual(end.maxX, square.maxX, accuracy: 0.001)
    }

    func test_R6_besideStandsOffTheSquaresSide_neverOverItsColumn() {
        let right = RebusLensPlacement.frame(
            square: square, lens: lens, placement: .init(side: .right, align: .center),
            bounds: bounds)
        XCTAssertEqual(right.minX, square.maxX + RebusLensPlacement.gap, accuracy: 0.001)
        XCTAssertEqual(right.midY, square.midY, accuracy: 0.001)
        let left = RebusLensPlacement.frame(
            square: CGRect(x: 300, y: 200, width: 30, height: 30), lens: lens,
            placement: .init(side: .left, align: .start), bounds: bounds)
        XCTAssertEqual(left.maxX, 300 - RebusLensPlacement.gap, accuracy: 0.001)
        XCTAssertEqual(left.minY, 200, accuracy: 0.001)
    }

    func test_R6_aZoomedBoardKeepsTheLensInsideTheWindow_alongItsSide() {
        // A square near the window's right edge on a panned board: the lens slides back in
        // along its side, never over its own row.
        let nearEdge = CGRect(x: 360, y: 200, width: 30, height: 30)
        let frame = RebusLensPlacement.frame(
            square: nearEdge, lens: lens, placement: .init(side: .above, align: .center),
            bounds: bounds)
        XCTAssertLessThanOrEqual(frame.maxX, bounds.maxX)
        XCTAssertEqual(frame.maxY, nearEdge.minY - RebusLensPlacement.gap, accuracy: 0.001)
    }

    func test_R6_flipsToTheOtherSideWhenItsOwnHasNoRoom() {
        // A panned board puts an across square at the window's top: above has no room.
        let atTop = CGRect(x: 100, y: 10, width: 30, height: 30)
        let frame = RebusLensPlacement.frame(
            square: atTop, lens: lens, placement: .init(side: .above, align: .center),
            bounds: bounds)
        XCTAssertEqual(frame.minY, atTop.maxY + RebusLensPlacement.gap, accuracy: 0.001)
        // A down square at the window's right edge flips left.
        let atRight = CGRect(x: 360, y: 200, width: 30, height: 30)
        let beside = RebusLensPlacement.frame(
            square: atRight, lens: lens, placement: .init(side: .right, align: .center),
            bounds: bounds)
        XCTAssertEqual(beside.maxX, atRight.minX - RebusLensPlacement.gap, accuracy: 0.001)
    }

    func test_R6_theResolvedSideNamesWhereTheLensStands_forItsMotionsAnchor() {
        let atTop = CGRect(x: 100, y: 10, width: 30, height: 30)
        XCTAssertEqual(
            RebusLensPlacement.resolvedSide(
                square: atTop, lens: lens, side: .above, bounds: bounds), .below)
        XCTAssertEqual(
            RebusLensPlacement.resolvedSide(
                square: square, lens: lens, side: .above, bounds: bounds), .above)
    }

    // MARK: - R8 the letters' size

    func test_R8_theLettersAreAbout062OfTheSquare_clampedTo20Through30() {
        XCTAssertEqual(RebusLensPlacement.typeSize(squarePoints: 40), 24.8, accuracy: 0.001)
        XCTAssertEqual(RebusLensPlacement.typeSize(squarePoints: 20), 20)
        XCTAssertEqual(RebusLensPlacement.typeSize(squarePoints: 72), 30)
    }
}
