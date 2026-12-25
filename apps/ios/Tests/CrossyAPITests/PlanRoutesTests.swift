import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// The plan's two routes (PROTOCOL.md section 12f) over the section 12 client.

@available(macOS 12.0, iOS 15.0, *)
final class PlanRoutesTests: XCTestCase {
    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }
    private func sent() throws -> String {
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual(request.headers["Authorization"], "Bearer test-token")
        return "\(request.method) \(request.path)"
    }

    func test_thePlan_andTheCardClosed_PROTOCOL12f() async throws {
        let client = makeStubbedClient()
        answer(
            200,
            #"{"plan":"free","limits":[{"name":"slopPuzzles","count":2,"hours":720,"left":2,"resetsAt":null,"lastUsedAt":null,"puzzles":[]}],"card":false}"#)
        let usage = try await client.usage()
        XCTAssertEqual(usage.plan, .free)
        XCTAssertEqual(usage.limits.first?.left, 2)
        XCTAssertEqual(try sent(), "GET /me/usage")

        answer(204, "")
        try await client.closePlanCard()
        XCTAssertEqual(try sent(), "DELETE /me/usage/card")
    }

    func test_aPlanWithNoName_isNoAnswer_PROTOCOL12f() async {
        answer(200, #"{"plan":"grand","limits":[],"card":false}"#)
        do {
            _ = try await makeStubbedClient().usage()
            XCTFail("an answer")
        } catch CrossyAPIError.decodingFailed {
        } catch { XCTFail("\(error)") }
    }
}
