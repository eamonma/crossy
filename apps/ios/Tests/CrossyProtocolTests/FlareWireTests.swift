import Foundation
import XCTest

import CrossyProtocol

// The flare on the wire (PROTOCOL.md §5, §6, §9). The frames are vectors/flare's own:
// receive.json pins how a device decodes the notice, and every flare relay.json relays is a
// command a phone may send and a notice a phone may receive. The codec checks shape only, as
// packages/protocol/src/codec.ts does; every rule past shape is the session's, which no phone runs.

final class FlareWireTests: XCTestCase {
    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/flare")

    private func cases(_ file: String) throws -> [[String: Any]] {
        let data = try Data(contentsOf: Self.vectors.appendingPathComponent(file))
        let cases = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        XCTAssertFalse(cases.isEmpty)
        return cases
    }

    // MARK: - The notice (§6), receive.json

    func test_receiveVectors_decodeExactlyOrAreMalformed_section9() throws {
        for item in try cases("receive.json") {
            let name = try XCTUnwrap(item["name"] as? String)
            let frame = try JSONSerialization.data(withJSONObject: try XCTUnwrap(item["frame"]))
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            if then["malformed"] as? Bool == true {
                XCTAssertThrowsError(
                    try JSONDecoder().decode(ServerMessage.self, from: frame), name
                ) { error in
                    XCTAssertNil(
                        error as? WireDecodingError, "malformed, never an unknown type: \(name)")
                }
                continue
            }
            let expected = try JSONSerialization.data(
                withJSONObject: try XCTUnwrap(then["notice"]))
            let decoded = try JSONDecoder().decode(ServerMessage.self, from: frame)
            guard case .flare = decoded else { return XCTFail("not a flare: \(name)") }
            XCTAssertNil(decoded.seq, "presence, never sequenced (§9): \(name)")
            XCTAssertEqual(
                try jsonObject(JSONEncoder().encode(decoded)), try jsonObject(expected),
                "decodes to exactly userId, cell and direction: \(name)")
        }
    }

    // MARK: - The command (§5) and the relayed notice, relay.json

    func test_everyRelayedFlare_isACommandAPhoneSends_andANoticeItReads_section9() throws {
        var relayed = 0
        for item in try cases("relay.json") {
            let when = try XCTUnwrap(item["when"] as? [[String: Any]])
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            let steps = try XCTUnwrap(then["steps"] as? [[String: Any]])
            for (input, step) in zip(when, steps) {
                guard let notice = step["notice"] as? [String: Any] else { continue }
                relayed += 1
                let frame = try XCTUnwrap(input["frame"] as? [String: Any])
                let command = try JSONDecoder().decode(
                    ClientMessage.self, from: try JSONSerialization.data(withJSONObject: frame))
                guard case .flare(let flare) = command else { return XCTFail("not a flare") }
                // What a phone sends: exactly the type, the cell and the direction.
                let sent = try XCTUnwrap(
                    try jsonObject(JSONEncoder().encode(command)) as? [String: Any])
                XCTAssertEqual(Set(sent.keys), ["type", "cell", "direction"])
                XCTAssertEqual(sent["cell"] as? Int, flare.cell)

                let data = try JSONSerialization.data(withJSONObject: notice)
                let decoded = try JSONDecoder().decode(ServerMessage.self, from: data)
                guard case .flare(let received) = decoded else { return XCTFail("not a notice") }
                XCTAssertEqual(received.cell, flare.cell)
                XCTAssertEqual(received.direction, flare.direction)
                XCTAssertEqual(try jsonObject(JSONEncoder().encode(decoded)), try jsonObject(data))
            }
        }
        XCTAssertGreaterThan(relayed, 5)
    }

    func test_aFlareCommand_encodesItsThreeFields_section5() throws {
        let message = ClientMessage.flare(FlareMessage(cell: 17, direction: .down))
        let object = try XCTUnwrap(try jsonObject(JSONEncoder().encode(message)) as? NSDictionary)
        XCTAssertEqual(
            object, ["type": "flare", "cell": 17, "direction": "down"] as NSDictionary)
    }
}
