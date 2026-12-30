import CrossyStudio
import CrossyStudioAccount
import Foundation
import XCTest

@testable import CrossyAPI

// What each call sends and what each answer means, by PROTOCOL.md section 12c. The cases of
// apps/web/src/studio/account/httpAccount.test.ts and httpPublishing.test.ts that have a caller here.

private let time = "2026-12-21T10:00:00.250Z"
private let at = 1_797_847_200_250
private let saved = #"{"revision":4,"updatedAt":"\#(time)"}"#

/// Answers in the order they are asked for, and a 500 after the last.
private final class Answers: @unchecked Sendable {
    typealias Answer = (status: Int, headers: [String: String], body: Data)
    private let lock = NSLock()
    private var left: [Answer?] = []

    func add(_ status: Int, _ body: String = "", _ headers: [String: String] = [:]) {
        lock.withLock { left.append((status, headers, Data(body.utf8))) }
    }
    func addNone() { lock.withLock { left.append(nil) } }
    func next() throws -> Answer {
        let answer = lock.withLock { left.isEmpty ? (500, [:], Data()) : left.removeFirst() }
        guard let answer else { throw URLError(.notConnectedToInternet) }
        return answer
    }
}

/// Who is signed in, and what happens while a token is fetched.
@MainActor
private final class Person {
    var id: String? = "me"
}

private struct Tokens: BearerTokenProviding {
    var meanwhile: @MainActor @Sendable () -> Void = {}
    func currentToken() async throws -> String {
        await meanwhile()
        return "t"
    }
    func refreshedToken() async throws -> String { throw SignedOutError() }
}

@MainActor
final class StudioAccountHTTPTests: XCTestCase {
    private let answers = Answers()
    private let person = Person()
    private let document = StudioDocument.create(
        NewPuzzle(rows: 3, cols: 3, preset: .mini, title: "Pets"))
    private let key = UUID()

    override func setUp() async throws {
        let answers = answers
        StubURLProtocol.installWithHeaders { _ in try answers.next() }
    }

