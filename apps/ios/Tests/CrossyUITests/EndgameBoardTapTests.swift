import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Which word a tap on the endgame board opens, at rest or paused (ENDGAME-SURFACE.md section 2.7),
// by the first of four steps that applies: the same square again for the crossing word, the line's
// word, the open word's direction kept, and with nothing to go on the word that finished first
// through the square.
//
//   0 1 2      1A 0 1 2   1D 0 3 6
//   3 4 5      4A 3 4 5   2D 1 4 7
//   6 7 8      5A 6 7 8   3D 2 5 8

final class EndgameBoardTapTests: XCTestCase {
    private func a(_ n: Int) -> EndgameClue { EndgameClue(number: n, direction: .across) }
    private func d(_ n: Int) -> EndgameClue { EndgameClue(number: n, direction: .down) }

    private lazy var words: [EndgameWord] = [
        EndgameWord(clue: a(1), cells: [0, 1, 2]),
        EndgameWord(clue: a(4), cells: [3, 4, 5]),
        EndgameWord(clue: a(5), cells: [6, 7, 8]),
        EndgameWord(clue: d(1), cells: [0, 3, 6]),
        EndgameWord(clue: d(2), cells: [1, 4, 7]),
        EndgameWord(clue: d(3), cells: [2, 5, 8]),
    ]

    private func cells(_ clue: EndgameClue) -> [Int] {
        words.first { $0.clue == clue }!.cells
    }

    /// A word row: the clues finished on keystroke `event`.
    private func finished(_ event: Int, _ clues: EndgameClue...) -> EndgameRow {
        .word(
            t: Double(event), event: event,
            words: clues.map { EndgameRowWord(clue: $0, cells: cells($0), chips: []) })
    }

    private func pick(lit: [Int], naming clues: [EndgameClue]) -> EndgameRow {
        .pick(
            t: 1,
            pick: RenderedPick(
                pick: EndgamePick(
                    slot: "s", kind: "k", atSeconds: 1, playFromSeconds: 0, cells: lit, sentences: []),
                parts: [], text: "", clues: clues))
    }

    private func tap(
        _ cell: Int, rows: [EndgameRow] = [], line: EndgameRow? = nil, open: EndgameClue? = nil,
        tapped: Int? = nil
    ) -> EndgameClue? {
        EndgameWordPick.word(
            at: cell, words: words, rows: rows, line: line, open: open, tapped: tapped)?.clue
    }

    // MARK: 1. The same square again

    func test_theSameSquareAgain_whileItsWordIsOpen_opensTheCrossingWord() {
        XCTAssertEqual(tap(4, open: d(2), tapped: 4), a(4))
        XCTAssertEqual(tap(4, open: a(4), tapped: 4), d(2))
    }

    func test_theSameSquareAgain_isCheckedFirst_soTheLinesWordCanStillReachItsCrossing() {
        let rows = [finished(5, d(2)), .end(t: 9)]
        XCTAssertEqual(tap(4, rows: rows, line: rows[0], open: d(2), tapped: 4), a(4))
    }

    func test_theSameSquareAgain_withNoCrossingWord_keepsTheOpenWord() {
        let lone = [EndgameWord(clue: d(7), cells: [9, 10])]
        XCTAssertEqual(
            EndgameWordPick.word(at: 9, words: lone, rows: [], line: nil, open: d(7), tapped: 9)?.clue,
            d(7))
    }

    func test_noWordOpen_aRememberedSquareIsNotASecondTap() {
        // The view closed and its square went with it: tap, Back, tap opens the same word again.
        XCTAssertEqual(tap(4, rows: [finished(3, d(2)), finished(7, a(4))], open: nil, tapped: 4), d(2))
    }

    // MARK: 2. The line's word

    func test_theLineOnAWordRow_opensItsWordWhenTheSquareIsInIt() {
        let rows = [finished(2, a(4)), finished(5, d(2)), .end(t: 9)]
        // 4A finished first, but the line sits on 2D's row.
        XCTAssertEqual(tap(4, rows: rows, line: rows[1]), d(2))
        // A square outside the row's word falls through to the first touch.
        XCTAssertEqual(tap(3, rows: rows, line: rows[1]), a(4))
    }

    func test_theLineOnARowFinishingBothWords_opensTheFirstTheRowNames() {
        let row = finished(4, d(2), a(4))
        XCTAssertEqual(tap(4, rows: [row], line: row), d(2))
        let other = finished(4, a(4), d(2))
        XCTAssertEqual(tap(4, rows: [other], line: other), a(4))
    }

