import XCTest

import CrossyEngine
import CrossyStore

@testable import CrossyUI

// SelectionModel: the observable owner of the local cursor (I2b), driven here
// through injected closures so no store is constructed; the GameStore binding is a
// five-line convenience the demo exercises. Pins the intent wiring (deck press,
// tap, swipe), the rebus buffer lifecycle with its one-command commit
// (EXPERIENCE.md baseline, PROTOCOL §3 cap), and that board facts flow in through
// the INV-10 rendered-composite closure, never a second source of truth.

@MainActor
final class SelectionModelTests: XCTestCase {
    /// The vector 5x4: blocks at 2, 6, 13.
    private let puzzle = GridPuzzle(rows: 4, cols: 5, blocks: [2, 6, 13])

    /// A model over a mutable fake board: places and clears write through to
    /// `filled`, exactly the composite a bound GameStore would render (INV-10).
    @MainActor
    private final class Harness {
        var filled: Set<Int> = []
        var frozen = false
        var prefs: BoardNavigation.NavigationPrefs = .default
        var places: [(cell: Int, value: String, pencil: Bool)] = []
        var clears: [Int] = []
        var model: SelectionModel!

        init(puzzle: GridPuzzle) {
            model = SelectionModel(
                puzzle: puzzle,
                isFilled: { [weak self] in self?.filled.contains($0) ?? false },
                isFrozen: { [weak self] in self?.frozen ?? false },
                sendPlace: { [weak self] cell, value, pencil in
                    self?.places.append((cell, value, pencil))
                    self?.filled.insert(cell)
                },
                sendClear: { [weak self] cell in
                    self?.clears.append(cell)
                    self?.filled.remove(cell)
                },
                navigationPrefs: { [weak self] in self?.prefs ?? .default })
        }
    }

