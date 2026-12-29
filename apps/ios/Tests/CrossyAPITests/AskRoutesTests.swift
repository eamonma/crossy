import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// Asking one person about one clue (PROTOCOL.md section 12h) over the section 12 client.

@available(macOS 12.0, iOS 15.0, *)
final class AskRoutesTests: XCTestCase {
    private let clue = ClueName(number: 36, direction: .down)

    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }

    private func sent(_ what: String, _ body: NSDictionary? = nil) throws {
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(request.method) \(request.path)", what)
        guard let body else { return XCTAssertNil(request.body) }
        let json = try JSONSerialization.jsonObject(with: XCTUnwrap(request.body)) as? NSDictionary
        XCTAssertEqual(json, body)
    }

    func test_asking_sendsAPersonAndAClue_andReadsNothingBack_A6() async throws {
        answer(204, "")
        try await makeStubbedClient().ask("u2", about: clue, in: "g1")
        try sent(
            "POST /games/g1/asks",
            ["userId": "u2", "clue": ["number": 36, "direction": "down"] as [String: Any]])
        XCTAssertEqual(StubURLProtocol.recordedRequests.count, 1)
    }

    func test_theLiveBoardGoesWithTheAsk_andAVisitNamesTheClueAndTheLatest_A6_A13() async throws {
        answer(204, "")
        try await makeStubbedClient().ask("u2", about: clue, filled: true, in: "g1")
        let named = ["number": 36, "direction": "down"] as [String: Any]
        try sent("POST /games/g1/asks", ["userId": "u2", "clue": named, "filled": true])

        answer(204, "")
        try await makeStubbedClient().visitedAsk(about: clue, askedAt: "2026-12-28T20:00:00.000Z", in: "g1")
        try sent("POST /games/g1/asks/visited", ["clue": named, "askedAt": "2026-12-28T20:00:00.000Z"])

        answer(204, "")
        try await makeStubbedClient().dismissAsk(about: clue, askedAt: "2026-12-28T20:00:00.000Z", in: "g1")
        try sent("POST /games/g1/asks/dismissed", ["clue": named, "askedAt": "2026-12-28T20:00:00.000Z"])
    }

    func test_eachRefusalKeepsItsCode_PROTOCOL12h() async {
        let refusals: [(Int, APIErrorCode)] = [
            (422, .cannotAsk), (404, .clueNotFound), (409, .askEnded),
        ]
        for (status, code) in refusals {
            answer(status, #"{"error":"\#(code.rawValue)","message":"no"}"#)
            do {
                try await makeStubbedClient().ask("u2", about: clue, in: "g1")
                XCTFail("an answer")
            } catch { XCTAssertEqual((error as? CrossyAPIError)?.apiCode, code) }
        }
    }

    func test_oneRoom_itsSwitch_andTheWayIn_PROTOCOL12h() async throws {
        answer(200, #"{"muted":true,"asks":[]}"#)
        let room = try await makeStubbedClient().roomAsks(gameId: "g1")
        XCTAssertEqual(room, RoomAsks(muted: true, asks: []))
        try sent("GET /games/g1/asks")

        answer(204, "")
        try await makeStubbedClient().muteAsks(true, in: "g1")
        try sent("PATCH /games/g1/asks", ["notifications": "muted"])

        answer(200, #"{"gameId":"g1","role":"solver"}"#)
        let joined = try await makeStubbedClient().joinByAsk(gameId: "g1")
        XCTAssertEqual(joined, AskJoined(gameId: "g1", role: .solver))
        try sent("POST /games/g1/asks/join")
    }

    func test_everythingThatWaits_namesTheLastTag_andIsNotSentTwice_PROTOCOL12h() async throws {
        StubURLProtocol.installWithHeaders { _ in (200, ["ETag": #""t-1""#], Data(#"{"rooms":[]}"#.utf8)) }
        let first = try await makeStubbedClient().asks(ifNoneMatch: nil)
        XCTAssertEqual(first, .value(Asks(rooms: []), tag: #""t-1""#))
        XCTAssertNil(StubURLProtocol.recordedRequests.first?.headers["If-None-Match"])

        StubURLProtocol.installWithHeaders { _ in (304, ["ETag": #""t-1""#], Data()) }
        let again = try await makeStubbedClient().asks(ifNoneMatch: #""t-1""#)
        XCTAssertEqual(again, .unchanged)
        XCTAssertEqual(StubURLProtocol.recordedRequests.first?.headers["If-None-Match"], #""t-1""#)
    }
}
