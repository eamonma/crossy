import XCTest

import CrossyEngine
import CrossyStore

@testable import CrossyUI

// The hardware keyboard's actions on the selection model (design/solve/ACCESSIBILITY.md
// A8): the rules the vectors do not reach. An arrow across the axis toggles in place
// (root DESIGN.md section 5, the web's arrow()), a terminal room stays explorable while
// it refuses mutation (the web's frozen rule), a rebus entry opens, grows and is
// written from the keyboard (design/solve/REBUS.md R3, R11 to R13), and the
// room's own surfaces (the fan, the clue list) are the room's to close, not the model's.

@MainActor
final class HardwareKeyModelTests: XCTestCase {
    /// The vector 5x4: blocks at 2, 6, 13.
    private let puzzle = GridPuzzle(rows: 4, cols: 5, blocks: [2, 6, 13])

    @MainActor
    private final class Harness {
        var values: [Int: String] = [:]
        var frozen = false
        var places: [(cell: Int, value: String, pencil: Bool)] = []
        var clears: [Int] = []
        var model: SelectionModel!

        init(puzzle: GridPuzzle) {
            model = SelectionModel(
                puzzle: puzzle,
                renderValue: { [weak self] in self?.values[$0] },
                isFrozen: { [weak self] in self?.frozen ?? false },
                sendPlace: { [weak self] cell, value, pencil, _ in
                    self?.places.append((cell, value, pencil))
                    self?.values[cell] = value
                },
                sendClear: { [weak self] cell in
                    self?.clears.append(cell)
                    self?.values[cell] = nil
                })
        }

        @discardableResult
        func key(_ key: HardwareKey, shift: Bool = false) -> Bool {
            let context = HardwareKeyContext(
                rebusOpen: model.isRebusActive, canCompose: !frozen)
            guard
                let action = HardwareKeyMap.action(
                    for: HardwareKeyPress(
                        key: key, shift: shift, command: false, control: false, option: false),
                    in: context)
            else { return false }
            return model.perform(action)
        }
    }

    // MARK: - Arrows

    func test_arrowAcrossTheAxis_togglesInPlace_neverMoves_design5() {
        let h = Harness(puzzle: puzzle)
        h.model.jump(to: GridSelection(cell: 7, isAcross: true))
        h.key(.downArrow)
        XCTAssertEqual(h.model.selection, GridSelection(cell: 7, isAcross: false))
        h.key(.leftArrow)
        XCTAssertEqual(h.model.selection, GridSelection(cell: 7, isAcross: true))
        XCTAssertTrue(h.places.isEmpty && h.clears.isEmpty)
    }

    func test_arrowAlongTheAxis_matchesTheEngineAdvance_everyCellBothHeadings() {
        let grid = Grid(cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks)
        for cell in 0..<puzzle.cellCount where !puzzle.blocks.contains(cell) {
            for (key, direction, toward) in [
                (HardwareKey.rightArrow, Direction.across, Toward.forward),
                (.leftArrow, .across, .backward),
                (.downArrow, .down, .forward),
                (.upArrow, .down, .backward),
            ] {
                let h = Harness(puzzle: puzzle)
                h.model.jump(to: GridSelection(cell: cell, isAcross: direction == .across))
                h.key(key)
                XCTAssertEqual(
                    h.model.selection.cell, getNextCell(grid, direction, cell, toward),
                    "\(key) from \(cell)")
            }
        }
    }

    // MARK: - Space

    func test_space_clearsAFilledSquareAndAdvancesWithinTheWord_spaceClearAdvance() {
        let h = Harness(puzzle: puzzle)
        h.values = [0: "A", 1: "B"]
        h.key(.space)
        XCTAssertEqual(h.clears, [0])
        XCTAssertEqual(h.model.selection, GridSelection(cell: 1, isAcross: true))
        h.key(.space)
        XCTAssertEqual(h.clears, [0, 1])
        XCTAssertEqual(h.model.selection, GridSelection(cell: 1, isAcross: true), "clamps")
    }

    // MARK: - Pencil (D33)