    private func port(_ tokens: Tokens = Tokens(), wait: Int = 30_000) -> StudioAccountHTTP {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubURLProtocol.self]
        return StudioAccountHTTP(
            account: "me", baseURL: URL(string: "https://api.test")!, tokens: tokens,
            signedIn: { [person] in person.id }, session: URLSession(configuration: configuration),
            wait: wait)
    }
    private lazy var mine = port()
    private var calls: [RecordedRequest] { StubURLProtocol.recordedRequests }

    private func refuse(_ status: Int, _ code: String, _ headers: [String: String] = [:]) {
        answers.add(status, #"{"error":"\#(code)","message":""}"#, headers)
    }
    private func save() async -> AccountAnswer {
        await mine.save("p", document, from: 3, keepPrevious: false)
    }

    // MARK: a maker's account

    func test_createsAndSaves_byTheRevisionTheyStartedFrom_INVS6() async {
        answers.add(201, #"{"revision":1,"updatedAt":"\#(time)"}"#)
        let created = await mine.create("p", document)
        XCTAssertEqual(created, .saved(revision: 1))
        // The revision is the body's. A proxy may have changed the tag.
        answers.add(200, saved, ["ETag": #"W/"r99""#])
        let answer = await save()
        XCTAssertEqual(answer, .saved(revision: 4))
        answers.add(200, saved)
        _ = await mine.save("p", document, from: 3, keepPrevious: true)
        XCTAssertEqual(calls.map { $0.headers["If-None-Match"] }, ["*", nil, nil])
        XCTAssertEqual(calls.map { $0.headers["If-Match"] }, [nil, #""r3""#, #""r3""#])
        let bodies = calls.map { String(decoding: $0.body ?? Data(), as: UTF8.self) }
        XCTAssertEqual(bodies.map { $0.contains(#""keepPrevious":"clash""#) }, [false, false, true])
    }

    func test_opensAPuzzle_orHearsThatItIsWhereItWas() async {
        let body = #"{"id":"p","revision":4,"createdAt":"\#(time)","updatedAt":"\#(time)","document":"#
        answers.add(200, body + document.json.text + "}")
        let opened = await mine.open("p", known: 3)
        let held = Held(revision: 4, document: document)
        XCTAssertEqual(opened, .opened(held, savedAt: at, createdAt: at))
        answers.add(304)
        let again = await mine.open("p", known: 4)
        XCTAssertEqual(again, .unchanged)
        // From a newer Crossy (INV-S9), and one that does not read.
        answers.add(200, body + #"{"schemaVersion":99}}"#)
        let newer = await mine.open("p", known: nil)
        XCTAssertEqual(newer, .tooNew)
        answers.add(200, body + "7}")
        let damaged = await mine.open("p", known: nil)
        XCTAssertEqual(damaged, .none(.offline()))
    }

    func test_readsEveryPageOfTheList_andThePictureWithoutItsLetters() async {
        func row(_ id: String, _ more: String = "") -> String {
            #"""
            {"id":"\#(id)","title":" Pets ","rows":2,"cols":3,"preset":"custom",
            "progress":{"squares":4,"filled":1,"entries":1,"clued":0},"picture":["o.#","_.."],
            "revision":4,"editions":0,"published":true,"createdAt":"\#(time)",
            "updatedAt":"2026-12-21T10:00:00Z"\#(more)}
            """#
        }
        answers.add(200, #"{"puzzles":[\#(row("p"))],"next":"a/b"}"#)
        answers.add(200, #"{"puzzles":[\#(row("q", #","deletedAt":"\#(time)""#))],"next":null}"#)
        let summary = PuzzleSummary(
            title: "Pets", rows: 2, cols: 3, blocks: [2, 3], filled: [0], openSquares: 4)
        func puzzle(_ id: String, _ deletedAt: Int? = nil) -> ListedPuzzle {
            ListedPuzzle(
                id: id, summary: summary, revision: 4, createdAt: at, savedAt: at - 250,
                deletedAt: deletedAt, isPublished: true)
        }
        let deleted = await mine.list(.deleted)
        XCTAssertEqual(deleted, .success([puzzle("p"), puzzle("q", at)]))
        XCTAssertEqual(calls.map { $0.queryValue("cursor") }, [nil, "a/b"])
        XCTAssertEqual(calls.map { $0.queryValue("trash") }, ["1", "1"])
        answers.add(200, #"{"puzzles":[],"next":"more"}"#)
        answers.add(503)
        let kept = await mine.list(.kept)
        XCTAssertEqual(kept, .failure(.offline()))
    }

    func test_deletesAndRestores() async {
        answers.add(204)
        let removed = await mine.remove("p")
        XCTAssertEqual(removed, .removed)
        answers.add(200, saved)
        let restored = await mine.restore("p")
        XCTAssertEqual(restored, .restored)
        refuse(404, "STUDIO_PUZZLE_NOT_FOUND")
        let gone = await mine.remove("p")
        XCTAssertEqual(gone, .gone)
    }

    func test_saysSoWhenAFullAccountTakesNoPuzzleOutOfTheTrash() async {
        refuse(422, "LIMIT_REACHED")
        let full = await mine.restore("p")
        XCTAssertEqual(full, .refused(.tooMany))
        refuse(422, "SOMETHING_NEW")
        let other = await mine.restore("p")
        XCTAssertEqual(other, .none(.offline()))
    }

    func test_whatARefusedSaveMeans() async {
        let meanings: [(Int, String, AccountAnswer)] = [
            (409, "PUZZLE_DELETED", .deleted),
            (404, "STUDIO_PUZZLE_NOT_FOUND", .gone),
            (412, "REVISION_MISMATCH", .changedElsewhere),
            (409, "SCHEMA_TOO_OLD", .tooNew),
            (422, "SCHEMA_UNKNOWN", .tooNew),
            (413, "DOCUMENT_TOO_LARGE", .refused(.tooLarge)),
            (422, "LIMIT_REACHED", .refused(.tooMany)),
            (422, "DOCUMENT_INVALID", .refused(.other)),
            (409, "PUZZLE_EXISTS", .refused(.other)),
            (422, "SOMETHING_NEW", .refused(.other)),
            (403, "FULL_ACCOUNT_REQUIRED", .none(.notSignedIn)),
        ]
        for (status, code, meaning) in meanings {
            refuse(status, code)
            let answer = await save()
            XCTAssertEqual(answer, meaning, code)
        }
    }

    func test_aMakerWithoutTheFeatureIsRefused_andAMissingRouteIsNotAMissingPuzzle() async {
        answers.add(404, #"{"message":"Not Found"}"#)
        let created = await mine.create("p", document)
        XCTAssertEqual(created, .refused(.other))
        // An API that is older than this app. The puzzle must not be taken for gone.
        for _ in 0..<4 { answers.add(404) }
        let others = [
            await save(), await mine.open("p", known: 3), await mine.remove("p"),
            await mine.restore("p"),
        ]
        XCTAssertEqual(others, Array(repeating: .none(.offline()), count: 4))
    }

    func test_waitsWhenTheServerIsDown_slow_orAsksForTime() async {
        answers.addNone()
        answers.add(502)
        answers.add(200, "<html>")
        for _ in 0..<3 {
            let answer = await save()
            XCTAssertEqual(answer, .none(.offline()))
        }
        refuse(429, "RATE_LIMITED", ["Retry-After": "12"])
        let limited = await save()
        XCTAssertEqual(limited, .none(.offline(retryAfter: 12_000)))
        StubURLProtocol.install { _ in
            Thread.sleep(forTimeInterval: 0.3)
            return (200, Data(saved.utf8))
        }
        let slow = await port(wait: 20).open("p", known: nil)
        XCTAssertEqual(slow, .none(.offline()))
    }

    func test_sendsNothingForAMakerWhoIsNotTheOneSignedIn_INVS10() async {
        answers.add(401)
        let expired = await save()
        XCTAssertEqual(expired, .none(.notSignedIn))
        XCTAssertEqual(calls.count, 1)
        for someone in ["other", nil] {
            person.id = someone
            let answers = [
                await save(), await mine.create("p", document), await mine.open("p", known: nil),
            ]
            XCTAssertEqual(answers, Array(repeating: .none(.notSignedIn), count: 3))
            let list = await mine.list(.kept)
            XCTAssertEqual(list, .failure(.notSignedIn))
            let published = await mine.publish("p", revision: 1, key: key)
            XCTAssertEqual(published, .failure(.notSignedIn))
            let room = await mine.startRoom("z")
            XCTAssertEqual(room, .failure(.notSignedIn))
        }
        // Someone else signs in while the token is being fetched.
        person.id = "me"
        let changing = port(Tokens(meanwhile: { [person] in person.id = "other" }))
        let answer = await changing.save("p", document, from: 3, keepPrevious: false)
        XCTAssertEqual(answer, .none(.notSignedIn))
        XCTAssertEqual(calls.count, 1)
    }

    // MARK: publishing

    private func edition(_ withdrawn: String = "null") -> String {
        #"{"number":2,"puzzleId":"z","change":"clues","revision":7,"publishedAt":"\#(time)","withdrawnAt":\#(withdrawn)}"#
    }
    private func published(_ withdrawnAt: Int? = nil) -> PublishedEdition {
        PublishedEdition(
            number: 2, puzzleId: "z", revision: 7, publishedAt: at, withdrawnAt: withdrawnAt)
    }
    private func publish() async -> Result<PublishAnswer, NoAnswer> {
        await mine.publish("p", revision: 7, key: key)
    }

    func test_publishesARevisionUnderOneKey_andTellsANewEditionFromTheSameOne() async {
        answers.add(201, #"{"edition":\#(edition())}"#)
        let first = await publish()
        XCTAssertEqual(first, .success(.published(published(), unchanged: false)))
        answers.add(200, #"{"edition":\#(edition()),"unchanged":true}"#)
        let again = await publish()
        XCTAssertEqual(again, .success(.published(published(), unchanged: true)))
        XCTAssertEqual(Set(calls.map { $0.headers["Idempotency-Key"] }).count, 1)
        XCTAssertEqual(calls[0].path, "/studio/puzzles/p/editions")
        XCTAssertEqual(calls[0].body, Data(#"{"revision":7}"#.utf8))
    }

    func test_whatARefusedPublishMeans() async {
        let meanings: [(Int, String, Result<PublishAnswer, NoAnswer>)] = [
            (412, "REVISION_MISMATCH", .success(.movedOn)),
            (409, "PUZZLE_DELETED", .success(.deleted)),
            (404, "STUDIO_PUZZLE_NOT_FOUND", .success(.gone)),
            (422, "SCHEMA_UNKNOWN", .success(.tooNew)),
            (422, "NOT_PUBLISHABLE", .success(.notReady)),
            (429, "RATE_LIMITED", .success(.tooOften)),
            (403, "FULL_ACCOUNT_REQUIRED", .failure(.notSignedIn)),
            (500, "INTERNAL", .failure(.offline())),
        ]
        for (status, code, meaning) in meanings {
            refuse(status, code)
            let answer = await publish()
            XCTAssertEqual(answer, meaning, code)
        }
        // What the feature's guard says.
        answers.add(404, #"{"message":"Not Found"}"#)
        let answer = await publish()
        XCTAssertEqual(answer, .success(.notAllowed))
    }

    func test_listsAndWithdrawsEditions() async {
        answers.add(200, #"{"editions":[\#(edition()),\#(edition(#""\#(time)""#))]}"#)
        let listed = await mine.editions("p")
        XCTAssertEqual(listed, .success(.listed([published(), published(at)])))
        answers.add(200, #"{"edition":\#(edition(#""\#(time)""#))}"#)
        let withdrawn = await mine.withdraw("p", number: 2)
        XCTAssertEqual(withdrawn, .success(.withdrawn(published(at))))
        refuse(404, "EDITION_NOT_FOUND")
        let gone = await mine.withdraw("p", number: 2)
        XCTAssertEqual(gone, .success(.gone))
    }

    func test_findsTheVersionKeptAtPublishing() async {
        func version(_ id: String, _ kind: String, _ revision: Int, _ more: String = "") -> String {
            #"""
            {"id":"\#(id)","kind":"\#(kind)","name":null,"revision":\#(revision),
            "createdAt":"\#(time)","progress":{"squares":9,"filled":5,"entries":6,"clued":1}\#(more)}
            """#
        }
        let first = [version("a", "clash", 7), version("b", "edition", 9)].joined(separator: ",")
        answers.add(200, #"{"versions":[\#(first)],"next":"more"}"#)
        answers.add(200, #"{"versions":[\#(version("c", "edition", 7))],"next":null}"#)
        answers.add(200, version("c", "edition", 7, #","document":\#(document.json.text)"#))
        let found = await mine.published("p", revision: 7)
        XCTAssertEqual(found, .success(document))
        XCTAssertEqual(calls.map(\.path).last, "/studio/puzzles/p/versions/c")
        answers.add(200, #"{"versions":[],"next":null}"#)
        let none = await mine.published("p", revision: 7)
        XCTAssertEqual(none, .success(nil))
    }

    func test_startsARoom_andFindsTheMakersNewestOneStillGoing() async {
        answers.add(
            201,
            #"{"gameId":"g","inviteCode":"ABC","puzzleId":"z","name":null,"createdBy":"me","role":"host"}"#
        )
        let started = await mine.startRoom("z")
        XCTAssertEqual(started, .success(Room(gameId: "g", code: "ABC")))
        refuse(404, "PUZZLE_NOT_FOUND")
        let refused = await mine.startRoom("z")
        XCTAssertEqual(refused, .success(nil))

        func game(
            _ id: String, by: String = "me", at: String = time, of puzzle: String = "z",
            _ more: String = ""
        ) -> String {
            #"""
            {"gameId":"\#(id)","name":null,"role":"host","memberCount":1,"createdBy":"\#(by)","createdAt":"\#(at)",
            "inviteCode":"code-\#(id)","puzzle":{"puzzleId":"\#(puzzle)","rows":3,"cols":3,"title":null}\#(more)}
            """#
        }
        let games = [
            game("theirs", by: "other"), game("done", #","completedAt":"\#(time)""#),
            game("ended", #","abandonedAt":"\#(time)""#), game("another", of: "y"),
            game("old", at: "2026-12-01T00:00:00Z"), game("new"),
        ]
        answers.add(200, #"{"games":[\#(games.joined(separator: ","))]}"#)
        let found = await mine.room("z")
        XCTAssertEqual(found, .success(Room(gameId: "new", code: "code-new")))
        answers.add(200, #"{"games":[]}"#)
        let none = await mine.room("z")
        XCTAssertEqual(none, .success(nil))
    }
}
