import Foundation
import XCTest

import CrossyProtocol

// A letter's hand on the wire (PROTOCOL.md §4, §5, §6; D54), twinned from the hand block of
// packages/protocol/src/codec.test.ts: `hand` on placeLetter and cellSet, `h` on a board cell,
// no key on a typed letter, and a hand that is not text never costs the letter.

final class HandWireTests: XCTestCase {
    private let hand = "AQECZms1QGZ0zWA"
    private let place = #"{"type":"placeLetter","commandId":"c1","cell":17,"value":"A""#
    private let cellSet =
        #"{"type":"cellSet","seq":413,"cell":17,"value":"A","by":"u1","commandId":"c1","at":"2027-01-01T19:02:11Z""#
    private let cell = #"{"v":"A","by":"u1""#

    private func decode<T: Decodable>(_ type: T.Type, _ open: String, _ tail: String = "") throws -> T {
        try JSONDecoder().decode(type, from: Data((open + tail + "}").utf8))
    }

    private func object(_ value: some Encodable) throws -> [String: Any] {
        try XCTUnwrap(
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(value)) as? [String: Any])
    }

    func test_aHandIsReadAndWrittenBack_withPencilAndWithout_D54() throws {
        for (flag, pencil) in [("", false), (#","pencil":true"#, true)] {
            let tail = flag + #","hand":"\#(hand)""#
            let written = try decode(ClientMessage.self, place, tail)
            XCTAssertEqual(
                written,
                .placeLetter(
                    PlaceLetterMessage(
                        commandId: "c1", cell: 17, value: "A", pencil: pencil, hand: hand)))
            XCTAssertEqual(try object(written)["hand"] as? String, hand)
            let event = try decode(CellSetMessage.self, cellSet, tail)
            XCTAssertEqual(event.hand, hand)
            XCTAssertEqual(event.pencil, pencil)
            XCTAssertEqual(try object(event)["hand"] as? String, hand)
        }
        let square = try decode(Cell.self, cell, #","p":true,"h":"\#(hand)""#)
        XCTAssertEqual(square, Cell(v: "A", by: "u1", p: true, h: hand))
        XCTAssertEqual(try object(square)["h"] as? String, hand)
    }

    func test_aTypedLetterHasNoKey_D54() throws {
        XCTAssertNil(try object(decode(ClientMessage.self, place))["hand"])
        XCTAssertNil(try object(decode(CellSetMessage.self, cellSet))["hand"])
        XCTAssertNil(try object(decode(Cell.self, cell))["h"])
    }

    func test_aHandThatIsNotTextReadsAsAbsentAndTheLetterStands_D54() throws {
        for bad in ["1", "true", "null", "{}", "[]"] {
            XCTAssertEqual(
                try decode(ClientMessage.self, place, #","hand":"# + bad),
                .placeLetter(PlaceLetterMessage(commandId: "c1", cell: 17, value: "A")))
            let event = try decode(CellSetMessage.self, cellSet, #","hand":"# + bad)
            XCTAssertEqual(event.value, "A")
            XCTAssertNil(event.hand)
            XCTAssertEqual(try decode(Cell.self, cell, #","h":"# + bad), Cell(v: "A", by: "u1"))
        }
    }
}
