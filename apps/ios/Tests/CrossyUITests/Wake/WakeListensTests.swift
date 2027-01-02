// What Crosstopher hears of a room, with no screen (CrosstopherInRoom.swift).

import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class WakeListensTests: XCTestCase {
    private let store = GameStore()
    private let wake = FinishWakeModel()
    /// Five by three, with one black square at the end of the first row.
    private let puzzle = GridPuzzle(rows: 3, cols: 5, blocks: [4])

    override func setUp() async throws {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: .host),
                    board: Board(
                        seq: 1, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                        cells: (0..<15).map { _ in Cell(v: nil, by: nil) }, participants: [], cursors: [],
                        recentCommandIds: [], stats: nil))))
    }

    private func lands(_ cells: [Int]) {
        for cell in cells {
            store.receive(
                .cellSet(CellSetMessage(seq: store.seq + 1, cell: cell, value: "A", by: "ana", commandId: "\(cell)", at: "")))
        }
    }

    private func board(_ puzzle: GridPuzzle? = nil, isStill: Bool = false, hasPage: Bool = false) -> WakeBoard {
        WakeBoard(puzzle: puzzle ?? self.puzzle, game: nil, isStill: isStill, hasPage: hasPage)
    }

    func testLettersThatLand_bringTheGlance_onTheBoardTheRoomHasNow() {
        wake.listen(to: store, on: board(GridPuzzle(rows: 1, cols: 1, blocks: [])))
        wake.listen(to: store, on: board())
        lands([0, 1, 2, 3, 5, 6, 7, 8, 9])
        XCTAssertEqual(wake.glance?.word.cells, [5, 6, 7, 8, 9])
    }

    func testLessMotionIsReadAsItIsNow() {
        wake.listen(to: store, on: board())
        wake.listen(to: store, on: board(isStill: true))
        lands([0, 1, 2, 3, 5, 6, 7, 8, 9])
        XCTAssertNil(wake.glance)
    }

    func testTheSquareThatFinishedIt_isTheStores_andASnapshotNamesNone_INV3() {
        wake.listen(to: store, on: board())
        lands([3])
        store.receive(
            .gameCompleted(
                GameCompletedMessage(
                    seq: store.seq + 1, at: "",
                    stats: Stats(solveTimeSeconds: 1, totalEvents: 1, participantCount: 1, checkCount: 0))))
        wake.finished(by: store.finalCell, on: board())
        XCTAssertEqual(wake.wake?.cell, 3)
        let missed = FinishWakeModel()
        missed.finished(by: GameStore().finalCell, on: board())
        XCTAssertNil(missed.shown)
    }

    // MARK: Whose board he is on

    func testAGlanceIsTheRoomsBoards_andAFinishThePagesWhereThereIsOne_neverBoth() {
        wake.listen(to: store, on: board(hasPage: true))
        lands([0, 1, 2, 3, 5, 6, 7, 8, 9])
        XCTAssertEqual(wake.onTheBoard?.kind, .milestone)
        XCTAssertNil(wake.onThePage)
        wake.finished(by: 3, on: board(hasPage: true))
        XCTAssertEqual(wake.onThePage?.block, 4)
        XCTAssertNil(wake.onTheBoard)

        let alone = FinishWakeModel()
        alone.finished(by: 3, on: board())
        XCTAssertEqual(alone.onTheBoard?.block, 4)
        XCTAssertNil(alone.onThePage)
        XCTAssertNil(alone.square(at: alone.startedAt! + 2), "the page has none to leave alone")
    }

    /// From when he lifts out of it until he settles into it again.
    func testHisSquareIsHisOwnWhileHeIsUp() throws {
        wake.finished(by: 3, on: board(hasPage: true))
        let from = try XCTUnwrap(wake.startedAt)
        XCTAssertNil(wake.square(at: from))
        for since in [0.06, 1, 7.2, 7.6] { XCTAssertEqual(wake.square(at: from + since), 4, "\(since)") }
        XCTAssertNil(wake.square(at: from + 7.66))
    }

    func testABoardWithNoBlackSquareKeepsNoneOfThem() {
        let open = FinishWakeModel()
        open.finished(by: 3, on: board(GridPuzzle(rows: 3, cols: 5, blocks: []), hasPage: true))
        XCTAssertNil(open.onThePage)
        XCTAssertNil(open.square(at: Date.now.timeIntervalSinceReferenceDate + 1))
    }
}
