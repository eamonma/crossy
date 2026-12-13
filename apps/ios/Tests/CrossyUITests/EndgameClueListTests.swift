import CoreGraphics
import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// The clue list in the endgame room (ROADMAP 18.5.4). A room still solving, and the opted-out
// finished board, reach the list from the clue slot; the endgame room's record takes the slot's
// space, so the list stands in the room's bar and opens as a sheet. Its rows are the slot
// list's rows; a chosen clue lands the cursor where a row tap lands it and opens that word's
// Story.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameClueListTests: XCTestCase {
    private func clue(_ number: Int, across: Bool, cells: [Int], text: String = "A clue")
        -> ClueEntry
    {
        ClueEntry(number: number, text: text, cells: cells, isAcross: across)
    }

    // MARK: When the list stands in the bar

    // Only the endgame room: the opted-out finished board keeps the slot's list, and a room still
    // solving has the slot.
    func test_standsInTheBar_onlyInTheEndgameRoom() {
        XCTAssertTrue(EndgameClueList.standsInBar(.endgame))
        XCTAssertFalse(EndgameClueList.standsInBar(.board))
        XCTAssertFalse(EndgameClueList.standsInBar(.solving))
    }

    // MARK: Where the sheet rests

    // The sheet rests in the space the keyboard left, from the board's floor (the clue slot's
    // top) down, so the board stays whole beneath it (RETHINK rules 6 and 7: the board is never
    // covered). The system measures a height detent above the bottom safe area and floats the
    // sheet, so the bottom inset comes off (the simulator showed the full span overlapping the
    // last row). A drag takes it to the large height.
    func test_sheetRests_belowTheBoard() {
        for (screen, safeArea) in [
            (CGSize(width: 375, height: 667), SolveSafeArea(top: 20, bottom: 0)),
            (CGSize(width: 402, height: 874), SolveSafeArea(top: 62, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
        ] {
            let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
            let rest = EndgameClueList.restingHeight(in: layout)
            XCTAssertEqual(
                rest, screen.height - layout.clueSlot.minY - safeArea.bottom, "\(screen)")
            XCTAssertGreaterThan(layout.screen.height - rest, layout.gridViewport.maxY - 1)
        }
    }

    // MARK: What a chosen clue does

    // The cursor lands where a row tap lands it today (17.4: the first empty square, else the
    // first square), so a reaction sent next anchors on the chosen word.
    func test_choosing_landsTheCursorAsToday() {
        let entry = clue(5, across: false, cells: [4, 9, 14])
        let choice = EndgameClueList.choice(entry, filled: [4, 9, 14])
        XCTAssertEqual(choice.selection, ClueBrowserList.rowTapTarget(entry, filled: [4, 9, 14]))
        XCTAssertEqual(choice.selection, GridSelection(cell: 4, isAcross: false))
    }

    // And it asks the endgame for that word by its clue, never by a square: a square is two
    // words, and the board-tap rule would choose between them.
    func test_choosing_opensTheWordByItsClue() {
        let entry = clue(12, across: true, cells: [20, 21, 22])
        let choice = EndgameClueList.choice(entry, filled: [])
        XCTAssertEqual(choice.word, EndgameClue(number: 12, direction: .across))
    }

    // The endgame finds the word a clue names among its own words; a clue it does not hold opens
    // nothing.
    func test_word_isFoundByItsClue() {
        let words = [
            EndgameWord(clue: EndgameClue(number: 1, direction: .across), cells: [0, 1], text: "A"),
            EndgameWord(clue: EndgameClue(number: 1, direction: .down), cells: [0, 5], text: "B"),
        ]
        XCTAssertEqual(
            EndgameClueList.word(EndgameClue(number: 1, direction: .down), in: words)?.text, "B")
        XCTAssertNil(EndgameClueList.word(EndgameClue(number: 2, direction: .down), in: words))
    }

    // MARK: Words (ID-5) and VoiceOver

    // The pill is named as the list is everywhere else, and says what it does.
    func test_pill_isNamedAsTheList() {
        XCTAssertEqual(EndgameClueList.pillLabel, Copy.solve.clueList.title)
    }

    // The sheet's rows speak as the slot's list rows do.
    func test_rows_speakAsTodaysRows() {
        let entry = clue(7, across: true, cells: [1, 2], text: "Opposite of in")
        XCTAssertEqual(
            EndgameClueList.spokenRow(entry),
            ClueSpeech.listRow(number: 7, isAcross: true, clue: "Opposite of in"))
    }
}
