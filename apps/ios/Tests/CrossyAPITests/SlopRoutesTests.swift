import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// The Slop routes (PROTOCOL.md section 12e) over the section 12 client: each one's method, path and body, the
// tag, the refusals that carry something, and the link's token, which no error may repeat.

private let secret = "AbCdEfGhIjKlMnOpQrSt_-"
private let waitingRoom = """
    {"waitingRoomId":"w1","link":"https://crossy.party/slop/\(secret)","host":"u1","people":[],"gameId":null,
     "ask":{"askId":"a1","size":9,"level":"medium","askedAt":"2026-12-22T20:00:00.000Z","usuallySeconds":null,
     "state":"queued","why":null,"ahead":0,"words":"ham","wordsPrivate":false,"namesSomeone":false,"title":null,
     "idea":null,"turned":null,"tries":[],"mask":null,"entries":null}}
    """

@available(macOS 12.0, iOS 15.0, *)
final class SlopRoutesTests: XCTestCase {
    private func assertSent(
        _ call: String, _ body: NSDictionary? = nil, signedIn: Bool = true, file: StaticString = #filePath, line: UInt = #line
    ) throws {
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first, file: file, line: line)
        XCTAssertEqual("\(request.method) \(request.path)", call, file: file, line: line)
        XCTAssertEqual(request.headers["Authorization"], signedIn ? "Bearer test-token" : nil, file: file, line: line)
        XCTAssertEqual(try request.body.map(jsonObject), body, file: file, line: line)
    }
    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }

    func test_asking_PROTOCOL12e() async throws {
        let client = makeStubbedClient()
        answer(200, #"{"can":true,"why":null,"nextAt":null,"left":1}"#)
        let asking = try await client.slopAsking()
        XCTAssertEqual(asking.left, 1)
        try assertSent("GET /slop/asking")

        let ask = AskSlopRequest(words: "ham", size: 9, level: .medium, keepsWords: false)
        let body: NSDictionary = ["words": "ham", "size": 9, "level": "medium"]
        answer(201, waitingRoom)
        let room = try await client.askSlop(ask)
        XCTAssertEqual(room.waitingRoomId, "w1")
        try assertSent("POST /slop/rooms", body)

        answer(200, waitingRoom)
        _ = try await client.askSlop(ask, in: "w1")
        try assertSent("POST /slop/rooms/w1/asks", body)
    }

    func test_aWaitingRoom_comesWithItsTag_andIsNotSentTwice_PROTOCOL12e() async throws {
        let client = makeStubbedClient()
        StubURLProtocol.installWithHeaders { _ in (200, ["ETag": #""t-1""#], Data(waitingRoom.utf8)) }
        guard case .wait(let wait, let tag) = try await client.slopWait("w1", ifNoneMatch: nil) else {
            return XCTFail("a waiting room")
        }
        XCTAssertEqual(wait.ask.words, "ham")
        XCTAssertEqual(tag, #""t-1""#)
        try assertSent("GET /slop/rooms/w1")

        StubURLProtocol.installWithHeaders { _ in (304, ["ETag": #""t-1""#], Data()) }
        let again = try await client.slopWait("w1", ifNoneMatch: tag)
        XCTAssertEqual(again, .unchanged)
        XCTAssertEqual(StubURLProtocol.recordedRequests.first?.headers["If-None-Match"], #""t-1""#)
    }

    func test_whatAPersonDoesInIt_PROTOCOL12e() async throws {
        let client = makeStubbedClient()
        answer(204, "")
        try await client.startSlop(at: 14, in: "w1")
        try assertSent("PATCH /slop/rooms/w1/me", ["start": 14])
        answer(204, "")
        try await client.keepSlopWords(true, of: "a1")
        try assertSent("PATCH /slop/asks/a1", ["wordsPrivate": true])
        answer(200, waitingRoom)
        _ = try await client.stopSlop(in: "w1")
        try assertSent("DELETE /slop/rooms/w1/ask")
    }

    func test_theLink_isReadAsNobody_andJoinedAsSomebody_PROTOCOL12e() async throws {
        let token = try XCTUnwrap(SlopToken(secret))
        answer(200, #"{"state":"waiting","host":"Mara","people":["Mara"],"title":null,"words":null,"wordsPrivate":false}"#)
        let view = try await makeStubbedClient(tokenProvider: NoSessionTokenProvider()).slopLinkView(token)
        XCTAssertEqual(view.state, .waiting)
        try assertSent("GET /slop/link/\(secret)", signedIn: false)

        answer(200, #"{"waitingRoomId":"w1"}"#)
        let joined = try await makeStubbedClient().joinSlop(token)
        XCTAssertEqual(joined, .waitingRoom("w1"))
        try assertSent("POST /slop/link/\(secret)/join")
    }

    func test_aRefusal_carriesWhatItsCodeNames_PROTOCOL12e() async throws {
        answer(429, #"{"error":"SLOP_DAY_FULL","message":"m","nextAt":"2026-12-23T04:10:00.000Z"}"#)
        do {
            _ = try await makeStubbedClient().askSlop(AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false))
            XCTFail("full")
        } catch CrossyAPIError.rateLimited(_, let envelope) {
            XCTAssertEqual(envelope.code, .slopDayFull)
            XCTAssertEqual(envelope.nextAt, "2026-12-23T04:10:00.000Z")
        }
    }

    /// A `URLError` names the address it failed on, and an error is what gets logged.
    func test_noFailureRepeatsTheToken() async throws {
        let token = try XCTUnwrap(SlopToken(secret))
        StubURLProtocol.install { request in
            throw URLError(
                .notConnectedToInternet, userInfo: [NSURLErrorFailingURLStringErrorKey: request.url.absoluteString])
        }
        let client = makeStubbedClient()
        for call in [{ _ = try await client.slopLinkView(token) }, { _ = try await client.joinSlop(token) }] {
            do {
                try await call()
                XCTFail("offline")
            } catch { XCTAssertFalse("\(error) \(String(reflecting: error))".contains(secret)) }
        }
    }
}
