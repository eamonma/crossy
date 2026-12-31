import SwiftUI
import XCTest

@testable import CrossyUI

/// The outlines of the letters on a board with a picture (Pictures/PictureRims.swift).
@MainActor
final class LetterRimsTests: XCTestCase {
    private let puzzle = GridPuzzle(rows: 3, cols: 3, blocks: [])

    private func frame(_ values: [Int: String], pencil: Set<Int> = [], cursor: Int? = nil) -> GridFrame {
        GridFrame(
            puzzle: puzzle, values: values, selection: cursor.map { GridSelection(cell: $0, isAcross: true) },
            cursors: [], participants: [], selfUserId: nil, ground: .studio, pencil: pencil)
    }

    func test_eachLetterIsOutlinedInItsOwnSquare_andOneOfManyLettersToo() {
        let rows = LetterRims().paths(for: frame([1: "W", 5: "HEART"]), on: .studio)
        XCTAssertEqual(rows.count, 3)
        for (row, cell) in [(0, 1), (1, 5)] {
            let square = GridModule.cellRect(cell, cols: 3)
            XCTAssertTrue(square.insetBy(dx: 1, dy: 1).contains(rows[row].boundingRect), "\(rows[row].boundingRect)")
        }
        XCTAssertTrue(rows[2].isEmpty)
        // As high as the capital the canvas draws: its middle is the square's own for a letter.
        XCTAssertEqual(rows[0].boundingRect.midY, RebusFace.centreY, accuracy: 0.75)
        XCTAssertEqual(rows[0].boundingRect.midX, 36 + 18, accuracy: 0.5)
    }

    func test_aLetterMovesItsOwnRowAlone_andTheCursorNone() {
        let rims = LetterRims()
        let before = rims.paths(for: frame([1: "A", 4: "B"]), on: .studio)
        XCTAssertEqual(rims.paths(for: frame([1: "A", 4: "B"], cursor: 4), on: .studio), before)
        let after = rims.paths(for: frame([1: "A", 4: "C"]), on: .studio)
        XCTAssertEqual(after[0], before[0])
        XCTAssertNotEqual(after[1], before[1])
        // A letter that goes leaves none behind, and a pencilled one has its own weight.
        XCTAssertTrue(rims.paths(for: frame([1: "A"]), on: .studio)[1].isEmpty)
        XCTAssertNotEqual(rims.paths(for: frame([1: "A"], pencil: [1]), on: .studio)[0], before[0])
        XCTAssertNotEqual(rims.paths(for: frame([1: "A"]), on: .observatory)[0], before[0])
    }
}