    func test_period_togglesPencil_andShiftInvertsOneLetter_D33() {
        let h = Harness(puzzle: puzzle)
        XCTAssertTrue(h.key(.character(".")))
        XCTAssertTrue(h.model.isPencilOn)
        h.key(.character("a"))
        h.key(.character("B"), shift: true)
        h.model.jump(to: GridSelection(cell: 3, isAcross: true))
        XCTAssertTrue(h.key(.character(".")))
        XCTAssertFalse(h.model.isPencilOn)
        h.key(.character("c"))
        h.key(.character("D"), shift: true)
        XCTAssertEqual(h.places.map(\.value), ["A", "B", "C", "D"])
        XCTAssertEqual(h.places.map(\.pencil), [true, false, false, true])
    }

    // MARK: - A terminal room: navigation live, mutation frozen (INV-4 scope)

    func test_frozenRoom_refusesLettersSpaceAndBackspace_butArrowsAndTabMove() {
        let h = Harness(puzzle: puzzle)
        h.values = [0: "A"]
        h.frozen = true
        XCTAssertTrue(h.key(.character("a")), "handled, so the system does not take it")
        XCTAssertTrue(h.key(.space))
        XCTAssertTrue(h.key(.backspace))
        XCTAssertTrue(h.places.isEmpty)
        XCTAssertTrue(h.clears.isEmpty)
        XCTAssertEqual(h.model.selection, GridSelection(cell: 0, isAcross: true))

        h.key(.rightArrow)
        XCTAssertEqual(h.model.selection.cell, 1)
        h.key(.tab)
        XCTAssertNotEqual(h.model.selection.cell, 1, "Tab still moves by word")
    }

    // MARK: - A rebus entry from the keyboard (design/solve/REBUS.md R3, R11 to R13)

    func test_R3_escapeOpensAnEntry_lettersAndDigitsGrowIt_returnWritesAndStepsOn_R12() {
        let h = Harness(puzzle: puzzle)
        XCTAssertTrue(h.key(.escape))
        XCTAssertTrue(h.model.isRebusActive)
        h.key(.character("h"))
        h.key(.character("e"))
        h.key(.character("2"))
        XCTAssertEqual(h.model.rebus?.letters, "HE2")
        h.key(.backspace)
        XCTAssertEqual(h.model.rebus?.letters, "HE")
        h.key(.returnKey)
        XCTAssertFalse(h.model.isRebusActive)
        XCTAssertEqual(h.places.map(\.value), ["HE"])
        XCTAssertEqual(h.places.map(\.cell), [0])
        XCTAssertEqual(h.model.selection, GridSelection(cell: 1, isAcross: true))
    }

    func test_R12_escapeWritesTheEntryAndStepsOn_inInkOrPencil() {
        for pencil in [false, true] {
            let h = Harness(puzzle: puzzle)
            h.values[0] = "HEART"
            if pencil { h.key(.character(".")) }
            XCTAssertTrue(h.key(.insert))
            h.key(.character("s"))
            h.key(.character("p"))
            XCTAssertTrue(h.key(.escape))
            XCTAssertFalse(h.model.isRebusActive)
            XCTAssertEqual(h.places.map(\.value), ["SP"])
            XCTAssertEqual(h.places.map(\.cell), [0])
            XCTAssertEqual(h.places.map(\.pencil), [pencil])
            XCTAssertEqual(h.model.selection, GridSelection(cell: 1, isAcross: true))
            XCTAssertEqual(h.model.rebusWrites, 1)
        }
    }

    func test_R14_escapeOnAnUnchangedOrEmptiedEntryWritesNothing_theCursorInPlace() {
        for emptied in [false, true] {
            let h = Harness(puzzle: puzzle)
            h.values[0] = "HEART"
            h.key(.escape)
            if emptied { h.key(.backspace) }
            XCTAssertTrue(h.key(.escape))
            XCTAssertFalse(h.model.isRebusActive)
            XCTAssertTrue(h.places.isEmpty)
            XCTAssertTrue(h.clears.isEmpty)
            XCTAssertEqual(h.values[0], "HEART")
            XCTAssertEqual(h.model.selection, GridSelection(cell: 0, isAcross: true))
        }
    }

    func test_R17_escapeInAFrozenRoomClosesTheEntryWritingNothing() {
        let h = Harness(puzzle: puzzle)
        h.key(.escape)
        h.key(.character("a"))
        h.frozen = true
        XCTAssertTrue(h.key(.escape))
        XCTAssertFalse(h.model.isRebusActive)
        XCTAssertTrue(h.places.isEmpty)
    }

