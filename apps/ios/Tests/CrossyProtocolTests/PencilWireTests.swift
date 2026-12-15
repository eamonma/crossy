import Foundation
import XCTest

import CrossyProtocol

// Pencil on the wire (PROTOCOL.md §4, §5, §6; D33), twinned from the pencil block of
// packages/protocol/src/codec.test.ts. One optional flag on the letter: `pencil` on
// placeLetter and cellSet, `p` on a board cell. Absent or false reads as ink; a client
// writes the key only for pencil, so a board with no pencil is byte-identical to one
// from before pencil existed.

final class PencilWireTests: XCTestCase {
    private let place = #"{"type":"placeLetter","commandId":"c1","cell":17,"value":"A""#
    private let cellSet =
        #"{"type":"cellSet","seq":413,"cell":17,"value":"A","by":"u1","commandId":"c1","at":"2026-07-07T19:02:11Z""#

    private func frame(_ open: String, _ tail: String = "") -> Data {
        Data((open + tail + "}").utf8)
    }

    private func keys(_ data: Data) throws -> Set<String> {
        let object = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        return Set(object.keys)
    }

    // MARK: - placeLetter (§5)

    func test_placeLetter_decodesPencilTrue_D33() throws {
        let decoded = try JSONDecoder().decode(
            ClientMessage.self, from: frame(place, #","pencil":true"#))
        XCTAssertEqual(
            decoded, .placeLetter(PlaceLetterMessage(commandId: "c1", cell: 17, value: "A", pencil: true)))
    }

    func test_placeLetter_readsAbsentOrFalseAsInk_D33() throws {
        for tail in ["", #","pencil":false"#] {
            let decoded = try JSONDecoder().decode(ClientMessage.self, from: frame(place, tail))
            XCTAssertEqual(
                decoded, .placeLetter(PlaceLetterMessage(commandId: "c1", cell: 17, value: "A")))
        }
    }

    func test_placeLetter_rejectsANonBooleanPencil_D33() {
        for bad in [#""yes""#, "1", "null", "{}"] {
            XCTAssertThrowsError(
                try JSONDecoder().decode(
                    ClientMessage.self, from: frame(place, #","pencil":"# + bad)),
                "pencil: \(bad) must not decode")
        }
    }

    func test_placeLetter_encodesPencilOnlyForPencil_D33() throws {
        let pencil = try JSONEncoder().encode(
            ClientMessage.placeLetter(
                PlaceLetterMessage(commandId: "c1", cell: 17, value: "A", pencil: true)))
        XCTAssertEqual(try keys(pencil), ["type", "commandId", "cell", "value", "pencil"])
        let object = try XCTUnwrap(
            try JSONSerialization.jsonObject(with: pencil) as? [String: Any])
        XCTAssertEqual(object["pencil"] as? Bool, true)

        let ink = try JSONEncoder().encode(
            ClientMessage.placeLetter(PlaceLetterMessage(commandId: "c1", cell: 17, value: "A")))
        XCTAssertEqual(try keys(ink), ["type", "commandId", "cell", "value"])
    }

    // MARK: - cellSet (§6)

    func test_cellSet_decodesPencilTrue_D33() throws {
        let decoded = try JSONDecoder().decode(
            ServerMessage.self, from: frame(cellSet, #","pencil":true"#))
        guard case .cellSet(let event) = decoded else { return XCTFail("not a cellSet") }
        XCTAssertTrue(event.pencil)
    }

    func test_cellSet_readsAbsentOrFalseAsInk_andReencodesWithoutTheKey_D33() throws {
        for tail in ["", #","pencil":false"#] {
            let decoded = try JSONDecoder().decode(ServerMessage.self, from: frame(cellSet, tail))
            guard case .cellSet(let event) = decoded else { return XCTFail("not a cellSet") }
            XCTAssertFalse(event.pencil)
            XCTAssertFalse(try keys(JSONEncoder().encode(decoded)).contains("pencil"))
        }
    }

    func test_cellSet_rejectsANonBooleanPencil_D33() {
        XCTAssertThrowsError(
            try JSONDecoder().decode(ServerMessage.self, from: frame(cellSet, #","pencil":"yes""#)))
    }

    func test_cellSet_reencodesPencilTrue_D33() throws {
        let decoded = try JSONDecoder().decode(
            ServerMessage.self, from: frame(cellSet, #","pencil":true"#))
        let object = try XCTUnwrap(
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(decoded)) as? [String: Any])
        XCTAssertEqual(object["pencil"] as? Bool, true)
    }

    // MARK: - The board cell (§4)

    func test_boardCell_decodesPTrueAndReadsAbsentOrFalseAsInk_D33() throws {
        let cells = try JSONDecoder().decode(
            [Cell].self,
            from: Data(
                #"[{"v":"A","by":"u1","p":true},{"v":"B","by":"u2"},{"v":"C","by":"u2","p":false},{"v":null,"by":null}]"#
                    .utf8))
        XCTAssertEqual(cells.map(\.p), [true, false, false, false])
        XCTAssertEqual(cells[0], Cell(v: "A", by: "u1", p: true))
        XCTAssertEqual(cells[2], Cell(v: "C", by: "u2"))
    }

    func test_boardCell_rejectsANonBooleanP_D33() {
        XCTAssertThrowsError(
            try JSONDecoder().decode(Cell.self, from: Data(#"{"v":"A","by":"u1","p":1}"#.utf8)))
    }

    func test_boardCell_encodesPOnlyOnPencil_D33() throws {
        XCTAssertEqual(
            try keys(JSONEncoder().encode(Cell(v: "A", by: "u1", p: true))), ["v", "by", "p"])
        XCTAssertEqual(try keys(JSONEncoder().encode(Cell(v: "A", by: "u1"))), ["v", "by"])
    }
}
