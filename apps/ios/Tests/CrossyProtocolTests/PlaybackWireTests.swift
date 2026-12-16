import Foundation
import XCTest

import CrossyProtocol

// Room playback on the wire (PROTOCOL.md §4, §5, §6, §9a, §12b): `movePlayback`, the `playback`
// and `screens` notices, and `board.playback` and `board.screens`. The fixtures are the §9a
// examples as packages/protocol/src/codec.test.ts makes them concrete, so both twins pin the same
// bytes (D04). The codec checks shape only; every rule past shape is the session's step.

final class PlaybackWireTests: XCTestCase {
    // MARK: - movePlayback (§5, §9a)

    func test_movePlaybackPress_roundTripsTheSection9aExample() throws {
        let press = try pinClientFrame(MovePlaybackMessage.self, "movePlayback-press")
        XCTAssertEqual(
            press,
            .touch(
                MovePlaybackTouch(
                    fp: "212-4be1a09c", row: 14, state: .playing, via: .press,
                    nonce: "9b2f6a8e-3c1d-4e5f-8a7b-0c9d8e7f6a5b")))
    }

    func test_movePlaybackCue_roundTripsWithItsSince() throws {
        let cue = try pinClientFrame(MovePlaybackMessage.self, "movePlayback-cue")
        XCTAssertEqual(cue, .cue(MovePlaybackCue(fp: "212-4be1a09c", row: 19, since: 7, nonce: "c1")))
        XCTAssertEqual(cue.state, .playing)
        XCTAssertEqual(cue.via, .cue)
    }

    func test_movePlaybackTouch_encodesNoSince() throws {
        for via in MovePlaybackTouch.Via.allCases {
            let touch = MovePlaybackMessage.touch(
                MovePlaybackTouch(fp: "12-0a1b2c3d", row: 3, state: .paused, via: via, nonce: "t1"))
            let object = try XCTUnwrap(
                try jsonObject(JSONEncoder().encode(ClientMessage.movePlayback(touch))) as? [String: Any])
            XCTAssertEqual(object["type"] as? String, "movePlayback")
            XCTAssertEqual(object["via"] as? String, via.rawValue)
            XCTAssertNil(object["since"], "a touch carries no since (§9a)")
        }
    }

    func test_movePlaybackTouch_ignoresSince_whateverItHolds() throws {
        let frame = Data(
            #"{"type":"movePlayback","fp":"212-4be1a09c","row":14,"state":"playing","via":"press","since":"no","nonce":"n"}"#
                .utf8)
        let decoded = try JSONDecoder().decode(ClientMessage.self, from: frame)
        XCTAssertEqual(
            decoded,
            .movePlayback(
                .touch(
                    MovePlaybackTouch(fp: "212-4be1a09c", row: 14, state: .playing, via: .press, nonce: "n"))))
    }

    func test_movePlaybackCue_withoutSinceOrPaused_isMalformed() {
        let noSince = #"{"type":"movePlayback","fp":"f","row":1,"state":"playing","via":"cue","nonce":"c"}"#
        let paused = #"{"type":"movePlayback","fp":"f","row":1,"state":"paused","via":"cue","since":2,"nonce":"c"}"#
        let badCase = #"{"type":"movePlayback","fp":"f","row":1,"state":"Paused","via":"press","nonce":"c"}"#
        for frame in [noSince, paused, badCase] {
            XCTAssertThrowsError(try JSONDecoder().decode(ClientMessage.self, from: Data(frame.utf8)), frame)
        }
    }

    // MARK: - The notices (§6)

    func test_playbackNotice_roundTripsTheSection9aExample() throws {
        let notice = try pinServerFrame(PlaybackNotice.self, "playback")
        XCTAssertEqual(notice.rev, 8)
        XCTAssertEqual(notice.via, .press)
        XCTAssertEqual(
            notice.playback,
            RoomPlayback(rev: 8, touchRev: 8, fp: "212-4be1a09c", row: 14, state: .playing, by: "u1"))
        XCTAssertNil(ServerMessage.playback(notice).seq, "ordered by rev, never by seq (§6, §9a)")
    }

    func test_screensNotice_roundTrips() throws {
        let screens = try pinServerFrame(ScreensMessage.self, "screens")
        XCTAssertEqual(screens.count, 1)
        XCTAssertNil(ServerMessage.screens(screens).seq)
    }

    func test_screensNotice_refusesANegativeCount() {
        let frame = #"{"type":"screens","count":-1}"#
        XCTAssertThrowsError(try JSONDecoder().decode(ServerMessage.self, from: Data(frame.utf8)))
    }

    // MARK: - The board (§4)

    func test_boardCarriesPlaybackAndScreens() throws {
        let sync = try pinServerFrame(SyncMessage.self, "sync-playback")
        XCTAssertEqual(
            sync.board.playback,
            RoomPlayback(rev: 7, touchRev: 5, fp: "212-4be1a09c", row: 14, state: .playing, by: "u1"))
        XCTAssertEqual(sync.board.screens, 1)
    }

    func test_boardWithoutPlaybackOrScreens_readsNullAndZero_PROTOCOL14() throws {
        let sync = try pinServerFrame(SyncMessage.self, "sync-completed")
        XCTAssertNil(sync.board.playback)
        XCTAssertEqual(sync.board.screens, 0)
    }

    func test_boardWithNullPlayback_readsNull() throws {
        var object = try XCTUnwrap(try jsonObject(try fixtureData(.wire, "sync-completed")) as? [String: Any])
        var board = try XCTUnwrap(object["board"] as? [String: Any])
        board["playback"] = NSNull()
        board["screens"] = 0
        object["board"] = board
        let data = try JSONSerialization.data(withJSONObject: object)
        let sync = try JSONDecoder().decode(SyncMessage.self, from: data)
        XCTAssertNil(sync.board.playback)
        XCTAssertEqual(sync.board.screens, 0)
    }
}
