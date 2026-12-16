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

    // MARK: - A shown word (§4, §9a)

    private static let showFrame =
        #"{"type":"movePlayback","fp":"212-4be1a09c","row":14,"state":"paused","via":"press","nonce":"n","word":{"dir":"across","num":14}}"#

    func test_movePlaybackPress_carriesAPausedPressWord_andRoundTrips() throws {
        let decoded = try JSONDecoder().decode(ClientMessage.self, from: Data(Self.showFrame.utf8))
        let word = PlaybackWord(dir: .across, num: 14)
        XCTAssertEqual(
            decoded,
            .movePlayback(
                .touch(
                    MovePlaybackTouch(
                        fp: "212-4be1a09c", row: 14, state: .paused, via: .press, nonce: "n", word: word))))
        XCTAssertEqual(
            try jsonObject(JSONEncoder().encode(decoded)) as? NSDictionary,
            try jsonObject(Data(Self.showFrame.utf8)) as? NSDictionary)
    }

    func test_movePlaybackTouch_withoutAWord_encodesNoWordKey() throws {
        let touch = MovePlaybackMessage.touch(
            MovePlaybackTouch(fp: "12-0a1b2c3d", row: 3, state: .paused, via: .press, nonce: "t1"))
        let object = try XCTUnwrap(try jsonObject(JSONEncoder().encode(touch)) as? [String: Any])
        XCTAssertNil(object["word"], "absence is no word, never null (§9a)")
    }

    // Where a word may go is the step's rule, not the codec's: a scrub's word still decodes.
    func test_movePlaybackTouch_wordOnAScrub_stillDecodes() throws {
        let frame = Self.showFrame.replacingOccurrences(of: #""press""#, with: #""scrub""#)
        let decoded = try JSONDecoder().decode(ClientMessage.self, from: Data(frame.utf8))
        guard case .movePlayback(.touch(let touch)) = decoded else { return XCTFail("not a touch") }
        XCTAssertEqual(touch.word, PlaybackWord(dir: .across, num: 14))
    }

    func test_word_ignoresUnknownFields() throws {
        let frame = Self.showFrame.replacingOccurrences(of: #""num":14}"#, with: #""num":14,"text":"x"}"#)
        let decoded = try JSONDecoder().decode(ClientMessage.self, from: Data(frame.utf8))
        guard case .movePlayback(.touch(let touch)) = decoded else { return XCTFail("not a touch") }
        XCTAssertEqual(touch.word, PlaybackWord(dir: .across, num: 14))
    }

    func test_word_malformedOrOnACue_isMalformed() {
        let wordJSON = #"{"dir":"across","num":14}"#
        let bad = ["null", #""14A""#, #"{"dir":"Across","num":14}"#, #"{"dir":"across","num":1.5}"#, #"{"dir":"across"}"#]
        var frames = bad.map { Self.showFrame.replacingOccurrences(of: wordJSON, with: $0) }
        frames.append(
            #"{"type":"movePlayback","fp":"f","row":1,"state":"playing","via":"cue","since":2,"nonce":"c","word":{"dir":"across","num":14}}"#)
        for frame in frames {
            XCTAssertThrowsError(try JSONDecoder().decode(ClientMessage.self, from: Data(frame.utf8)), frame)
        }
    }

    func test_playbackNotice_carriesItsWord_andOneWithoutInventsNone() throws {
        let shown =
            #"{"type":"playback","rev":8,"touchRev":8,"fp":"212-4be1a09c","row":14,"state":"paused","by":"u1","via":"press","nonce":"n","word":{"dir":"down","num":3}}"#
        let decoded = try JSONDecoder().decode(ServerMessage.self, from: Data(shown.utf8))
        guard case .playback(let notice) = decoded else { return XCTFail("not a notice") }
        XCTAssertEqual(notice.word, PlaybackWord(dir: .down, num: 3))
        XCTAssertEqual(notice.playback.word, PlaybackWord(dir: .down, num: 3))
        XCTAssertEqual(
            try jsonObject(JSONEncoder().encode(decoded)) as? NSDictionary,
            try jsonObject(Data(shown.utf8)) as? NSDictionary)

        let plain = try pinServerFrame(PlaybackNotice.self, "playback")
        XCTAssertNil(plain.word)
        XCTAssertNil(plain.playback.word)
    }

    func test_boardPlayback_carriesItsWord_andRejectsAMalformedOne() throws {
        let room =
            #"{"rev":7,"touchRev":7,"fp":"212-4be1a09c","row":14,"state":"paused","by":"u1","word":{"dir":"across","num":14}}"#
        let decoded = try JSONDecoder().decode(RoomPlayback.self, from: Data(room.utf8))
        XCTAssertEqual(
            decoded,
            RoomPlayback(
                rev: 7, touchRev: 7, fp: "212-4be1a09c", row: 14, state: .paused, by: "u1",
                word: PlaybackWord(dir: .across, num: 14)))
        XCTAssertEqual(
            try jsonObject(JSONEncoder().encode(decoded)) as? NSDictionary,
            try jsonObject(Data(room.utf8)) as? NSDictionary)
        for word in ["null", #"{"dir":"sideways","num":1}"#] {
            let bad = room.replacingOccurrences(of: #"{"dir":"across","num":14}"#, with: word)
            XCTAssertThrowsError(try JSONDecoder().decode(RoomPlayback.self, from: Data(bad.utf8)), bad)
        }
        let none = try JSONEncoder().encode(
            RoomPlayback(rev: 1, touchRev: 1, fp: "f", row: 0, state: .paused, by: "u1"))
        XCTAssertNil((try jsonObject(none) as? [String: Any])?["word"])
    }
}
