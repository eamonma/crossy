import XCTest

@testable import CrossyStore
@testable import CrossyUI

// The Solving page's clue hop is truth by construction (design/settings/UX.md, "Solving",
// Between clues): its steps come from BoardNavigation's tabTarget and backspaceTarget, the
// rules every room drives, over a 4 by 3 grid with HOPS full in the middle row. These pin
// all four combinations of the two Between clues switches, the web twin's cases
// (apps/web/src/ui/settings/clueHop.test.ts), so a rule change shows as a changed diagram.

final class ClueHopTraceTests: XCTestCase {
    private func hop(skipFinished: Bool, backspace: Bool) -> ClueHopTrace {
        ClueHopTrace(
            prefs: BoardNavigation.NavigationPrefs(
                skipFilledInWord: true, endOfWord: .firstBlank,
                backspaceIntoPreviousWord: backspace, skipFinishedClues: skipFinished))
    }

    func test_theGrid_isFourByThree_withHOPSFullInTheMiddle_andTheCursorOnTheFirstSquare() {
        XCTAssertEqual(ClueHopTrace.cols, 4)
        XCTAssertEqual(ClueHopTrace.rows, 3)
        XCTAssertEqual(ClueHopTrace.word, ["H", "O", "P", "S"])
        XCTAssertEqual(ClueHopTrace.full, [4, 5, 6, 7])
        XCTAssertEqual(ClueHopTrace.start, 0)
    }

    func test_skipOn_backspaceOn_passesOverHOPS_thenBackspaceGoesBackAndClearsTheS() {
        XCTAssertEqual(
            hop(skipFinished: true, backspace: true).steps,
            [
                .init(from: 0, to: 8, kind: .nextClue, clears: nil),
                .init(from: 8, to: 7, kind: .backspace, clears: 7),
            ])
    }

    func test_skipOff_backspaceOn_stopsOnHOPS_thenMovesOn() {
        XCTAssertEqual(
            hop(skipFinished: false, backspace: true).steps,
            [
                .init(from: 0, to: 4, kind: .nextClue, clears: nil),
                .init(from: 4, to: 8, kind: .nextClue, clears: nil),
                .init(from: 8, to: 7, kind: .backspace, clears: 7),
            ])
    }

    func test_skipOn_backspaceOff_backspaceStaysPut() {
        XCTAssertEqual(
            hop(skipFinished: true, backspace: false).steps,
            [
                .init(from: 0, to: 8, kind: .nextClue, clears: nil),
                .init(from: 8, to: 8, kind: .backspace, clears: nil),
            ])
    }

    func test_skipOff_backspaceOff() {
        XCTAssertEqual(
            hop(skipFinished: false, backspace: false).steps,
            [
                .init(from: 0, to: 4, kind: .nextClue, clears: nil),
                .init(from: 4, to: 8, kind: .nextClue, clears: nil),
                .init(from: 8, to: 8, kind: .backspace, clears: nil),
            ])
    }

    func test_frames_restOnTheFinishedDiagram_andClearTheSOnlyOnceBackspaceIsDrawn() {
        let trace = hop(skipFinished: false, backspace: true)
        XCTAssertEqual(trace.frame(after: 0), .init(cursor: 0, cleared: []))
        XCTAssertEqual(trace.frame(after: 1), .init(cursor: 4, cleared: []))
        XCTAssertEqual(trace.finished, .init(cursor: 7, cleared: [7]))
    }
}