    func test_theLineOnASentence_opensTheFirstNamedWordThroughTheSquare() {
        let acrossFirst = [finished(2, a(1)), finished(3, a(4)), .end(t: 9)]
        XCTAssertEqual(tap(4, rows: acrossFirst, line: pick(lit: [3, 4, 5], naming: [d(2)])), d(2))
        // Both named words hold square 1: the first named wins.
        XCTAssertEqual(
            tap(1, rows: acrossFirst, line: pick(lit: [0, 1, 2, 4, 7], naming: [d(2), a(1)])), d(2))
        XCTAssertEqual(
            tap(1, rows: acrossFirst, line: pick(lit: [0, 1, 2, 4, 7], naming: [a(1), d(2)])), a(1))
    }

    func test_theLineOnASentence_fallsThroughWhenTheSquareIsUnlitOrInNoNamedWord() {
        let downFirst = [finished(3, d(2)), finished(7, a(4)), .end(t: 9)]
        XCTAssertEqual(tap(4, rows: downFirst, line: pick(lit: [0], naming: [a(4)])), d(2))
        XCTAssertEqual(tap(4, rows: downFirst, line: pick(lit: [4], naming: [a(1)])), d(2))
        XCTAssertEqual(tap(4, rows: downFirst, line: pick(lit: [4], naming: [])), d(2))
    }

    func test_theLineOnTheEndRow_isNothingToGoOn() {
        let rows: [EndgameRow] = [finished(3, d(2)), finished(7, a(4)), .end(t: 9)]
        XCTAssertEqual(tap(4, rows: rows, line: rows[2]), d(2))
    }

    // MARK: 3. A word open

    func test_aWordOpen_aNewSquareKeepsItsDirection() {
        let acrossFirst = [finished(2, a(4)), finished(5, d(1)), .end(t: 9)]
        // 2D open; square 3 finished across first, but down is kept.
        XCTAssertEqual(tap(3, rows: acrossFirst, open: d(2), tapped: 4), d(1))
        // Opened from the log, nothing tapped: the direction is still kept.
        XCTAssertEqual(tap(3, rows: acrossFirst, open: d(2), tapped: nil), d(1))
        XCTAssertEqual(tap(1, open: a(4), tapped: 4), a(1))
    }

    func test_aWordOpen_aSquareWithNoWordThatWay_fallsToTheFirstTouch() {
        let mixed = words + [EndgameWord(clue: a(9), cells: [9, 10])]
        XCTAssertEqual(
            EndgameWordPick.word(at: 9, words: mixed, rows: [], line: nil, open: d(2), tapped: 4)?.clue,
            a(9))
    }

    func test_theLinesWordComesBeforeTheKeptDirection() {
        let rows = [finished(2, a(4)), finished(5, d(2)), .end(t: 9)]
        // 4A open from square 3; the line on 2D's row; square 4 is in 2D.
        XCTAssertEqual(tap(4, rows: rows, line: rows[1], open: a(4), tapped: 3), d(2))
    }

    // MARK: 4. The first touch

    func test_firstTouch_opensTheWordThatFinishedFirstThroughTheSquare() {
        XCTAssertEqual(tap(4, rows: [finished(3, d(2)), finished(7, a(4)), .end(t: 9)]), d(2))
        XCTAssertEqual(tap(4, rows: [finished(2, a(4)), finished(5, d(2)), .end(t: 9)]), a(4))
    }

    func test_firstTouch_aTie_opensAcross() {
        XCTAssertEqual(tap(4, rows: [finished(4, d(2), a(4)), .end(t: 9)]), a(4))
        XCTAssertEqual(tap(4, rows: [finished(4, a(4), d(2)), .end(t: 9)]), a(4))
    }

    func test_firstTouch_neitherFinished_opensAcross() {
        XCTAssertEqual(tap(4, rows: [.end(t: 9)]), a(4))
        XCTAssertEqual(tap(4), a(4))
    }

    func test_firstTouch_onlyOneFinished_opensThatOne() {
        XCTAssertEqual(tap(4, rows: [finished(6, d(2)), .end(t: 9)]), d(2))
        XCTAssertEqual(tap(4, rows: [finished(6, a(4)), .end(t: 9)]), a(4))
    }

    func test_firstTouch_readsTheEarliestRowAWordIsIn() {
        // A word that came apart and was finished again keeps its first finish.
        let rows = [finished(1, d(2)), finished(3, a(4)), finished(8, d(2)), .end(t: 9)]
        XCTAssertEqual(tap(4, rows: rows), d(2))
    }

    func test_aSquareInOneWordOnly_opensThatWord() {
        let lone = [EndgameWord(clue: d(7), cells: [9, 10])]
        XCTAssertEqual(
            EndgameWordPick.word(at: 9, words: lone, rows: [], line: nil, open: nil, tapped: nil)?.clue,
            d(7))
    }

    func test_aSquareInNoWord_opensNothing() {
        XCTAssertNil(tap(42))
    }
}
