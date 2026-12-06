import CoreGraphics
import XCTest

@testable import CrossyUI

// The outline geometry behind "yours is filled, theirs is outlined" (owner direction
// 2026-12-05). A word reads as one object: one rect around the whole run, never
// per-cell borders that double up where cells meet. Every stroke lands wholly inside
// its run, so it never bleeds into a neighbor, and on a side that meets the board's
// edge it steps inside the closing frame, which is drawn last and would otherwise
// paint over it. Coordinates are module units (36 per cell).

final class GridOutlineTests: XCTestCase {
    private let rows = 5
    private let cols = 5
    private let frame = GridModule.frameStroke

    private func rect(_ cells: Set<Int>, lineWidth: CGFloat = 2, inset: CGFloat = 0) -> CGRect? {
        GridOutline.rect(around: cells, rows: rows, cols: cols, lineWidth: lineWidth, inset: inset)
    }

    func test_acrossRunIsOneRectWideAlongTheRow() {
        XCTAssertEqual(rect([6, 7, 8]), CGRect(x: 37, y: 37, width: 106, height: 34))
    }

    func test_downRunIsOneRectTallAlongTheColumn() {
        XCTAssertEqual(rect([6, 11, 16]), CGRect(x: 37, y: 37, width: 34, height: 106))
    }

    func test_oneCellRunIsTheCellItself() {
        XCTAssertEqual(rect([12]), CGRect(x: 73, y: 73, width: 34, height: 34))
    }

    func test_sidesOnTheBoardEdgeStepInsideTheClosingFrame() {
        // The top row, edge to edge: left, top and right meet the frame; bottom does not.
        XCTAssertEqual(
            rect([0, 1, 2, 3, 4]),
            CGRect(x: frame + 1, y: frame + 1, width: 180 - 2 * (frame + 1), height: 36 - (frame + 1) - 1))
        // The bottom-right corner cell: right and bottom meet the frame.
        XCTAssertEqual(
            rect([24]),
            CGRect(x: 145, y: 145, width: 180 - (frame + 1) - 145, height: 180 - (frame + 1) - 145))
    }

    func test_extraInsetNestsARingInsideAnother() {
        // A friend on your cursor cell rings inside your rim, so both read.
        XCTAssertEqual(rect([12], inset: 2), CGRect(x: 75, y: 75, width: 30, height: 30))
    }

    func test_noCellsNoRect() {
        XCTAssertNil(rect([]))
    }

    func test_aRingTooThickForItsCellCollapsesToNothing() {
        XCTAssertNil(rect([12], lineWidth: 40))
    }

    // Rims are specified in points and drawn in module units, so a 2 pt rim stays
    // 2 pt at any zoom; capped so a far zoom-out never lets a rim swallow its cell.
    func test_pointsConvertThroughTheCameraScale_cappedAtAnEighthOfTheCell() {
        XCTAssertEqual(BoardPaint.units(points: 2, scale: 1), 2)
        XCTAssertEqual(BoardPaint.units(points: 2, scale: 2), 1)
        XCTAssertEqual(BoardPaint.units(points: 2, scale: 0.5), 4)
        XCTAssertEqual(BoardPaint.units(points: 2, scale: 0.1), GridModule.unit / 8)
    }
}
