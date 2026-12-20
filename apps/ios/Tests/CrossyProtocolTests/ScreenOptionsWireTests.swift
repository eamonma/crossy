import Foundation
import XCTest

import CrossyProtocol

// Screen options on the wire (PROTOCOL.md §4, §5, §6, §9b): `setScreenOptions`, the
// `screenOptions` notice and `board.screenOptions`. The frames are vectors/party/screen-options.json's
// own: every accepted command and every notice it pins round-trips through the Swift twin. The codec
// checks shape only, as packages/protocol/src/codec.ts does; every rule past shape is the session's
// step, which no phone runs.

final class ScreenOptionsWireTests: XCTestCase {
    private static let vector: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/party/screen-options.json")

    /// Each case's commands that the step accepts (a step with a notice), and every notice.
    private func frames() throws -> (commands: [Data], notices: [Data]) {
        let data = try Data(contentsOf: Self.vector)
        let cases = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        XCTAssertFalse(cases.isEmpty)
        var commands: [Data] = []
        var notices: [Data] = []
        for item in cases {
            let when = try XCTUnwrap(item["when"] as? [[String: Any]])
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            let steps = try XCTUnwrap(then["steps"] as? [[String: Any]])
            for (input, step) in zip(when, steps) {
                guard let notice = step["notice"] as? [String: Any] else { continue }
                notices.append(try JSONSerialization.data(withJSONObject: notice))
                if let command = input["command"] as? [String: Any] {
                    commands.append(try JSONSerialization.data(withJSONObject: command))
                }
            }
        }
        return (commands, notices)
    }

    // MARK: - setScreenOptions (§5, §9b)

    func test_everyAcceptedCommand_decodes_andCarriesOnlyItsFlags_section9b() throws {
        let (commands, _) = try frames()
        XCTAssertGreaterThan(commands.count, 5)
        for data in commands {
            let decoded = try JSONDecoder().decode(ClientMessage.self, from: data)
            guard case .setScreenOptions(let command) = decoded else {
                return XCTFail("not a setScreenOptions: \(String(decoding: data, as: UTF8.self))")
            }
            let source = try XCTUnwrap(jsonObject(data) as? [String: Any])
            XCTAssertEqual(command.openClues, source["openClues"] as? Bool)
            XCTAssertEqual(command.joinCode, source["joinCode"] as? Bool)
            // Re-encoded: the type and the flags it carried, and nothing else (unknown fields drop).
            let object = try XCTUnwrap(try jsonObject(JSONEncoder().encode(decoded)) as? [String: Any])
            XCTAssertEqual(object["type"] as? String, "setScreenOptions")
            XCTAssertEqual(
                Set(object.keys),
                Set(["type"] + ["openClues", "joinCode"].filter { source[$0] != nil }))
        }
    }

    func test_aFlagLeftOut_isNeverSent_section9b() throws {
        let message = ClientMessage.setScreenOptions(SetScreenOptionsMessage(joinCode: true))
        let object = try XCTUnwrap(try jsonObject(JSONEncoder().encode(message)) as? NSDictionary)
        XCTAssertEqual(object, ["type": "setScreenOptions", "joinCode": true] as NSDictionary)
    }

    func test_aCommandWithNeitherFlag_stillDecodes_forTheStepToDrop() throws {
        let decoded = try JSONDecoder().decode(
            ClientMessage.self, from: Data(#"{"type":"setScreenOptions"}"#.utf8))
        XCTAssertEqual(decoded, .setScreenOptions(SetScreenOptionsMessage()))
    }

    func test_aFlagThatIsNotABoolean_isMalformed() {
        for flag in [#""true""#, "1", "0", "null"] {
            for key in ["openClues", "joinCode"] {
                let frame = #"{"type":"setScreenOptions","\#(key)":\#(flag)}"#
                XCTAssertThrowsError(
                    try JSONDecoder().decode(ClientMessage.self, from: Data(frame.utf8)), frame)
            }
        }
    }

    // MARK: - The notice (§6, §9b)

    func test_everyNotice_roundTripsThroughTheServerUnion() throws {
        let (_, notices) = try frames()
        XCTAssertGreaterThan(notices.count, 5)
        var sawCode = false
        for data in notices {
            let decoded = try JSONDecoder().decode(ServerMessage.self, from: data)
            guard case .screenOptions(let notice) = decoded else {
                return XCTFail("not a screenOptions: \(String(decoding: data, as: UTF8.self))")
            }
            XCTAssertNil(decoded.seq, "applied as it arrives, never sequenced (§9b)")
            XCTAssertEqual(
                try jsonObject(JSONEncoder().encode(decoded)), try jsonObject(data),
                "the notice re-encodes to the vector's own frame")
            XCTAssertEqual(notice.options.inviteCode != nil, notice.options.joinCode)
            sawCode = sawCode || notice.options.inviteCode != nil
        }
        XCTAssertTrue(sawCode, "the vector pins a notice that carries the invite code")
    }

    func test_aNoticeMissingAFlag_isMalformed() {
        let frame = #"{"type":"screenOptions","openClues":true}"#
        XCTAssertThrowsError(try JSONDecoder().decode(ServerMessage.self, from: Data(frame.utf8)))
    }

    // MARK: - The board (§4, §9b)

    func test_boardWithoutScreenOptions_readsBothOff_PROTOCOL14() throws {
        let sync = try JSONDecoder().decode(SyncMessage.self, from: try fixtureData(.wire, "sync"))
        XCTAssertEqual(sync.board.screenOptions, .off)
        let object = try XCTUnwrap(try jsonObject(JSONEncoder().encode(sync.board)) as? [String: Any])
        XCTAssertNil(object["screenOptions"], "both off re-encodes absent, as an older server sends it")
    }

    func test_boardCarriesScreenOptions_withTheInviteCode() throws {
        var object = try XCTUnwrap(try jsonObject(try fixtureData(.wire, "sync")) as? [String: Any])
        var board = try XCTUnwrap(object["board"] as? [String: Any])
        board["screenOptions"] = ["openClues": false, "joinCode": true, "inviteCode": "K7M2QX9P"]
        object["board"] = board
        let data = try JSONSerialization.data(withJSONObject: object)
        let sync = try JSONDecoder().decode(SyncMessage.self, from: data)
        XCTAssertEqual(
            sync.board.screenOptions,
            BoardScreenOptions(openClues: false, joinCode: true, inviteCode: "K7M2QX9P"))
        XCTAssertEqual(try jsonObject(JSONEncoder().encode(sync)), try jsonObject(data))
    }
}