    func test_R3_escapeOnAnUntouchedEntrySendsNothing_R16() {
        let h = Harness(puzzle: puzzle)
        h.key(.escape)
        h.key(.escape)
        XCTAssertFalse(h.model.isRebusActive)
        XCTAssertTrue(h.places.isEmpty)
        XCTAssertEqual(h.model.selection, GridSelection(cell: 0, isAcross: true))
    }

    func test_R13_anArrowWritesTheEntryThenMoves_spaceIsHeld_R11() {
        let h = Harness(puzzle: puzzle)
        h.key(.escape)
        h.key(.character("a"))
        XCTAssertTrue(h.key(.space), "Space is held, not passed to the system")
        XCTAssertEqual(h.model.rebus?.letters, "A")
        h.key(.character("b"))
        h.key(.rightArrow)
        XCTAssertFalse(h.model.isRebusActive)
        XCTAssertEqual(h.places.map(\.value), ["AB"])
        XCTAssertEqual(h.model.selection, GridSelection(cell: 1, isAcross: true))
    }

    func test_R13_tabWritesTheEntryThenMovesByWord() {
        let h = Harness(puzzle: puzzle)
        h.key(.escape)
        h.key(.character("a"))
        h.key(.character("b"))
        h.key(.tab)
        XCTAssertEqual(h.places.map(\.cell), [0])
        XCTAssertNotEqual(h.model.selection.cell, 0)
    }

    func test_R11_periodFlipsTheEntrysPencil_shiftDoesNot_D33() {
        let h = Harness(puzzle: puzzle)
        h.key(.escape)
        h.key(.character("A"), shift: true)
        h.key(.character("."))
        h.key(.character("b"))
        h.key(.returnKey)
        XCTAssertEqual(h.places.map(\.value), ["AB"])
        XCTAssertEqual(h.places.map(\.pencil), [true])
    }

    // MARK: - A held Delete (17.6's step)

    func test_heldDelete_stopsAtTheWordsStart_evenWithTheCrossingPrefOn_17_6() {
        // The 1x7 strip, block at 3: words 0-2 and 4-6.
        let strip = GridPuzzle(rows: 1, cols: 7, blocks: [3])
        var filled: Set<Int> = [0, 1, 2, 4, 5]
        var clears: [Int] = []
        let model = SelectionModel(
            puzzle: strip,
            renderValue: { filled.contains($0) ? "X" : nil },
            isFrozen: { false },
            sendPlace: { cell, _, _, _ in filled.insert(cell) },
            sendClear: { cell in
                clears.append(cell)
                filled.remove(cell)
            },
            navigationPrefs: {
                BoardNavigation.NavigationPrefs(
                    skipFilledInWord: true, endOfWord: .firstBlank,
                    backspaceIntoPreviousWord: true)
            })
        model.jump(to: GridSelection(cell: 6, isAcross: true))
        let held = HardwareKeyMap.action(
            for: HardwareKeyPress(
                key: .backspace, shift: false, command: false, control: false, option: false),
            in: HardwareKeyContext(), held: true)
        XCTAssertEqual(held, .heldBackspace)
        // Each step clears back toward the word's start; the step that would cross reports
        // false, which ends the repeat.
        var steps = 0
        while let held, model.perform(held), steps < 10 { steps += 1 }
        XCTAssertEqual(clears, [5, 4])
        XCTAssertEqual(model.selection, GridSelection(cell: 4, isAcross: true))
        XCTAssertEqual(filled, [0, 1, 2], "the previous word is untouched")
    }

    func test_R15_heldDeleteTrimsTheEntry_andStopsAtEmpty_neverClosingIt() {
        let h = Harness(puzzle: puzzle)
        h.model.press(.rebus)
        h.key(.character("a"))
        XCTAssertTrue(h.model.perform(.heldBackspace))
        XCTAssertEqual(h.model.rebus?.letters, "")
        XCTAssertFalse(h.model.perform(.heldBackspace), "empty: the repeat ends")
        XCTAssertTrue(h.model.isRebusActive)
    }

    // MARK: - The room's surfaces are the room's

    func test_panelActions_areNotTheModels_theRoomClosesItsOwnSurfaces() {
        let h = Harness(puzzle: puzzle)
        XCTAssertFalse(h.model.perform(.closeFan))
        XCTAssertFalse(h.model.perform(.closeClueList))
    }
}