    func test_initialSelection_isFirstPlayableAcross_design5() {
        let harness = Harness(puzzle: puzzle)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 0, isAcross: true))
    }

    func test_retarget_swapsGeometryInPlaceAndResetsCursor_oneHostArrival() {
        // The live room's birth (the one-host arrival, DESIGN.md §4): ONE model
        // instance built over the construction stand-in, re-aimed at the REST
        // geometry in place, so the view's @State pin keeps working truth.
        let harness = Harness(puzzle: GridPuzzle(rows: 1, cols: 1, blocks: []))
        harness.model.press(.rebus)  // an open buffer must not survive the swap
        XCTAssertTrue(harness.model.isRebusActive)

        harness.model.retarget(puzzle: puzzle)

        XCTAssertFalse(harness.model.isRebusActive)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 0, isAcross: true))
        // The new geometry answers: a jump the 1x1 stand-in would have refused.
        harness.model.jump(to: GridSelection(cell: 8, isAcross: false))
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 8, isAcross: false))
    }

    func test_letterPress_placesAtCursorAndAdvances_typingAdvanceFamily() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.letter("C"))
        XCTAssertEqual(harness.places.map(\.cell), [0])
        XCTAssertEqual(harness.places.map(\.value), ["C"])
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 1, isAcross: true))
    }

    func test_backspaceOnEmptyCell_stepsBackAndClearsFilledLanding_backspaceStepBackFamily() {
        let harness = Harness(puzzle: puzzle)
        harness.filled = [7]
        harness.model.tap(cell: 8)
        harness.model.press(.backspace)
        XCTAssertEqual(harness.clears, [7])
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 7, isAcross: true))
    }

    func test_swipeIntents_runTheVectoredJumps_nextWordFamily_PR30() {
        let harness = Harness(puzzle: puzzle)
        let grid = Grid(cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks)
        let expected = tabTarget(grid, .across, 0, .forward, [])
        harness.model.swipe(.nextWord)
        XCTAssertEqual(
            harness.model.selection,
            GridSelection(cell: expected.cell, isAcross: expected.direction == .across))

        harness.model.swipe(.toggleDirection)
        XCTAssertEqual(harness.model.selection.isAcross, expected.direction != .across)
    }

    func test_tap_movesOrTogglesAndIgnoresBlocks_pointerPaths() {
        let harness = Harness(puzzle: puzzle)
        harness.model.tap(cell: 8)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 8, isAcross: true))
        harness.model.tap(cell: 8)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 8, isAcross: false))
        harness.model.tap(cell: 2)  // block: no move, no toggle
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 8, isAcross: false))
    }

    // MARK: - Rebus lifecycle (EXPERIENCE.md baseline)

    func test_rebusCommit_sendsOneMultiGlyphCommandAndAdvances_protocol3() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.rebus)
        XCTAssertTrue(harness.model.isRebusActive)
        for character in "REBUS" { harness.model.press(.letter(character)) }
        XCTAssertEqual(harness.model.rebusBuffer, "REBUS")
        XCTAssertEqual(harness.places.count, 0, "typing into the buffer never hits the wire")
        harness.model.press(.rebus)
        XCTAssertFalse(harness.model.isRebusActive)
        XCTAssertEqual(harness.places.map(\.value), ["REBUS"])
        XCTAssertEqual(harness.places.map(\.cell), [0])
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 1, isAcross: true))
    }

    func test_rebusBuffer_capsAtTenGlyphs_protocol3() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.rebus)
        for character in "ABCDEFGHIJKLM" { harness.model.press(.letter(character)) }
        XCTAssertEqual(harness.model.rebusBuffer, "ABCDEFGHIJ")
    }

    func test_rebusBackspace_editsThenExits_emptyCommitJustCloses() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.rebus)
        harness.model.press(.letter("A"))
        harness.model.press(.backspace)
        XCTAssertEqual(harness.model.rebusBuffer, "")
        harness.model.press(.backspace)
        XCTAssertFalse(harness.model.isRebusActive, "backspace on an empty buffer exits")
        XCTAssertEqual(harness.clears, [], "rebus editing never clears board cells")

        harness.model.press(.rebus)
        harness.model.press(.rebus)  // empty commit
        XCTAssertFalse(harness.model.isRebusActive)
        XCTAssertEqual(harness.places.count, 0)
    }

    func test_tapAndSwipe_discardOpenRebusEntry() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.rebus)
        harness.model.press(.letter("A"))
        harness.model.tap(cell: 8)
        XCTAssertFalse(harness.model.isRebusActive)
        XCTAssertEqual(harness.places.count, 0)

        harness.model.press(.rebus)
        harness.model.press(.letter("A"))
        harness.model.swipe(.nextWord)
        XCTAssertFalse(harness.model.isRebusActive)
        XCTAssertEqual(harness.places.count, 0)
    }

    // MARK: - Held Backspace (design/solve/UX.md, 17.6)

    /// A held key walks the word back step by step on the tap's own rules and stops at
    /// the word's start, even with backspace-into-previous-word on: only a fresh press
    /// crosses. The previous word (10-12) is a friend's and stays whole.
    func test_repeatBackspace_clearsTheWordBackToItsStartAndNeverCrosses_heldBackspace() {
        let harness = Harness(puzzle: puzzle)
        harness.prefs = BoardNavigation.NavigationPrefs(
            skipFilledInWord: true, endOfWord: .firstBlank, backspaceIntoPreviousWord: true)
        harness.filled = [10, 11, 12, 15, 16, 17, 18, 19]
        harness.model.tap(cell: 19)
        // The touch-down press: clears 19 in place.
        harness.model.press(.backspace)
        var steps = 0
        while harness.model.repeatBackspace() {
            steps += 1
            XCTAssertLessThan(steps, 20, "the repeat must stop by itself")
            if steps >= 20 { break }
        }
        XCTAssertEqual(harness.clears, [19, 18, 17, 16, 15])
        XCTAssertEqual(steps, 4)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 15, isAcross: true))
        XCTAssertEqual(harness.filled, [10, 11, 12], "the previous word is untouched")

        // A fresh press at the empty start does cross (the pref is on).
        harness.model.press(.backspace)
        XCTAssertNotEqual(harness.model.selection.cell, 15)
    }

    func test_repeatBackspace_stepsThroughEmptyCellsWithinTheWord_heldBackspace() {
        let harness = Harness(puzzle: puzzle)
        harness.filled = [15]
        harness.model.tap(cell: 18)
        XCTAssertTrue(harness.model.repeatBackspace())  // 18 empty: back to 17
        XCTAssertEqual(harness.model.selection.cell, 17)
        XCTAssertTrue(harness.model.repeatBackspace())  // to 16
        XCTAssertTrue(harness.model.repeatBackspace())  // to 15, clearing it
        XCTAssertEqual(harness.clears, [15])
        XCTAssertFalse(harness.model.repeatBackspace(), "the word's start ends the hold")
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 15, isAcross: true))
    }

    func test_repeatBackspace_frozenChangesNothingSoTheHoldStops_heldBackspace() {
        let harness = Harness(puzzle: puzzle)
        harness.filled = [16, 17]
        harness.model.tap(cell: 17)
        harness.frozen = true
        XCTAssertFalse(harness.model.repeatBackspace())
        XCTAssertEqual(harness.clears, [])
    }

    /// In a rebus entry the held key edits the buffer and stops when it is empty: it
    /// never leaves rebus mode (a tap on an empty buffer does that).
    func test_repeatBackspace_inRebusEditsTheBufferAndStopsAtEmpty_heldBackspace() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.rebus)
        for character in "ABC" { harness.model.press(.letter(character)) }
        harness.model.press(.backspace)
        XCTAssertTrue(harness.model.repeatBackspace())
        XCTAssertTrue(harness.model.repeatBackspace())
        XCTAssertEqual(harness.model.rebusBuffer, "")
        XCTAssertFalse(harness.model.repeatBackspace())
        XCTAssertTrue(harness.model.isRebusActive)
        XCTAssertEqual(harness.clears, [])
    }

    // MARK: - The terminal freeze

    func test_frozen_pressesRefuseMutationButNavigationStaysLive() {
        let harness = Harness(puzzle: puzzle)
        harness.frozen = true
        harness.model.press(.letter("A"))
        XCTAssertEqual(harness.places.count, 0)
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 0, isAcross: true))
        harness.model.swipe(.toggleDirection)
        XCTAssertEqual(harness.model.selection.isAcross, false)
    }

    // MARK: - Jump (the roster's Go to target resolution)

    // The roster's Go to action resolves a member's live cursor
    // (RosterCursor, PROTOCOL.md §4, §9) into the same GridSelection a
    // clue-browser jump lands on, and CrossyGridView's `.onChange(of: selection)`
    // then drives the GridCamera follow (I2c) unmodified: the mechanism is
    // exactly `jump(to:)`, so pinning `jump` here pins the roster's target
    // resolution too.
    func test_jump_landsOnTheGivenCellAndAxis_rosterGoTo() {
        let harness = Harness(puzzle: puzzle)
        let cursor = RosterCursor(cell: 11, isAcross: false)
        harness.model.jump(to: GridSelection(cell: cursor.cell, isAcross: cursor.isAcross))
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 11, isAcross: false))
    }

    func test_jump_ignoresABlockedOrOutOfRangeTarget() {
        let harness = Harness(puzzle: puzzle)
        harness.model.jump(to: GridSelection(cell: 2, isAcross: true))  // a block
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 0, isAcross: true))
        harness.model.jump(to: GridSelection(cell: 999, isAcross: true))  // out of range
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 0, isAcross: true))
    }

    func test_filledFacts_flowThroughTheRenderedCompositeClosure_INV10() {
        let harness = Harness(puzzle: puzzle)
        // Cell 11 filled by "the room" (not via the model): typing at 10 must skip
        // it to 12, proving the model reads the rendered composite, not its own
        // bookkeeping.
        harness.filled = [11]
        harness.model.tap(cell: 10)
        harness.model.press(.letter("A"))
        XCTAssertEqual(harness.model.selection, GridSelection(cell: 12, isAcross: true))
    }

    // MARK: - Pencil mode (D33)

    func test_pencilMode_isOffWhenARoomOpens_andNothingPersistsIt_D33() {
        let harness = Harness(puzzle: puzzle)
        XCTAssertFalse(harness.model.isPencilOn)
        harness.model.togglePencil()
        XCTAssertTrue(harness.model.isPencilOn)
        // A fresh model is a fresh room: the mode is local state, never stored.
        XCTAssertFalse(Harness(puzzle: puzzle).model.isPencilOn)
    }

    func test_pencilMode_lettersWritePencil_offWritesInk_D33() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.letter("C"))
        harness.model.togglePencil()
        harness.model.press(.letter("A"))
        harness.model.togglePencil()
        harness.model.press(.letter("T"))
        XCTAssertEqual(harness.places.map(\.value), ["C", "A", "T"])
        XCTAssertEqual(harness.places.map(\.pencil), [false, true, false])
    }

    func test_sameLetterInTheOtherMode_inksOrDowngrades_aStyleChangeIsAWrite_D33() {
        let harness = Harness(puzzle: puzzle)
        harness.model.togglePencil()
        harness.model.press(.letter("A"))
        harness.model.jump(to: GridSelection(cell: 0, isAcross: true))
        harness.model.togglePencil()
        harness.model.press(.letter("A"))  // inks the guess
        harness.model.jump(to: GridSelection(cell: 0, isAcross: true))
        harness.model.togglePencil()
        harness.model.press(.letter("A"))  // downgrades it again
        XCTAssertEqual(harness.places.map(\.cell), [0, 0, 0])
        XCTAssertEqual(harness.places.map(\.pencil), [true, false, true])
    }

    func test_invertedLetter_flipsTheModeForThatLetterOnly_D33() {
        let harness = Harness(puzzle: puzzle)
        harness.model.press(.letter("C"), invertsPencil: true)
        harness.model.press(.letter("A"))
        harness.model.togglePencil()
        harness.model.press(.letter("T"), invertsPencil: true)
        harness.model.press(.letter("S"))
        XCTAssertEqual(harness.places.map(\.pencil), [true, false, false, true])
        XCTAssertTrue(harness.model.isPencilOn, "an inverted letter never flips the mode itself")
    }

    func test_backspace_clearsInEitherMode_D33() {
        let harness = Harness(puzzle: puzzle)
        harness.filled = [0, 1]
        harness.model.jump(to: GridSelection(cell: 1, isAcross: true))
        harness.model.press(.backspace)
        harness.model.togglePencil()
        harness.model.jump(to: GridSelection(cell: 0, isAcross: true))
        harness.model.press(.backspace)
        XCTAssertEqual(harness.clears, [1, 0])
        XCTAssertTrue(harness.places.isEmpty)
    }

    func test_rebusCommit_writesInTheCurrentMode_D33() {
        let harness = Harness(puzzle: puzzle)
        harness.model.togglePencil()
        harness.model.press(.rebus)
        for glyph in "HEART" { harness.model.press(.letter(glyph)) }
        harness.model.press(.rebus)
        XCTAssertEqual(harness.places.map(\.value), ["HEART"])
        XCTAssertEqual(harness.places.map(\.pencil), [true])
    }
}
