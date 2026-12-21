// The frame is the renderer's whole world: a snapshot of the store's render surface
// and nothing else (INV-10: sequenced state painted with the overlay, via
// GameStore.renderValue; the renderer computes no gameplay). The store here is a
// real GameStore fed through its real inbound path, so the pin covers the exact
// composite the view will draw, overlay entries included.

import CoreGraphics
import CrossyDesign
import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class GridFrameTests: XCTestCase {
    private let mini = GridPuzzle(rows: 5, cols: 5, blocks: [4, 20])

    /// A live store: 5x5 board, one sequenced letter, one teammate cursor, self "ana".
    private func liveStore() -> GameStore {
        let store = GameStore()
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 25)
        cells[0] = Cell(v: "S", by: "ana")
        cells[6] = Cell(v: "A", by: "bee")
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1,
                    selfIdentity: .init(userId: "ana", role: .solver),
                    board: Board(
                        seq: 3, status: .ongoing,
                        firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: cells,
                        participants: [
                            Participant(
                                userId: "ana", displayName: "Ana", color: "#7F77DD",
                                role: .host, connected: true),
                            Participant(
                                userId: "bee", displayName: "Bee", color: "#2B9C8F",
                                role: .solver, connected: true),
                        ],
                        cursors: [Cursor(userId: "bee", cell: 12, direction: .down)],
                        recentCommandIds: [], stats: nil))))
        return store
    }

    // design/solve/REBUS.md R7 and R10: while an entry is open its square previews the entry
    // in the mode it will be written in, and wears a ring; the store is untouched, so a friend's
    // letters elsewhere keep arriving and nothing of the entry reaches the wire.
    func test_R7_theComposingSquarePreviewsTheEntry_inItsMode_theStoreUntouched_INV10() {
        let store = liveStore()
        let frame = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        var entry = RebusEntry.open(cell: 0, value: "S").kept()
        for character in "TAR" {
            if case .grew(let next) = entry.typing(character) { entry = next }
        }
        let shown = frame.composing(entry, pencil: true)
        XCTAssertEqual(shown.values[0], "STAR")
        XCTAssertTrue(shown.pencil.contains(0))
        XCTAssertEqual(shown.composing, 0)
        XCTAssertEqual(shown.values[6], "A", "the rest of the board is the store's")
        XCTAssertEqual(store.renderValue(0), "S")
        XCTAssertNil(frame.composing)

        let emptied = frame.composing(RebusEntry.open(cell: 0, value: "S").backspace()!, pencil: false)
        XCTAssertNil(emptied.values[0], "an emptied entry shows an empty square")
        XCTAssertFalse(emptied.pencil.contains(0))
    }

    // INV-10: the frame's values are exactly the store's rendered composite for
    // every cell, pending overlay entries winning over sequenced state.
    func test_frameValuesEqualTheStoreComposite_overlayIncluded_INV10() {
        let store = liveStore()
        store.placeLetter(cell: 1, value: "o")  // optimistic, normalized to "O"
        let frame = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        for cell in 0..<mini.cellCount {
            XCTAssertEqual(frame.values[cell], store.renderValue(cell), "cell \(cell)")
        }
        XCTAssertEqual(frame.values[1], "O")
        XCTAssertEqual(frame.values[0], "S")
        XCTAssertNil(frame.values[2])
    }

    // MARK: - Pencil (D33)

    // The frame's pencil set is the store's rendered pencil composite: a pending pencil
    // letter is pencil before its echo, and a sequenced p cell stays pencil.
    func test_framePencilEqualsTheStoreComposite_overlayIncluded_D33() {
        let store = liveStore()
        store.placeLetter(cell: 1, value: "o", pencil: true)
        store.placeLetter(cell: 2, value: "x")
        let frame = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        XCTAssertEqual(frame.pencil, [1])
        for cell in 0..<mini.cellCount {
            XCTAssertEqual(frame.pencil.contains(cell), store.renderPencil(cell), "cell \(cell)")
        }
    }

    // A solved board looks solved: every letter renders ink, whatever its flag (the
    // board keeps p; PROTOCOL.md §10's non-normative guidance).
    func test_aCompletedBoardRendersEveryLetterInk_D33() {
        let store = GameStore()
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 25)
        cells[0] = Cell(v: "S", by: "ana", p: true)
        let board = { (status: GameStatus) in
            Board(
                seq: 3, status: status, firstFillAt: nil,
                completedAt: status == .completed ? "2026-12-15T00:00:00Z" : nil,
                abandonedAt: nil, cells: cells, participants: [], cursors: [],
                recentCommandIds: [], stats: nil)
        }
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "ana", role: .solver),
                    board: board(.ongoing))))
        XCTAssertEqual(
            GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio).pencil, [0])
        store.receive(.sync(SyncMessage(board: board(.completed))))
        XCTAssertTrue(
            GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio).pencil.isEmpty)
    }

    func test_pencilModeIsCarriedForTheCursorsUnderline_andOffByDefault_D33() {
        let store = liveStore()
        XCTAssertFalse(
            GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio).pencilOn)
        XCTAssertTrue(
            GridFrame(
                store: store, puzzle: mini, selection: nil, ground: .studio, pencilOn: true
            ).pencilOn)
    }

    func test_framePresenceComesFromTheStoreCursors() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini, selection: nil, ground: .studio)
        XCTAssertEqual(frame.presence.keys.sorted(), [12])
        XCTAssertEqual(frame.presence[12]?.first?.userId, "bee")
        XCTAssertEqual(frame.presence[12]?.first?.isAcross, false)
    }

    func test_activeWordFollowsTheSelectionAxis() {
        let store = liveStore()
        let across = GridFrame(
            store: store, puzzle: mini,
            selection: GridSelection(cell: 6, isAcross: true), ground: .studio)
        XCTAssertEqual(across.activeWord, [5, 6, 7, 8, 9])
        let down = GridFrame(
            store: store, puzzle: mini,
            selection: GridSelection(cell: 6, isAcross: false), ground: .studio)
        XCTAssertEqual(down.activeWord, [1, 6, 11, 16, 21])
    }

    // Background precedence through the frame (root DESIGN.md §10): the current
    // cell beats its own word, the word beats a teammate underneath it.
    func test_fillResolvesThePinnedPrecedence_rootDesignSection10() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini,
            selection: GridSelection(cell: 10, isAcross: false), ground: .studio)
        XCTAssertEqual(frame.fill(4), .block)
        XCTAssertEqual(frame.fill(10), .current)
        XCTAssertEqual(frame.fill(15), .activeWord)
        XCTAssertEqual(frame.fill(12), .teammate)
        XCTAssertEqual(frame.fill(24), .base)
    }

    // The cross-reference set threads through the frame: a cell in it, not otherwise
    // claimed by a higher level, resolves to .crossReference, and the active word
    // still outranks a bare teammate below it. The set defaults empty, so the
    // convenience init and every existing call site keep resolving as before.
    func test_crossReferenceSetResolvesBelowCheckAndAboveActiveWord() {
        let frame = GridFrame(
            puzzle: mini,
            values: [:],
            selection: GridSelection(cell: 10, isAcross: false),
            cursors: [],
            participants: [],
            selfUserId: "ana",
            ground: .studio,
            crossReference: [7, 10, 15])
        // Cell 10 is current: current outranks a cross-reference on the same cell.
        XCTAssertEqual(frame.fill(10), .current)
        // Cell 15 is in the active word (down through 10) AND cross-referenced:
        // cross-reference outranks the active word.
        XCTAssertEqual(frame.fill(15), .crossReference)
        // Cell 7 is cross-referenced and nothing higher claims it.
        XCTAssertEqual(frame.fill(7), .crossReference)
        // Cell 8 is neither: base.
        XCTAssertEqual(frame.fill(8), .base)
    }

    func test_crossReferenceDefaultsEmpty_soExistingFramesNeverTint() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini,
            selection: GridSelection(cell: 10, isAcross: false), ground: .studio)
        for cell in 0..<mini.cellCount {
            XCTAssertNotEqual(frame.fill(cell), .crossReference, "cell \(cell)")
        }
    }

    // The standing room-check marks paint the check fill through the frame
    // (PROTOCOL.md §10, D27): fed from the store's live puzzleChecked, they
    // resolve at the pinned check level for every member.
    func test_checkedCellsPaintTheCheckFill_PROTOCOL10() {
        let store = liveStore()
        store.receive(
            .puzzleChecked(
                PuzzleCheckedMessage(
                    seq: 4, wrongCells: [0, 6], checkCount: 1,
                    commandId: "c-check", at: "2026-07-16T00:00:00Z")))
        let frame = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        XCTAssertEqual(frame.fill(0), .check)
        XCTAssertEqual(frame.fill(6), .check)
        XCTAssertEqual(frame.fill(2), .base)
    }

    // The overlay-suppression rule, quoted (PROTOCOL.md §10): a cell with a
    // pending optimistic overlay entry renders the overlay, not the mark. The
    // suppression is display-only, so a rejected entry lets the mark repaint —
    // the store's marks were never cleared.
    func test_pendingOverlaySuppressesTheMarkAndRejectionRepaintsIt_PROTOCOL10() {
        let store = liveStore()
        store.receive(
            .puzzleChecked(
                PuzzleCheckedMessage(
                    seq: 4, wrongCells: [0], checkCount: 1,
                    commandId: "c-check", at: "2026-07-16T00:00:00Z")))
        store.placeLetter(cell: 0, value: "Z", commandId: "c-pending")
        let masked = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        XCTAssertNotEqual(masked.fill(0), .check, "the overlay renders, not the mark")
        XCTAssertEqual(masked.values[0], "Z", "the pending value is what paints")
        // The server rejects the pending write: the entry clears, the mark stands.
        store.receive(
            .error(
                ErrorMessage(
                    code: .rateLimited, message: "slow down", fatal: false,
                    commandId: "c-pending")))
        let repainted = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        XCTAssertEqual(repainted.fill(0), .check)
    }

    // The pure seam the projection uses: marks minus overlay-claimed cells,
    // nothing else (PROTOCOL.md §10; design R6).
    func test_visibleCheckMarksSubtractsOverlayCells_PROTOCOL10() {
        XCTAssertEqual(
            GridFrame.visibleCheckMarks([1, 2, 3], overlayCells: [2, 9]), [1, 3])
        XCTAssertEqual(GridFrame.visibleCheckMarks([], overlayCells: [2]), [])
        XCTAssertEqual(GridFrame.visibleCheckMarks([4], overlayCells: []), [4])
    }

    // The local cursor and active word render in the local player's color, slotted
    // from the wire color string (the server's string is authoritative).
    func test_cursorTintIsTheLocalPlayersRosterColor() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini, selection: nil, ground: .studio)
        let expected = IdentityRoster.color(forWireColor: "#7F77DD")!.lightGround
        XCTAssertEqual(frame.cursorTint, expected)
    }

    // A friend's cursor carries its direction on the wire (PROTOCOL.md §8 cursor), so
    // their word is drawable: the run through their cell on their axis, in their
    // color, outlined only (owner direction 2026-12-05: yours is filled, theirs is
    // outlined).
    func test_teammateWordFollowsTheirCursorAxis_inTheirColor() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini,
            selection: GridSelection(cell: 6, isAcross: true), ground: .observatory)
        XCTAssertEqual(frame.teammateWords.count, 1)
        XCTAssertEqual(frame.teammateWords.first?.cells, [2, 7, 12, 17, 22])
        XCTAssertEqual(frame.teammateWords.first?.cursor, 12)
        XCTAssertEqual(
            frame.teammateWords.first?.color,
            IdentityRoster.color(forWireColor: "#2B9C8F")!.darkGround)
    }

    // The same exclusions as the presence marks: never your own cursor, never a
    // spectator's.
    func test_teammateWordsExcludeSelfAndSpectators_rootDesignSection15() {
        let frame = GridFrame(
            puzzle: mini,
            values: [:],
            selection: nil,
            cursors: [
                .init(userId: "ana", cell: 0, isAcross: true),
                .init(userId: "eve", cell: 12, isAcross: true),
                .init(userId: "bee", cell: 13, isAcross: false),
            ],
            participants: [
                .init(userId: "ana", displayName: "Ana", color: "#7F77DD", isSpectator: false),
                .init(userId: "eve", displayName: "Eve", color: "#2B9C8F", isSpectator: true),
                .init(userId: "bee", displayName: "Bee", color: "#2B9C8F", isSpectator: false),
            ],
            selfUserId: "ana",
            ground: .studio)
        XCTAssertEqual(frame.teammateWords.map(\.cursor), [13])
        XCTAssertEqual(frame.teammateWords.first?.cells, [3, 8, 13, 18, 23])
    }

    // ID-1: the cursor is color in motion; muting the switch drops the tint to ink
    // while the presence pucks (at-rest markers) keep their color.
    func test_cursorTintFallsBackToInkWhenColorInMotionIsMuted_ID1() {
        let store = liveStore()
        let frame = GridFrame(
            puzzle: mini,
            values: [:],
            selection: nil,
            cursors: [.init(userId: "bee", cell: 12, isAcross: false)],
            participants: store.participants.map {
                GridPresence.ParticipantInput(
                    userId: $0.userId, displayName: $0.displayName, color: $0.color,
                    isSpectator: $0.role == .spectator)
            },
            selfUserId: "ana",
            ground: .studio,
            colorInMotionEnabled: false)
        XCTAssertEqual(frame.cursorTint, Ground.studio.ink)
        XCTAssertEqual(
            frame.presence[12]?.first?.color,
            IdentityRoster.color(forWireColor: "#2B9C8F")!.lightGround)
    }

    // Before any welcome names us, the tint is the deterministic mock default
    // (violet, apps/ios/DESIGN.md §3); with an identity but no roster entry it is
    // the user-id hash slot.
    func test_selfIdentityFallbacks() {
        XCTAssertEqual(
            GridFrame.selfIdentity(participants: [], selfUserId: nil).name, "violet")
        XCTAssertEqual(
            GridFrame.selfIdentity(participants: [], selfUserId: "ana").name,
            IdentityRoster.color(for: "ana").name)
    }

    // Selecting a cell must not shift its own content: the glyph draw point the
    // renderer computes for a cell (CrossyGridView.drawCellContent) comes only from
    // the cell index and its value length, never from frame.fill(cell). Selecting
    // cell 6 changes its fill to .current but must leave the same cell's glyph
    // origin exactly where an unselected frame would draw it.
    func test_selectingACell_neverMovesItsOwnGlyphOrigin() {
        let store = liveStore()
        let unselected = GridFrame(store: store, puzzle: mini, selection: nil, ground: .studio)
        let selected = GridFrame(
            store: store, puzzle: mini,
            selection: GridSelection(cell: 6, isAcross: true), ground: .studio)
        XCTAssertEqual(unselected.fill(6), .base)
        XCTAssertEqual(selected.fill(6), .current)

        func glyphOrigin(_ frame: GridFrame, cell: Int) -> CGPoint {
            let value = frame.values[cell] ?? "A"
            let marks = frame.presence[cell] ?? []
            let origin = GridModule.cellOrigin(cell, cols: mini.cols)
            let lines = SquareText.lines(
                value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
                singleShift: GridModule.glyphShift(marks: marks.count, photo: false),
                narrow: !marks.isEmpty)
            return lines[0].at
        }

        XCTAssertEqual(glyphOrigin(unselected, cell: 6), glyphOrigin(selected, cell: 6))
    }

    // I3f (grid prehydration): the puzzle geometry the room paints before any
    // snapshot lands (a fresh store, still `connecting`, PROTOCOL.md §12's `GET
    // /games/{id}` puzzle.rows/cols/mask already in hand) must be the exact shape the
    // room paints once the WebSocket `welcome` hydrates cell contents. The frame is
    // constructed from one GridPuzzle instance both times, exactly as RealRoom does
    // (RoomMapping maps the REST view's geometry once and never remaps it), so this
    // pins that the two frames disagree only on `values`, never on `puzzle`, `rows`,
    // `cols`, or `cellCount`: no reflow between the empty paint and the hydrated one.
    func test_preSnapshotFrameGeometryMatchesPostSnapshotFrameGeometry() {
        let store = GameStore()
        let beforeSnapshot = GridFrame(
            store: store, puzzle: mini, selection: nil, ground: .studio)
        XCTAssertEqual(store.sync, .connecting)
        for cell in 0..<mini.cellCount {
            XCTAssertNil(beforeSnapshot.values[cell], "cell \(cell) empty before welcome")
        }

        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1,
                    selfIdentity: .init(userId: "ana", role: .solver),
                    board: Board(
                        seq: 1, status: .ongoing,
                        firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: {
                            var cells = Array(repeating: Cell(v: nil, by: nil), count: 25)
                            cells[0] = Cell(v: "S", by: "ana")
                            return cells
                        }(),
                        participants: [
                            Participant(
                                userId: "ana", displayName: "Ana", color: "#7F77DD",
                                role: .host, connected: true)
                        ],
                        cursors: [], recentCommandIds: [], stats: nil))))
        let afterSnapshot = GridFrame(
            store: store, puzzle: mini, selection: nil, ground: .studio)

        // Same instance in this test, exactly as the composition root threads one
        // mapped GridPuzzle through both the pre- and post-welcome paints.
        XCTAssertEqual(beforeSnapshot.puzzle, afterSnapshot.puzzle)
        XCTAssertEqual(beforeSnapshot.puzzle.rows, afterSnapshot.puzzle.rows)
        XCTAssertEqual(beforeSnapshot.puzzle.cols, afterSnapshot.puzzle.cols)
        XCTAssertEqual(beforeSnapshot.puzzle.cellCount, afterSnapshot.puzzle.cellCount)
        // Only the cell contents differ: the shape never moved.
        XCTAssertEqual(afterSnapshot.values[0], "S")
        XCTAssertNil(beforeSnapshot.values[0])
    }

    // INV-6: nothing solution-shaped can ride the frame into the renderer.
    func test_frameCarriesNoSolutionShapedMember_INV6() {
        let frame = GridFrame(
            store: liveStore(), puzzle: mini, selection: nil, ground: .studio)
        let labels = Mirror(reflecting: frame).children.compactMap(\.label)
        XCTAssertFalse(labels.isEmpty)
        for label in labels {
            let folded = String(
                decoding: label.utf8.map { $0 >= 0x41 && $0 <= 0x5A ? $0 + 0x20 : $0 },
                as: UTF8.self)
            XCTAssertFalse(folded.contains("solution"), "GridFrame.\(label) (INV-6)")
        }
    }
}
