// A flare never by itself (design/solve/FLARE.md F7, F13): a room with a flare showing types,
// moves and relays exactly as a room without one. The store hands the notice to the book and
// nothing else; the selection is the input layer's, and the flare has no way to reach it.

import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class FlareKeystrokeTests: XCTestCase {
    /// 0 1 # 3 4 / 5 # 7 8 9 / 10 11 12 # 14 / 15 16 17 18 19
    private let puzzle = GridPuzzle(rows: 4, cols: 5, blocks: [2, 6, 13])

    private func liveStore() -> GameStore {
        let store = GameStore(newCommandId: { "c1" })
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1,
                    selfIdentity: WelcomeMessage.SelfIdentity(userId: "me", role: .solver),
                    board: Board(
                        seq: 0, status: .ongoing, firstFillAt: nil, completedAt: nil,
                        abandonedAt: nil,
                        cells: Array(repeating: Cell(v: nil, by: nil), count: 20),
                        participants: [], cursors: [], recentCommandIds: [], stats: nil))))
        return store
    }

    func test_aKeyPressedWhileAFlareShowsTypesAsIfItWereNotThere_F13() {
        let store = liveStore()
        let selection = SelectionModel(store: store, puzzle: puzzle)
        selection.jump(to: GridSelection(cell: 15, isAcross: true))
        var book = FlareBook()
        let context = FlareContext(
            selfUserId: "me", puzzle: puzzle, clues: .empty, members: [:],
            boardOnScreen: true, ongoing: true)
        store.onFlare = { notice in
            _ = book.receive(
                userId: notice.userId, cell: notice.cell, isAcross: notice.direction == .across,
                context: context, at: 0)
        }

        store.receive(.flare(FlareNotice(userId: "bee", cell: 8, direction: .across)))
        XCTAssertNotNil(book.showing, "the flare is up")
        XCTAssertEqual(
            selection.selection, GridSelection(cell: 15, isAcross: true),
            "it moved no cursor, selection or direction (F7)")

        selection.press(.letter("A"))

        XCTAssertEqual(store.renderValue(15), "A", "the key typed where the cursor stood")
        XCTAssertEqual(selection.selection, GridSelection(cell: 16, isAcross: true))
        XCTAssertNotNil(book.showing, "and the flare stayed where it was")
        XCTAssertEqual(book.showing?.word.cells, [7, 8, 9])
    }
}
