import Foundation
import XCTest

import CrossyProtocol

// A letter that leaves the board full and wrong (PROTOCOL.md section 6), in the frames of
// vectors/full-board/receive.json.

final class FullBoardWireTests: XCTestCase {
    private struct NotALetter: Error {}

    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/full-board/receive.json")

    private func letter(_ frame: [String: Any]) throws -> CellSetMessage {
        let data = try JSONSerialization.data(withJSONObject: frame)
        guard case .cellSet(let letter) = try JSONDecoder().decode(ServerMessage.self, from: data) else {
            throw NotALetter()
        }
        return letter
    }

    func test_itIsReadAndNeverCostsTheLetter_section6() throws {
        let data = try Data(contentsOf: Self.vectors)
        let cases = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        XCTAssertFalse(cases.isEmpty)
        for item in cases {
            let name = try XCTUnwrap(item["name"] as? String)
            let frame = try XCTUnwrap(item["frame"] as? [String: Any])
            var plain = frame
            plain["fullButWrong"] = nil
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            let read = try letter(frame)
            XCTAssertEqual(read.fullButWrong, then["fullButWrong"] as? Bool, name)
            // Whatever it says of the board, the letter is read as any other.
            if !read.fullButWrong { XCTAssertEqual(read, try letter(plain), name) }
            XCTAssertEqual([read.value, read.commandId], [try letter(plain).value, try letter(plain).commandId], name)
            XCTAssertEqual(read, try JSONDecoder().decode(CellSetMessage.self, from: JSONEncoder().encode(read)), name)
        }
    }
}
