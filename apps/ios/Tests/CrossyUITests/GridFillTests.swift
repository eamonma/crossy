import CrossyDesign
import XCTest

@testable import CrossyUI

// Background precedence, root DESIGN.md §10, pinned in full:
// black square > current cell > check > cross-reference > active word > teammate-here
// > default. Each step of the cascade is asserted with every lower flag raised, so
// no reordering can slip through.

final class GridFillTests: XCTestCase {
    func test_precedence_blockBeatsEverything_rootDesignSection10() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: true, isCurrent: true, isChecked: true, isCrossReferenced: true,
                inActiveWord: true, hasTeammate: true),
            .block)
    }

    func test_precedence_currentBeatsCheckCrossRefWordAndTeammate() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: true, isChecked: true, isCrossReferenced: true,
                inActiveWord: true, hasTeammate: true),
            .current)
    }

    func test_precedence_checkBeatsCrossRefWordAndTeammate_m6Slot() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: false, isChecked: true, isCrossReferenced: true,
                inActiveWord: true, hasTeammate: true),
            .check)
    }

    func test_precedence_crossReferenceBeatsWordAndTeammate() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: false, isChecked: false, isCrossReferenced: true,
                inActiveWord: true, hasTeammate: true),
            .crossReference)
    }

    func test_precedence_wordBeatsTeammate() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: false, isChecked: false, isCrossReferenced: false,
                inActiveWord: true, hasTeammate: true),
            .activeWord)
    }

    func test_precedence_teammateBeatsBase() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: false, isChecked: false, isCrossReferenced: false,
                inActiveWord: false, hasTeammate: true),
            .teammate)
    }

    func test_precedence_noFlagsIsBase() {
        XCTAssertEqual(
            CellFill.resolve(
                isBlock: false, isCurrent: false, isChecked: false, isCrossReferenced: false,
                inActiveWord: false, hasTeammate: false),
            .base)
    }

    // The enum declares its cases in precedence order; drawing code may rely on it.
    func test_casesDeclareThePrecedenceOrder() {
        XCTAssertEqual(
            CellFill.allCases,
            [.block, .current, .check, .crossReference, .activeWord, .teammate, .base])
    }
}

// Pencil mode's underline on the current cell (D33): a graphite bar along the square's
// foot, under the glyph's baseline, at a constant screen weight across zoom.
final class PencilUnderlineTests: XCTestCase {
    private let cell = CGRect(x: 72, y: 36, width: GridModule.unit, height: GridModule.unit)

    func test_underline_sitsInsideTheSquareUnderTheBaseline_atEveryZoom_D33() {
        for scale in [0.3, 0.5, 0.8, 1, 2, 4] as [CGFloat] {
            let bar = PencilUnderline.rect(in: cell, scale: scale)
            XCTAssertTrue(cell.contains(bar), "scale \(scale)")
            XCTAssertGreaterThanOrEqual(
                bar.minY - cell.minY, GridModule.glyphBaseline, "clear of the letter at \(scale)")
            XCTAssertEqual(bar.midX, cell.midX, accuracy: 0.001)
            XCTAssertLessThan(bar.width, cell.width, "inset from the square's edges")
        }
    }

    func test_underline_holdsItsScreenWeightAcrossZoom_D33() {
        for scale in [0.8, 1, 2, 4] as [CGFloat] {
            XCTAssertEqual(
                PencilUnderline.rect(in: cell, scale: scale).height * scale,
                PencilUnderline.weightPoints, accuracy: 0.001)
        }
    }
}

// Graphite against the coats a pencil letter can sit on (D33; owner ruling 2026-12-15):
// at least 3:1 on the open square, the word coat and the check coat, for every roster
// colour in both mark styles. The cursor's coat may dip below 3:1 and is reported, not held.
final class PencilContrastTests: XCTestCase {
    private func worst(_ ground: GridGround, alpha: (BoardMarkStyle) -> Double) -> Double {
        let board = ground.board
        return BoardMarkStyle.allCases.flatMap { style in
            IdentityRoster.colors.map { identity in
                board.graphite.contrast(
                    with: board.cell.mixed(
                        toward: ground.rosterColor(identity), amount: alpha(style)))
            }
        }.min() ?? 0
    }

    func test_graphite_holds3To1OnTheOpenWordAndCheckCoats_D33() {
        for ground in GridGround.allCases {
            let board = ground.board
            XCTAssertGreaterThanOrEqual(board.graphite.contrast(with: board.cell), 3, "\(ground)")
            XCTAssertGreaterThanOrEqual(board.graphite.contrast(with: board.check), 3, "\(ground)")
            XCTAssertGreaterThanOrEqual(worst(ground) { $0.wordAlpha }, 3, "\(ground) word")
        }
    }

    func test_graphite_onTheCursorsCoat_isReportedNotHeld_D33() {
        // The measured floor, pinned so a retune shows up in review: Studio 2.31:1 and
        // Observatory 1.94:1 at worst (the outlined style's heavier coat).
        XCTAssertEqual(worst(.studio) { $0.cursorAlpha }, 2.31, accuracy: 0.01)
        XCTAssertEqual(worst(.observatory) { $0.cursorAlpha }, 1.94, accuracy: 0.01)
    }
}
