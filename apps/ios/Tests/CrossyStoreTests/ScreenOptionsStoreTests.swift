// The room's screen options in the store (PROTOCOL.md §4, §9b): what the room's TV shows on demand.
// A snapshot replaces them from `board.screenOptions` (absent reads as both off), a notice replaces
// them as it arrives, and a member's flip shows at once and is sent; the next notice or snapshot is
// the room's answer and wins. The twin of apps/web/src/store/screenOptions.store.test.ts.

import CrossyProtocol
import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class ScreenOptionsStoreTests: XCTestCase {
    private func welcome(
        status: GameStatus = .ongoing, screenOptions: BoardScreenOptions = .off
    ) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: "u1", role: .solver),
                board: Board(
                    seq: 0, status: status, firstFillAt: nil,
                    completedAt: status == .completed ? "2026-07-07T19:40:03Z" : nil,
                    abandonedAt: nil, cells: Array(repeating: Cell(v: nil, by: nil), count: 4),
                    participants: [], cursors: [], recentCommandIds: [], stats: nil,
                    screenOptions: screenOptions)))
    }

    func test_bothOff_beforeAnySnapshot_andWhenASnapshotOmitsThem_section9b() {
        let store = GameStore()
        XCTAssertEqual(store.screenOptions, .off)
        store.receive(welcome())
        XCTAssertEqual(store.screenOptions, .off)
    }

    func test_aSnapshotReplacesThem_theInviteCodeWithThem_section4() {
        let store = GameStore()
        let on = BoardScreenOptions(openClues: true, joinCode: true, inviteCode: "QX7RM2KD")
        store.receive(welcome(screenOptions: on))
        XCTAssertEqual(store.screenOptions, on)
        store.receive(.sync(SyncMessage(board: Board(
            seq: 0, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
            cells: [], participants: [], cursors: [], recentCommandIds: [], stats: nil))))
        XCTAssertEqual(store.screenOptions, .off, "a later snapshot without them is both off")
    }

    func test_aNoticeReplacesThemAsItArrives_section9b() {
        let store = GameStore()
        store.receive(welcome())
        store.receive(.screenOptions(ScreenOptionsNotice(openClues: true, joinCode: false)))
        XCTAssertEqual(store.screenOptions, BoardScreenOptions(openClues: true, joinCode: false))
        XCTAssertEqual(store.seq, 0, "never sequenced")
    }

    func test_aFlipShowsAtOnce_sendsOnlyItsFlag_andTheRoomsAnswerWins_section9b() {
        let store = GameStore()
        store.receive(welcome())
        store.setScreenOptions(joinCode: true)
        XCTAssertEqual(store.outbox.last, .setScreenOptions(SetScreenOptionsMessage(joinCode: true)))
        XCTAssertTrue(store.screenOptions.joinCode)
        XCTAssertFalse(store.screenOptions.openClues)
        // Someone else turned the join code off before this flip landed: the notice wins.
        store.receive(.screenOptions(ScreenOptionsNotice(openClues: false, joinCode: false)))
        XCTAssertFalse(store.screenOptions.joinCode)
    }

    func test_turningTheJoinCodeOff_dropsTheInviteCode_section9b() {
        let store = GameStore()
        store.receive(welcome(screenOptions: BoardScreenOptions(
            openClues: false, joinCode: true, inviteCode: "QX7RM2KD")))
        store.setScreenOptions(openClues: true)
        XCTAssertEqual(store.screenOptions.inviteCode, "QX7RM2KD", "the code stays while the join code does")
        store.setScreenOptions(joinCode: false)
        XCTAssertNil(store.screenOptions.inviteCode)
    }

    func test_refusedBeforeTheFirstSnapshot_andOutsideAnOngoingGame_section9b() {
        let store = GameStore()
        store.setScreenOptions(openClues: true)
        XCTAssertEqual(store.outbox, [])
        store.receive(welcome(status: .completed))
        store.setScreenOptions(openClues: true)
        XCTAssertEqual(store.outbox, [])
        XCTAssertFalse(store.screenOptions.openClues)
    }

    func test_aFlipWithNeitherFlag_sendsNothing() {
        let store = GameStore()
        store.receive(welcome())
        store.setScreenOptions()
        XCTAssertEqual(store.outbox, [])
    }
}
