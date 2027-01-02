// Clues filled into columns (PageColumns).

import CoreGraphics
import XCTest

@testable import CrossyUI

final class PageColumnsTests: XCTestCase {
    func test_columnsAreFilledInTurn() {
        let filled = PageColumns.fill([10, 10, 10, 10, 10, 10], into: [30, 10, 20], gap: 0)
        XCTAssertEqual(filled?.map(\.column), [0, 0, 0, 1, 2, 2])
        XCTAssertEqual(filled?.map(\.y), [0, 10, 20, 0, 0, 10])
    }

    func test_whatDoesNotGoInIsToldAndNotCutOff() {
        XCTAssertNil(PageColumns.fill([10, 10, 10, 10, 10, 10, 10], into: [30, 10, 20], gap: 0))
        XCTAssertNil(PageColumns.fill([40], into: [30, 30], gap: 0))
    }

    func test_aHeadingIsNeverLeftAtTheFootOfAColumn() {
        let filled = PageColumns.fill([10, 10, 10, 10, 10], into: [30, 30], gap: 0, headings: [2])
        XCTAssertEqual(filled?[2], PageColumns.Place(column: 1, y: 0))
        XCTAssertEqual(filled?[3].column, 1)
    }

    func test_aColumnTooShortForAnythingIsPassedOver() {
        XCTAssertEqual(PageColumns.fill([10, 10], into: [10, 0, 10], gap: 2)?.map(\.column), [0, 2])
    }
}
