// The room's playback is not the store's (PROTOCOL.md §9a, §12b): CrossySession routes the
// `playback` and `screens` frames to the party's link before the store sees them, and nothing in
// the solve path learns about playback. A frame that reaches the store anyway changes nothing:
// no state, no outbox, no seq gap.

import CrossyProtocol
import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class PlaybackFramesTests: XCTestCase {
    private func welcome() -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: "me", role: .solver),
                board: Board(
                    seq: 4, status: .completed, firstFillAt: nil, completedAt: "2026-07-07T19:40:03Z",
                    abandonedAt: nil, cells: Array(repeating: Cell(v: nil, by: nil), count: 4),
                    participants: [], cursors: [], recentCommandIds: [], stats: nil)))
    }

    func test_playbackAndScreensFrames_changeNoStoreState_PROTOCOL9a() {
        let store = GameStore()
        store.receive(welcome())
        let seq = store.seq
        let sync = store.sync
        let status = store.status
        let outbox = store.outbox

        store.receive(
            .playback(
                PlaybackNotice(
                    rev: 9, touchRev: 9, fp: "12-0a1b2c3d", row: 3, state: .playing, by: "u2",
                    via: .press, nonce: "n1")))
        store.receive(.screens(ScreensMessage(count: 2)))

        XCTAssertEqual(store.seq, seq, "a playback notice carries rev, never seq (§6)")
        XCTAssertEqual(store.sync, sync, "a jump in rev is no gap and asks no requestSync (§9a)")
        XCTAssertEqual(store.status, status)
        XCTAssertEqual(store.outbox, outbox)
    }
}
