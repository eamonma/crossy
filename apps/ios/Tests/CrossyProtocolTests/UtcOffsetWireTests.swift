import CrossyProtocol
import Foundation
import XCTest

// How far a phone's clock is from UTC, in the `hello` it sends (PROTOCOL.md §2). The frames are
// vectors/handshake/utc-offset.json's own. What the server ignores is the server's: a phone only sends.

final class UtcOffsetWireTests: XCTestCase {
    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/handshake/utc-offset.json")

    func test_aPhoneWritesTheFrameOfEveryOffsetThatIsKept_section2() throws {
        let cases = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(contentsOf: Self.vectors)) as? [[String: Any]])
        var sent = 0
        for item in cases {
            let name = try XCTUnwrap(item["name"] as? String)
            let frame = try XCTUnwrap(item["frame"] as? NSDictionary)
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            // Kept exactly as it was sent, so a frame a phone could have written.
            guard let offset = frame["utcOffsetMinutes"] as? Int,
                try XCTUnwrap(then["hello"] as? NSDictionary) == frame
            else { continue }
            sent += 1
            let hello = HelloMessage(
                protocolVersion: try XCTUnwrap(frame["protocolVersion"] as? Int),
                token: try XCTUnwrap(frame["token"] as? String),
                resumeFromSeq: frame["resumeFromSeq"] as? Int,
                utcOffsetMinutes: offset)
            let written = try jsonObject(JSONEncoder().encode(ClientMessage.hello(hello)))
            XCTAssertEqual(try XCTUnwrap(written as? NSDictionary), frame, name)
        }
        XCTAssertGreaterThan(sent, 5)
    }
}
