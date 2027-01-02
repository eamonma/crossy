// The party's line (PROTOCOL.md §9a, §12b): the session routes the room's playback frames to the
// party and sends its `movePlayback`, and the store never sees a playback frame. Each connection
// attempt's transport is wrapped (`route`); a welcome or sync goes to the store and, as a
// snapshot, to the party, which resets its ordering from it (§9a, "What a client may assume" 2).

import CrossyParty
import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossySession

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class PartyLineTests: XCTestCase {
    private let room = RoomPlayback(
        rev: 7, touchRev: 5, fp: "12-0a1b2c3d", row: 3, state: .playing, by: "u2")

    private func welcome(playback: RoomPlayback?, screens: Int) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: "u1", role: .solver),
                board: Board(
                    seq: 9, status: .completed, firstFillAt: nil, completedAt: "2026-07-07T19:40:03Z",
                    abandonedAt: nil, cells: [], participants: [], cursors: [], recentCommandIds: [],
                    stats: nil, playback: playback, screens: screens)))
    }

    private func notice(rev: Int, row: Int, nonce: String = "n") -> PlaybackNotice {
        PlaybackNotice(
            rev: rev, touchRev: rev, fp: "12-0a1b2c3d", row: row, state: .paused, by: "u2",
            via: .press, nonce: nonce)
    }

    private func press(_ row: Int, _ nonce: String) -> MovePlaybackMessage {
        .touch(MovePlaybackTouch(fp: "12-0a1b2c3d", row: row, state: .paused, via: .press, nonce: nonce))
    }

    /// Everything the store's stream yields, gathered on a task of its own.
    private final class StoreSide {
        var frames: [ServerMessage] = []
    }

    private func drainStore(_ transport: any Transport, into side: StoreSide) -> Task<Void, Never> {
        Task { @MainActor in
            for await frame in transport.inbound { side.frames.append(frame) }
        }
    }

    func test_welcome_goesToTheStore_andToThePartyAsASnapshot_PROTOCOL9a() async throws {
        let line = PartyLine()
        var heard: [PartyFrame] = []
        let cancel = line.listen { heard.append($0) }
        defer { cancel() }
        let inner = ScriptedTransport()
        let routed = line.route(inner)
        let side = StoreSide()
        try await routed.connect()
        let drain = drainStore(routed, into: side)
        defer { drain.cancel() }

        let frame = welcome(playback: room, screens: 1)
        inner.deliver(frame)
        try await waitUntil("the store hears the welcome") { side.frames.count == 1 }
        try await waitUntil("the party hears the snapshot") { heard.count == 1 }
        XCTAssertEqual(side.frames, [frame])
        XCTAssertEqual(heard, [.snapshot(playback: room, screens: 1)])
    }

    func test_playbackAndScreens_goToThePartyAlone_PROTOCOL9a() async throws {
        let line = PartyLine()
        var heard: [PartyFrame] = []
        let cancel = line.listen { heard.append($0) }
        defer { cancel() }
        let inner = ScriptedTransport()
        let routed = line.route(inner)
        let side = StoreSide()
        try await routed.connect()
        let drain = drainStore(routed, into: side)
        defer { drain.cancel() }

        inner.deliver(.playback(notice(rev: 8, row: 4)))
        inner.deliver(.screens(ScreensMessage(count: 2)))
        let cursor = ServerMessage.cursor(CursorMessage(userId: "u2", cell: 1, direction: .across))
        inner.deliver(cursor)
        try await waitUntil("the store hears the cursor") { side.frames.count == 1 }
        try await waitUntil("the party hears both") { heard.count == 2 }
        XCTAssertEqual(side.frames, [cursor], "the solve path never sees a playback frame")
        XCTAssertEqual(heard, [.playback(notice(rev: 8, row: 4)), .screens(2)])
    }

    func test_aLateListener_hearsTheRoomAsLastKnown_inRevOrder_PROTOCOL9a() async throws {
        let line = PartyLine()
        let inner = ScriptedTransport()
        let routed = line.route(inner)
        try await routed.connect()
        let drain = drainStore(routed, into: StoreSide())
        defer { drain.cancel() }

        inner.deliver(welcome(playback: room, screens: 0))
        inner.deliver(.playback(notice(rev: 9, row: 6)))
        inner.deliver(.playback(notice(rev: 8, row: 5)))  // stale: discarded (§9a, ordering 1)
        inner.deliver(.screens(ScreensMessage(count: 1)))
        try await waitUntil("the line folds the four") { line.known?.screens == 1 }

        var heard: [PartyFrame] = []
        let cancel = line.listen { heard.append($0) }
        defer { cancel() }
        XCTAssertEqual(heard, [.snapshot(playback: notice(rev: 9, row: 6).playback, screens: 1)])
    }

    func test_aReconnectSnapshot_replacesTheRoom_evenAtALowerRev_PROTOCOL9a() async throws {
        let line = PartyLine()
        let first = ScriptedTransport()
        let routed = line.route(first)
        try await routed.connect()
        let drain = drainStore(routed, into: StoreSide())
        first.deliver(welcome(playback: room, screens: 1))
        try await waitUntil("the first welcome") { line.known?.playback == room }
        first.finish()
        drain.cancel()

        // The server restarted: rev starts over, and the reconnect snapshot is what resets it.
        let second = ScriptedTransport()
        let again = line.route(second)
        try await again.connect()
        let drain2 = drainStore(again, into: StoreSide())
        defer { drain2.cancel() }
        second.deliver(welcome(playback: nil, screens: 0))
        try await waitUntil("the reconnect welcome") { line.known?.playback == nil }
        XCTAssertEqual(line.known?.screens, 0)
    }

    func test_send_goesOutOnTheWelcomedSocket_inOrder_PROTOCOL9a() async throws {
        let line = PartyLine()
        let inner = ScriptedTransport()
        let routed = line.route(inner)
        try await routed.connect()
        let drain = drainStore(routed, into: StoreSide())
        defer { drain.cancel() }
        inner.deliver(welcome(playback: nil, screens: 0))
        try await waitUntil("the welcome") { line.known != nil }

        line.send(press(1, "t1"))
        line.send(press(2, "t2"))
        line.send(press(3, "t3"))
        try await waitUntil("three sends") { await inner.sentCount == 3 }
        let sent = await inner.sent
        XCTAssertEqual(
            sent, [.movePlayback(press(1, "t1")), .movePlayback(press(2, "t2")), .movePlayback(press(3, "t3"))])
    }

    func test_send_beforeTheWelcome_isLost_PROTOCOL8_PROTOCOL9a() async throws {
        // §9a, rule 4: a touch made while offline is lost; nothing is re-sent. A socket that is open
        // and not yet welcomed is no better (§8).
        let line = PartyLine()
        line.send(press(1, "t1"))
        let inner = ScriptedTransport()
        let routed = line.route(inner)
        try await routed.connect()
        let drain = drainStore(routed, into: StoreSide())
        defer { drain.cancel() }
        line.send(press(2, "t2"))
        inner.deliver(welcome(playback: nil, screens: 0))
        try await waitUntil("the welcome") { line.known != nil }
        line.send(press(3, "t3"))
        try await waitUntil("one send") { await inner.sentCount == 1 }
        let sent = await inner.sent
        XCTAssertEqual(sent, [.movePlayback(press(3, "t3"))])
    }
}
