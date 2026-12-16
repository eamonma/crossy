import XCTest

@testable import CrossyUI

// The camera sheet's presentation policy (CodeSheet; arrival notes, DESIGN.md §4), shared by
// Join a room and Show on a TV. Without a camera it is a card grown from the control that opened
// it, the keyboard part of its rise. With one, the window stays live while a code is typed
// (owner ruling 2026-07-11): the keyboard takes room from the window, never the window, and the
// sheet rises a detent to give it back. An accepted code is shown for a beat, then the sheet
// closes itself.

final class CodeSheetLayoutTests: XCTestCase {
    func test_withoutACameraTheSheetIsACardNotAFullPage() {
        // The squares and a line read as a card, never a page: it is as tall as what it holds,
        // and held under half of the shortest supported phone (667 pt) whatever that is.
        XCTAssertGreaterThan(CodeSheetLayout.cardCeiling, 0)
        XCTAssertLessThan(
            CodeSheetLayout.cardCeiling, 667 * 0.5,
            "squares and a line are a card, not a full page (arrival notes)")
        XCTAssertLessThanOrEqual(CodeSheetLayout.cardEstimate, CodeSheetLayout.cardCeiling)
    }

    func test_theWindowUnderTheKeyboardIsALiveStripNotAFold() {
        // The camera stays live under the keyboard (owner ruling): the window is never given
        // less than a legible strip, well clear of a hairline, and the strip is a shrink of the
        // resting window.
        XCTAssertGreaterThan(
            CodeSheetLayout.windowFloor, 80,
            "the window while typing is a legible live strip, not a fold to nothing")
        XCTAssertLessThan(
            CodeSheetLayout.windowFloor, CodeSheetLayout.windowCeiling,
            "the strip is a shrink of the resting window, not the same height")
    }

    func test_typingRaisesTheSheetToClearTheKeyboard() {
        XCTAssertGreaterThan(
            CodeSheetLayout.cameraTypingDetent, CodeSheetLayout.cameraDetent,
            "typing lifts the sheet above the keyboard, above the resting detent")
        XCTAssertLessThanOrEqual(
            CodeSheetLayout.cameraTypingDetent, 1.0,
            "the typing sheet is still a sheet, not past a full page")
    }

    func test_anAcceptedCodeIsShownForABeat_neverHeldLikeAnAlert() {
        // Long enough to see the mark close and read the line, short enough that nobody
        // reaches to dismiss it.
        XCTAssertGreaterThanOrEqual(CodeSheetLayout.doneHold, .milliseconds(600))
        XCTAssertLessThanOrEqual(CodeSheetLayout.doneHold, .milliseconds(1500))
        // Join's confirmation is the room itself, so its beat is the shorter.
        XCTAssertGreaterThan(JoinSheetPresentation.doneHold, .zero)
        XCTAssertLessThan(JoinSheetPresentation.doneHold, CodeSheetLayout.doneHold)
    }

    func test_theSquaresRunFromMarginToMargin_andFitANarrowPhone() {
        // Six squares in two threes span a 393 pt phone's sheet between its margins, flush with
        // the window over them.
        let wide: CGFloat = 393 - 48
        let six = CodeSquaresLayout.side(width: wide, count: 6, groups: 2)
        XCTAssertLessThanOrEqual(six, CodeSquaresLayout.maxSide)
        XCTAssertEqual(six * CodeSquaresLayout.units(count: 6, groups: 2), wide, accuracy: 0.5)
        // Eight in two fours across an iPhone SE's sheet (320 pt less the margins) stay large
        // enough to read and to tap.
        let narrow = CodeSquaresLayout.side(width: 320 - 48, count: 8, groups: 2)
        XCTAssertGreaterThanOrEqual(narrow, 30)
        XCTAssertLessThanOrEqual(
            narrow * CodeSquaresLayout.units(count: 8, groups: 2), 320 - 48 + 0.5)
    }
}
