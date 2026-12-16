import Foundation
import XCTest

import CrossyProtocol

@testable import CrossyAPI

// The room menu's three calls for TVs (PROTOCOL.md §12b) over the section 12 client: redeem a code
// from inside the room, list the room's live seats, disconnect one. Each carries the member's
// bearer; refusals surface as the typed envelope, keyed on the stable code.

private let seatJSON = Data(
    #"{"seatId":"5b0c8a4e-0000-4000-8000-000000000001","expiresAt":"2026-12-15T22:00:00.000Z"}"#
        .utf8)

private let listJSON = Data(
    #"""
    {"screens":[{"seatId":"s-1","pairedBy":"u-1","createdAt":"2026-12-15T10:00:00.000Z",\#
    "expiresAt":"2026-12-15T22:00:00.000Z"},{"seatId":"s-2","pairedBy":"u-2",\#
    "createdAt":"2026-12-15T10:05:00.000Z","expiresAt":"2026-12-15T22:05:00.000Z"}]}
    """#.utf8)

@available(macOS 12.0, iOS 15.0, *)
final class ScreensRoutesTests: XCTestCase {
    func test_pairScreen_postsTheCodeToTheRoomsScreensWithTheBearer() async throws {
        let client = makeStubbedClient()
        let body = seatJSON
        StubURLProtocol.install { _ in (201, body) }

        let seat = try await client.pairScreen(gameId: "g-1", code: "ABC347")

        XCTAssertEqual(seat.seatId, "5b0c8a4e-0000-4000-8000-000000000001")
        XCTAssertEqual(seat.expiresAt, "2026-12-15T22:00:00.000Z")
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual(request.method, "POST")
        XCTAssertEqual(request.path, "/games/g-1/screens")
        XCTAssertEqual(request.headers["Authorization"], "Bearer test-token")
        let sent = try XCTUnwrap(jsonObject(XCTUnwrap(request.body)) as? [String: Any])
        XCTAssertEqual(sent as NSDictionary, ["code": "ABC347"] as NSDictionary)
    }

    func test_pairScreen_surfacesEachRefusalAsItsStableCode() async throws {
        for (status, code) in [
            (422, "SCREEN_CODE_INVALID"), (422, "SCREEN_LIMIT"),
            (429, "RATE_LIMITED"), (403, "NOT_PARTICIPANT"),
        ] {
            let client = makeStubbedClient()
            let body = Data(#"{"error":"\#(code)","message":"no"}"#.utf8)
            StubURLProtocol.install { _ in (status, body) }
            do {
                _ = try await client.pairScreen(gameId: "g-1", code: "ABC347")
                XCTFail("\(code) must throw")
            } catch let error as CrossyAPIError {
                XCTAssertEqual(error.apiCodeString, code)
            }
        }
    }

    func test_screenCodesAreTyped() {
        XCTAssertEqual(APIErrorCode(rawValue: "SCREEN_CODE_INVALID"), .screenCodeInvalid)
        XCTAssertEqual(APIErrorCode(rawValue: "SCREEN_LIMIT"), .screenLimit)
    }

    func test_listScreens_readsTheRoomsLiveSeatsOldestFirst() async throws {
        let client = makeStubbedClient()
        let body = listJSON
        StubURLProtocol.install { _ in (200, body) }

        let list = try await client.listScreens(gameId: "g-1")

        XCTAssertEqual(list.screens.map(\.seatId), ["s-1", "s-2"])
        XCTAssertEqual(list.screens.map(\.pairedBy), ["u-1", "u-2"])
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual(request.method, "GET")
        XCTAssertEqual(request.path, "/games/g-1/screens")
        XCTAssertEqual(request.headers["Authorization"], "Bearer test-token")
    }

    func test_disconnectScreen_deletesTheSeatAndTakesTheEmpty204() async throws {
        let client = makeStubbedClient()
        StubURLProtocol.install { _ in (204, Data()) }

        try await client.disconnectScreen(gameId: "g-1", seatId: "s-2")

        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual(request.method, "DELETE")
        XCTAssertEqual(request.path, "/games/g-1/screens/s-2")
        XCTAssertEqual(request.headers["Authorization"], "Bearer test-token")
    }
}
