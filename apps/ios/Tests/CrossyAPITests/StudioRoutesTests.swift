import CrossyProtocol
import CrossyStudio
import Foundation
import XCTest

@testable import CrossyAPI

// The Studio's routes (PROTOCOL.md section 12c) over the section 12 client: each one's method, path,
// conditions and body, its refusals by code, and that no error it throws repeats a maker's work (INV-S11).

private let saved = Data(#"{"revision":8,"updatedAt":"2026-12-22T00:00:00.000Z"}"#.utf8)

@available(macOS 12.0, iOS 15.0, *)
final class StudioRoutesTests: XCTestCase {
    private let document = StudioDocument.create(
        NewPuzzle(rows: 3, cols: 3, preset: .mini, title: "SECRET", themeEntries: ["SECRET"]))

    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }

    private func sent(
        _ call: String, file: StaticString = #filePath, line: UInt = #line
    ) throws -> RecordedRequest {
        XCTAssertEqual(StubURLProtocol.recordedRequests.count, 1, file: file, line: line)
        let request = try XCTUnwrap(
            StubURLProtocol.recordedRequests.first, file: file, line: line)
        XCTAssertEqual("\(request.method) \(request.path)", call, file: file, line: line)
        XCTAssertEqual(
            request.headers["Authorization"], "Bearer test-token", file: file, line: line)
        return request
    }

    private func refusal(_ run: () async throws -> Void) async -> StudioRefusal? {
        do {
            try await run()
            return nil
        } catch {
            return error as? StudioRefusal
        }
    }

    // MARK: - Reading

    func test_theList_andTheTrash_PROTOCOL12c() async throws {
        answer(200, #"{"puzzles":[],"next":null}"#)
        let client = makeStubbedClient()
        _ = try await client.studioPuzzles()
        XCTAssertEqual(try sent("GET /studio/puzzles").queryItems, [])

        answer(200, #"{"puzzles":[],"next":"more"}"#)
        let page = try await client.studioPuzzles(trash: true, limit: 100, cursor: "a+b/c=&d")
        XCTAssertEqual(page.next, "more")
        let request = try sent("GET /studio/puzzles")
        XCTAssertEqual(request.queryValue("trash"), "1")
        XCTAssertEqual(request.queryValue("limit"), "100")
        XCTAssertEqual(request.queryValue("cursor"), "a+b/c=&d")
        // A plus in a query is read as a space by the server.
        XCTAssertFalse(request.url.absoluteString.contains("+"), request.url.absoluteString)
    }

    func test_opening_PROTOCOL12c_INVS15() async throws {
        let client = makeStubbedClient()
        answer(
            200,
            #"{"id":"p-1","revision":7,"createdAt":"a","updatedAt":"b","document":{"n":9007199254740993}}"#
        )
        guard case .opened(let opened) = try await client.openStudioPuzzle("p-1") else {
            return XCTFail("opened")
        }
        XCTAssertEqual(opened.revision, 7)
        XCTAssertEqual(opened.document.text, #"{"n":9007199254740993}"#, "as it was sent")
        XCTAssertNil(try sent("GET /studio/puzzles/p-1").headers["If-None-Match"])

        answer(304, "")
        let again = try await client.openStudioPuzzle("p-1", known: 7)
        XCTAssertEqual(again, .unchanged)
        XCTAssertEqual(
            try sent("GET /studio/puzzles/p-1").headers["If-None-Match"], #""r7""#)
    }

    func test_versionsAndEditions_PROTOCOL12c() async throws {
        let client = makeStubbedClient()
        answer(200, #"{"versions":[],"next":null}"#)
        _ = try await client.studioVersions("p-1", cursor: "c")
        XCTAssertEqual(try sent("GET /studio/puzzles/p-1/versions").queryValue("cursor"), "c")

        answer(200, #"{"editions":[]}"#)
        let editions = try await client.studioEditions("p-1")
        XCTAssertEqual(editions, [])
        _ = try sent("GET /studio/puzzles/p-1/editions")

        answer(
            200,
            #"{"id":"v","kind":"edition","name":null,"revision":3,"createdAt":"a","progress":{"squares":9,"filled":9,"entries":6,"clued":6},"document":{"n":1.50}}"#
        )
        let version = try await client.openStudioVersion("p-1", "v")
        XCTAssertEqual(version.version.kind, .edition)
        XCTAssertEqual(version.document.text, #"{"n":1.50}"#, "as it was kept")
        _ = try sent("GET /studio/puzzles/p-1/versions/v")
    }

    func test_withdrawing_PROTOCOL12c() async throws {
        let client = makeStubbedClient()
        answer(
            200,
            #"{"edition":{"number":2,"puzzleId":"z","change":"clues","revision":7,"publishedAt":"a","withdrawnAt":"b"}}"#
        )
        let edition = try await client.withdrawStudioEdition("p-1", number: 2)
        XCTAssertEqual(edition.withdrawnAt, "b")
        _ = try sent("POST /studio/puzzles/p-1/editions/2/withdraw")

        answer(404, #"{"error":"EDITION_NOT_FOUND","message":"m"}"#)
        let refused = await refusal { _ = try await client.withdrawStudioEdition("p-1", number: 3) }
        XCTAssertEqual(refused?.code, .editionNotFound)
    }

    // MARK: - Saving

    private func body(_ request: RecordedRequest) throws -> JSONValue {
        try XCTUnwrap(JSONValue(parsing: XCTUnwrap(request.body)))
    }

    func test_aCreateNamesNothingBeforeIt_PROTOCOL12c() async throws {
        StubURLProtocol.install { _ in (201, saved) }
        let answer = try await makeStubbedClient().createStudioPuzzle("p-1", document)
        XCTAssertEqual(answer.revision, 8)
        let request = try sent("PUT /studio/puzzles/p-1")
        XCTAssertEqual(request.headers["If-None-Match"], "*")
        XCTAssertNil(request.headers["If-Match"])
        XCTAssertEqual(try body(request), putPuzzleBody(document))
    }

    func test_aSaveNamesTheRevisionItStartedFrom_PROTOCOL12c_INVS6() async throws {
        StubURLProtocol.install { _ in (200, saved) }
        _ = try await makeStubbedClient().saveStudioPuzzle("p-1", document, from: 7)
        var request = try sent("PUT /studio/puzzles/p-1")
        XCTAssertEqual(request.headers["If-Match"], #""r7""#)
        XCTAssertNil(request.headers["If-None-Match"])
        XCTAssertEqual(try body(request), putPuzzleBody(document))

        StubURLProtocol.install { _ in (200, saved) }
        _ = try await makeStubbedClient().saveStudioPuzzle(
            "p-1", document, from: 7, keepingPrevious: true)
        request = try sent("PUT /studio/puzzles/p-1")
        XCTAssertEqual(try body(request), putPuzzleBody(document, keepingPrevious: true))
    }

    func test_aSaveThatLostTheRace_saysWhereThePuzzleStands_INVS6() async throws {
        answer(412, #"{"error":"REVISION_MISMATCH","message":"m","revision":9}"#)
        let refused = await refusal {
            _ = try await makeStubbedClient().saveStudioPuzzle("p-1", document, from: 7)
        }
        XCTAssertEqual(refused?.code, .revisionMismatch)
        XCTAssertEqual(refused?.revision, 9)
    }

    func test_theTrash_PROTOCOL12c() async throws {
        let client = makeStubbedClient()
        answer(204, "")
        try await client.deleteStudioPuzzle("p-1")
        _ = try sent("DELETE /studio/puzzles/p-1")

        StubURLProtocol.install { _ in (200, saved) }
        let back = try await client.undeleteStudioPuzzle("p-1")
        XCTAssertEqual(back.revision, 8)
        _ = try sent("POST /studio/puzzles/p-1/undelete")

        answer(409, #"{"error":"PUZZLE_DELETED","message":"m"}"#)
        let refused = await refusal { _ = try await client.openStudioPuzzle("p-1") }
        XCTAssertEqual(refused?.code, .puzzleDeleted)
    }

    // MARK: - Publishing

    func test_publishing_namesThePressAndTheRevision_PROTOCOL12c() async throws {
        answer(
            201,
            #"{"edition":{"number":1,"puzzleId":"z","change":"first","revision":7,"publishedAt":"a","withdrawnAt":null}}"#
        )
        let key = try XCTUnwrap(UUID(uuidString: "5B0C8A4E-0000-4000-8000-000000000001"))
        let published = try await makeStubbedClient().publishStudioPuzzle(
            "p-1", revision: 7, key: key)
        XCTAssertFalse(published.unchanged)
        XCTAssertEqual(published.edition.puzzleId, "z")
        let request = try sent("POST /studio/puzzles/p-1/editions")
        XCTAssertEqual(
            request.headers["Idempotency-Key"], "5b0c8a4e-0000-4000-8000-000000000001")
        XCTAssertEqual(try body(request).text, #"{"revision":7}"#)
    }

    func test_aPuzzleThatIsNotReady_saysWhy_INVS12() async throws {
        answer(
            422,
            #"{"error":"NOT_PUBLISHABLE","message":"m","errors":[{"code":"SQUARE_EMPTY","squares":[2]}]}"#
        )
        let refused = await refusal {
            _ = try await makeStubbedClient().publishStudioPuzzle("p-1", revision: 7, key: UUID())
        }
        XCTAssertEqual(refused?.errors.first?.problem, .squareEmpty)
    }

    // MARK: - Failures that are not the Studio's own

    func test_section12sFailuresStayWhatTheyAre() async throws {
        let client = makeStubbedClient()
        answer(401, #"{"error":"UNAUTHORIZED","message":"m"}"#)
        do {
            _ = try await client.studioPuzzles()
            XCTFail("401")
        } catch let error as CrossyAPIError {
            XCTAssertEqual(error.apiCode, .unauthorized)
        }
        // An account without the feature: a 404 with no code.
        answer(404, "404 Not Found")
        do {
            _ = try await client.createStudioPuzzle("p-1", document)
            XCTFail("404")
        } catch CrossyAPIError.invalidResponse(let status) {
            XCTAssertEqual(status, 404)
        }
        let limited = Data(#"{"error":"RATE_LIMITED","message":"m"}"#.utf8)
        StubURLProtocol.installWithHeaders { _ in (429, ["Retry-After": "12"], limited) }
        do {
            _ = try await client.saveStudioPuzzle("p-1", document, from: 1)
            XCTFail("429")
        } catch let error as CrossyAPIError {
            XCTAssertEqual(error.retryAfterSeconds, 12)
        }
    }

    // MARK: - INV-S11

    func test_noFailureRepeatsAMakersWork_INVS11() async throws {
        let client = makeStubbedClient()
        let document = document
        let address = #"{"error":"DOCUMENT_INVALID","message":"m","problems":[{"rule":"D6","at":"ans/SECRET"}]}"#
        let answers: [(Int, String)] = [
            (200, #"{"SECRET":{"document":"SECRET"}}"#), (200, "SECRET"), (422, address),
            (502, "SECRET"),
        ]
        let calls: [() async throws -> Void] = [
            { _ = try await client.openStudioPuzzle("p-1") },
            { _ = try await client.saveStudioPuzzle("p-1", document, from: 1) },
            { _ = try await client.studioPuzzles() },
        ]
        for (status, body) in answers {
            for call in calls {
                answer(status, body)
                do {
                    try await call()
                    XCTFail("\(status) must throw")
                } catch {
                    var printed = "\(error) \(error as NSError) \((error as NSError).userInfo)"
                    printed += error.localizedDescription
                    dump(error, to: &printed)
                    XCTAssertFalse(printed.contains("SECRET"), printed)
                }
            }
        }
        StubURLProtocol.install { _ in throw URLError(.notConnectedToInternet) }
        do {
            _ = try await client.saveStudioPuzzle("p-1", document, from: 1)
            XCTFail("offline must throw")
        } catch {
            XCTAssertFalse("\(error) \((error as NSError).userInfo)".contains("SECRET"))
        }
    }
}
