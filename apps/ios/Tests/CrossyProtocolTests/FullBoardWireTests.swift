import Foundation
import XCTest

import CrossyProtocol

// A letter that leaves the board full and wrong (PROTOCOL.md section 6), in the frames of
// vectors/full-board/receive.json. Whatever a frame says of the board, its letter is read as any other.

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

    func test_theFieldNeverCostsTheLetter_section6() throws {
        let data = try Data(contentsOf: Self.vectors)
        let cases = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        XCTAssertFalse(cases.isEmpty)
        for item in cases {
            let name = try XCTUnwrap(item["name"] as? String)
            let frame = try XCTUnwrap(item["frame"] as? [String: Any])
            var plain = frame
            plain["fullButWrong"] = nil
            XCTAssertEqual(try letter(frame), try letter(plain), name)
        }
    }
}
