import Foundation
import XCTest

@testable import CrossyAPI

// What a solved puzzle ends with (PROTOCOL.md section 12, "Reading an ending"): the answer as it came, nothing where the
// room says there is none, and an error where it did not say.

final class EndingRouteTests: XCTestCase {
    private let refusal = Data(#"{"error":"ENDING_NOT_FOUND"}"#.utf8)

    private func answer(_ status: Int, _ body: Data) async throws -> Data? {
        StubURLProtocol.install { _ in (status, body) }
        return try await makeStubbedClient().gameEnding("g1")
    }

    func test_theAnswerComesBackUnread_PROTOCOL12() async throws {
        let body = Data(#"{"art":[],"strip":{"things":[],"boards":[{},{}]}}"#.utf8)
        let read = try await answer(200, body)
        XCTAssertEqual(read, body)
        let asked = try XCTUnwrap(StubURLProtocol.recordedRequests.last)
        XCTAssertEqual("\(asked.method) \(asked.path)", "GET /games/g1/ending")
        XCTAssertEqual(asked.headers["Authorization"], "Bearer test-token")
    }

    func test_aPuzzleWithNoEndingHasNone_andARoomThatDoesNotSayIsNoAnswer_PROTOCOL12() async throws {
        let none = try await answer(404, refusal)
        XCTAssertNil(none)
        do {
            _ = try await answer(503, Data("{}".utf8))
            XCTFail("it did not say")
        } catch {}
    }
}
