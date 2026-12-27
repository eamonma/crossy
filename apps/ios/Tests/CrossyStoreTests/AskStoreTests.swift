// Being asked, through the store (PROTOCOL.md section 12h; design/solve/ASKING.md A14, A15). A pure fan-out:
// no snapshot carries an ask, so the store holds none and says only that a `welcome` has landed.

import CrossyProtocol
import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class AskStoreTests: XCTestCase {
    private func person(_ id: String, connected: Bool = true) -> Participant {
        Participant(
            userId: id, displayName: id, avatarUrl: nil, color: "#123456", role: .solver, connected: connected)
    }

    private func welcome(_ people: [Participant] = []) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1, selfIdentity: .init(userId: "me", role: .solver),
                board: Board(
                    seq: 0, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                    cells: Array(repeating: Cell(v: nil, by: nil), count: 20), participants: people,
                    cursors: [], recentCommandIds: [], stats: nil)))
    }

    func test_anAskIsHandedOn_andNothingElseMoves_A14() {
        let store = GameStore()
        store.receive(welcome([person("leon")]))
        var asked: [AskedNotice] = []
        store.onAsked = { asked.append($0) }
        let notice = AskedNotice(
            by: "leon", clue: ClueName(number: 36, direction: .down), askedAt: "2026-12-27T20:00:00.000Z")
        store.receive(.asked(notice))
        XCTAssertEqual(asked, [notice])
        XCTAssertEqual(store.seq, 0)
        XCTAssertTrue(store.cursors.isEmpty)
        XCTAssertEqual(store.outbox, [])
    }

    func test_everyWelcomeIsCounted_soTheAsksAreReadAgain_A15() {
        let store = GameStore()
        XCTAssertEqual(store.welcomes, 0)
        store.receive(welcome())
        store.receive(welcome())
        XCTAssertEqual(store.welcomes, 2)
    }

    func test_whoLeftLast_isFirst_andNobodyWhoIsBack_A8() {
        let store = GameStore()
        store.receive(welcome([person("a"), person("b"), person("c")]))
        for id in ["a", "b", "c", "a"] { store.receive(.playerDisconnected(.init(userId: id))) }
        XCTAssertEqual(store.departed, ["a", "c", "b"])
        store.receive(
            .playerConnected(
                .init(userId: "c", displayName: "c", avatarUrl: nil, color: "#123456", role: .solver)))
        XCTAssertEqual(store.departed, ["a", "b"])
    }
}
