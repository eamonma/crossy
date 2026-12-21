// The flare through the store (PROTOCOL.md §5, §9; design/solve/FLARE.md). A stateless send
// beside moveCursor and react, and a pure fan-out beside onReaction: the store holds nothing
// for a flare. A flare moves no cursor, the sender's own included (F4, F7, F13), so neither
// the send nor the notice touches `cursors`.

import CrossyProtocol
import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class FlareStoreTests: XCTestCase {
    private func board(status: GameStatus = .ongoing, cursors: [Cursor] = []) -> Board {
        Board(
            seq: 0,
            status: status,
            firstFillAt: nil,
            completedAt: nil,
            abandonedAt: nil,
            cells: Array(repeating: Cell(v: nil, by: nil), count: 20),
            participants: [],
            cursors: cursors,
            recentCommandIds: [],
            stats: nil)
    }

    private func welcome(_ board: Board, role: Role = .solver) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: "me", role: role),
                board: board))
    }

    // MARK: - The send

    func test_flareEmitsTheWireFrameAndNothingElse_F4() {
        let store = GameStore()
        store.receive(welcome(board()))

        store.flare(cell: 7, direction: .down)

        XCTAssertEqual(store.outbox, [.flare(FlareMessage(cell: 7, direction: .down))])
        XCTAssertEqual(store.overlay, [], "a flare is presence, never a mutation (§8)")
    }

    func test_flareIsRefusedBeforeTheFirstWelcome_F2() {
        let store = GameStore()
        store.flare(cell: 0, direction: .across)
        XCTAssertEqual(store.outbox, [])
    }

    func test_flareIsRefusedOutsideAnOngoingGame_F2() {
        for status in [GameStatus.completed, .abandoned] {
            let store = GameStore()
            store.receive(welcome(board(status: status)))
            store.flare(cell: 3, direction: .across)
            XCTAssertEqual(store.outbox, [], "\(status): the session would drop it")
        }
    }

    func test_flareIsRefusedForASpectator_F2() {
        let store = GameStore()
        store.receive(welcome(board(), role: .spectator))
        store.flare(cell: 3, direction: .across)
        XCTAssertEqual(store.outbox, [], "a spectator has no cursor to point at (§9)")
    }

    // MARK: - The fan-out

    func test_inboundFlareHandsTheNoticeToTheSink_F7() {
        let store = GameStore()
        var received: [FlareNotice] = []
        store.onFlare = { received.append($0) }
        store.receive(welcome(board()))

        store.receive(.flare(FlareNotice(userId: "bee", cell: 9, direction: .down)))

        XCTAssertEqual(received, [FlareNotice(userId: "bee", cell: 9, direction: .down)])
    }

    func test_aFlareMovesNoCursor_F7_F13() {
        let store = GameStore()
        store.receive(
            welcome(board(cursors: [Cursor(userId: "bee", cell: 1, direction: .across)])))
        let before = store.cursors

        store.receive(.flare(FlareNotice(userId: "bee", cell: 9, direction: .down)))
        store.flare(cell: 4, direction: .across)

        XCTAssertEqual(store.cursors, before, "neither the sender's cursor nor anyone else's moves")
        XCTAssertFalse(
            store.outbox.contains { if case .moveCursor = $0 { return true } else { return false } },
            "sending a flare sends no cursor (F4)")
    }
}
