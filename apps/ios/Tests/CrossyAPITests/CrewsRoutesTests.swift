import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// The crews and invitations routes (PROTOCOL.md section 12d) over the section 12 client: each one's
// method, path and body, what an empty 204 answers, the refusals that carry something, and the link's
// token, which no error may repeat.

private let secret = "AbCdEfGhIjKlMnOpQrSt_-"

@available(macOS 12.0, iOS 15.0, *)
final class CrewsRoutesTests: XCTestCase {
    private func request(
        file: StaticString = #filePath, line: UInt = #line
    ) throws -> RecordedRequest {
        XCTAssertEqual(StubURLProtocol.recordedRequests.count, 1, file: file, line: line)
        return try XCTUnwrap(StubURLProtocol.recordedRequests.first, file: file, line: line)
    }

    /// What was sent: `METHOD /path`, and the body.
    private func assertSent(
        _ call: String, _ body: NSDictionary? = nil, file: StaticString = #filePath,
        line: UInt = #line
    ) throws {
        let request = try request(file: file, line: line)
        XCTAssertEqual("\(request.method) \(request.path)", call, file: file, line: line)
        XCTAssertEqual(
            request.headers["Authorization"], "Bearer test-token", file: file, line: line)
        XCTAssertEqual(try request.body.map(jsonObject), body, file: file, line: line)
    }

    private func answer(_ status: Int, _ json: String) {
        let body = Data(json.utf8)
        StubURLProtocol.install { _ in (status, body) }
    }

    /// `{crew}`, with the crew of the shared fixture.
    private func answerWithACrew() throws {
        let data = try SharedRESTFixtures.data("crew-page")
        StubURLProtocol.install { _ in (200, data) }
    }

    // MARK: - Reading

    func test_crews_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("crews-list")
        StubURLProtocol.install { _ in (200, data) }
        let crews = try await makeStubbedClient().crews()
        XCTAssertEqual(crews.map(\.madeBy), ["u-maya"])
        try assertSent("GET /crews")
    }

    func test_aCrewsPage_andItsOlderPuzzles_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("crew-page")
        StubURLProtocol.install { _ in (200, data) }
        let page = try await makeStubbedClient().crew("c-1")
        XCTAssertEqual(page.games.count, 1)
        try assertSent("GET /crews/c-1")

        StubURLProtocol.install { _ in (200, data) }
        let older = try await makeStubbedClient().crewGames(
            "c-1", before: "2026-12-22T19:41:00.000Z")
        XCTAssertEqual(older.nextBefore, "2026-12-22T19:41:00.000Z")
        try assertSent("GET /crews/c-1/games")
        XCTAssertEqual(try request().queryValue("before"), "2026-12-22T19:41:00.000Z")
    }

    func test_aCrewsLaidPuzzles_aPageAtATime_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("crew-tiles")
        StubURLProtocol.install { _ in (200, data) }
        let first = try await makeStubbedClient().crewTiles("c-1", before: nil)
        XCTAssertEqual(first.stones?.map(\.number), [1, 12])
        try assertSent("GET /crews/c-1/tiles")
        XCTAssertNil(try request().queryValue("before"))

        StubURLProtocol.install { _ in (200, data) }
        _ = try await makeStubbedClient().crewTiles("c-1", before: 12)
        XCTAssertEqual(try request().queryValue("before"), "12")
    }

    // MARK: - Changing a crew

    func test_makingNamingAndAdding_answerTheCrew_PROTOCOL12d() async throws {
        let client = makeStubbedClient()
        try answerWithACrew()
        var answer = try await client.makeCrew(
            MakeCrewRequest(fromGameId: "g-1", people: ["u-theo"]))
        XCTAssertEqual(answer.crew.name, "Sunday crew")
        XCTAssertEqual(answer.puzzleIn, .unsaid)
        try assertSent("POST /crews", ["fromGameId": "g-1", "people": ["u-theo"]])

        try answerWithACrew()
        answer = try await client.addPeople(
            to: "c-1", AddPeopleRequest(fromGameId: "g-1", people: ["u-oskar"]))
        try assertSent("POST /crews/c-1/people", ["fromGameId": "g-1", "people": ["u-oskar"]])

        try answerWithACrew()
        let crew = try await client.nameCrew("c-1", nil)
        try assertSent("PATCH /crews/c-1", ["name": NSNull()])
        XCTAssertEqual(crew.brief.people.count, 1)
    }

    func test_theSwitchLeavingAndRemoving_answerNothing_PROTOCOL12d() async throws {
        let client = makeStubbedClient()
        answer(204, "")
        try await client.updateCrewMe("c-1", .invitations(on: false))
        try assertSent("PATCH /crews/c-1/me", ["invitations": "muted"])

        answer(204, "")
        try await client.updateCrewMe("c-1", .seen(.quiet))
        try assertSent("PATCH /crews/c-1/me", ["seen": "quiet"])

        answer(204, "")
        try await client.leaveCrew("c-1")
        try assertSent("DELETE /crews/c-1/me")

        answer(204, "")
        try await client.removePerson("u-theo", from: "c-1")
        try assertSent("DELETE /crews/c-1/people/u-theo")
    }

    func test_takingAPuzzleOut_namesTheCrew_andAnswersNothing_PROTOCOL12d() async throws {
        answer(204, "")
        try await makeStubbedClient().removePuzzle("g-1", from: "c-1")
        try assertSent("DELETE /crews/c-1/games/g-1")
    }

    /// No body, and the answer of `POST /crews/{id}/people`.
    func test_invitingACrewMidway_saysWhichCrewHasThePuzzle_PROTOCOL12d() async throws {
        let page = try JSONSerialization.jsonObject(with: SharedRESTFixtures.data("crew-page"))
        let crew = try XCTUnwrap((page as? [String: Any])?["crew"] as? [String: Any])
        func answer(_ puzzleIn: Any) throws {
            let body = try JSONSerialization.data(withJSONObject: ["crew": crew, "puzzleIn": puzzleIn])
            StubURLProtocol.install { _ in (200, body) }
        }
        try answer(crew.merging(["canRemovePuzzle": true]) { $1 })
        let mine = try await makeStubbedClient().inviteCrew("c-1", to: "g-1")
        try assertSent("POST /crews/c-1/games/g-1/invite")
        XCTAssertEqual(mine.puzzleIn, .crew(RoomCrew(brief: mine.crew.brief, canRemovePuzzle: true)))

        try answer(NSNull())
        let another = try await makeStubbedClient().inviteCrew("c-1", to: "g-1")
        XCTAssertEqual(another.puzzleIn, .nowhere)
    }

    func test_aNewLink_PROTOCOL12d() async throws {
        answer(200, #"{"link":"https://crossy.party/crew/\#(secret)"}"#)
        let link = try await makeStubbedClient().newCrewLink("c-1")
        XCTAssertEqual(link.address, "https://crossy.party/crew/\(secret)")
        try assertSent("POST /crews/c-1/link")
    }

    // MARK: - Coming in

    func test_comingIn_PROTOCOL12d() async throws {
        let client = makeStubbedClient()
        answer(200, #"{"crewId":"c-1"}"#)
        let crewId = try await client.joinCrew(token: XCTUnwrap(CrewToken(secret)))
        XCTAssertEqual(crewId, "c-1")
        try assertSent("POST /crews/join", ["token": secret])

        answer(200, #"{"gameId":"g-1","role":"solver"}"#)
        let game = try await client.joinCrewPuzzle("g-1", of: "c-1")
        XCTAssertEqual(game, JoinedGame(gameId: "g-1", role: .solver))
        try assertSent("POST /crews/c-1/games/g-1/join")

        answer(200, #"{"gameId":"g-1","role":"solver"}"#)
        let joined = try await client.joinInvitation("i-1")
        XCTAssertEqual(joined, .game(JoinedGame(gameId: "g-1", role: .solver)))
        try assertSent("POST /invitations/i-1/join")
    }

    func test_intoAPuzzleBeingMade_isTheWaitingRoom_orTheGameItBecame_PROTOCOL12d() async throws {
        let client = makeStubbedClient()
        answer(200, #"{"waitingRoomId":"w-1"}"#)
        let invited = try await client.joinInvitation("i-1")
        XCTAssertEqual(invited, .waitingRoom("w-1"))

        answer(200, #"{"waitingRoomId":"w-1"}"#)
        let wait = try await client.joinCrewSlop("w-1", of: "c-1")
        XCTAssertEqual(wait, .waitingRoom("w-1"))
        try assertSent("POST /crews/c-1/slop/w-1/join")

        answer(200, #"{"gameId":"g-1","role":"solver"}"#)
        let landed = try await client.joinCrewSlop("w-1", of: "c-1")
        XCTAssertEqual(landed, .game("g-1"))
    }

    func test_anInvitationThatIsOver_saysHow_PROTOCOL12d() async throws {
        answer(409, #"{"error":"INVITATION_ENDED","message":"m","how":"solved"}"#)
        do {
            _ = try await makeStubbedClient().joinInvitation("i-1")
            XCTFail("over")
        } catch let error as CrossyAPIError {
            XCTAssertEqual(error.apiCode, .invitationEnded)
            guard case .api(409, let envelope) = error else { return XCTFail("\(error)") }
            XCTAssertEqual(envelope.how, "solved")
        }
    }

    func test_startingForACrew_sendsItsId_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("create-game-response")
        StubURLProtocol.install { _ in (201, data) }
        _ = try await makeStubbedClient().createGame(
            CreateGameRequest(puzzleId: "p-1", crewId: "c-1"))
        try assertSent("POST /games", ["puzzleId": "p-1", "crewId": "c-1"])
    }

    // MARK: - The list and its tag

    func test_theInvitations_comeWithTheirTag_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("invitations")
        StubURLProtocol.installWithHeaders { _ in (200, ["ETag": #""t-1""#], data) }
        let read = try await makeStubbedClient().invitations(ifNoneMatch: nil)
        guard case .list(let list, let tag) = read else { return XCTFail("a list") }
        XCTAssertEqual(list.waiting.count, 3)
        XCTAssertEqual(tag, #""t-1""#)
        try assertSent("GET /invitations")
        XCTAssertNil(try request().headers["If-None-Match"])
    }

    func test_theSameInvitationsAgain_areNotSentTwice_PROTOCOL12d() async throws {
        StubURLProtocol.installWithHeaders { _ in (304, ["ETag": #""t-1""#], Data()) }
        let read = try await makeStubbedClient().invitations(ifNoneMatch: #""t-1""#)
        XCTAssertEqual(read, .unchanged)
        XCTAssertEqual(try request().headers["If-None-Match"], #""t-1""#)
    }

    func test_marks_PROTOCOL12d() async throws {
        answer(204, "")
        try await makeStubbedClient().markInvitation("i-1", .passed)
        try assertSent("PATCH /invitations/i-1", ["mark": "passed"])
    }

    // MARK: - The link, to anyone who holds it

    func test_aLinksView_isAskedAsNobody_soItReadsSignedOut_PROTOCOL12d() async throws {
        let data = try SharedRESTFixtures.data("crew-link-view")
        StubURLProtocol.install { _ in (200, data) }
        let client = makeStubbedClient(tokenProvider: NoSessionTokenProvider())
        let view = try await client.crewLinkView(XCTUnwrap(CrewToken(secret)))
        XCTAssertEqual(view.people.count, 2)
        let request = try request()
        XCTAssertEqual("\(request.method) \(request.path)", "GET /crews/link/\(secret)")
        XCTAssertNil(request.headers["Authorization"])
    }

    func test_aReplacedLink_saysSo_PROTOCOL12d() async throws {
        answer(410, #"{"error":"CREW_LINK_REPLACED","message":"m"}"#)
        do {
            _ = try await makeStubbedClient().crewLinkView(XCTUnwrap(CrewToken(secret)))
            XCTFail("replaced")
        } catch let error as CrossyAPIError {
            XCTAssertEqual(error.apiCode, .crewLinkReplaced)
        }
    }

    /// A `URLError` names the address it failed on, and an error is what gets logged.
    func test_noFailureRepeatsTheToken() async throws {
        let token = try XCTUnwrap(CrewToken(secret))
        let client = makeStubbedClient()
        let offline: StubURLProtocol.Handler = { request in
            let address = request.url.absoluteString
            throw URLError(
                .notConnectedToInternet, userInfo: [NSURLErrorFailingURLStringErrorKey: address])
        }
        let proxy: StubURLProtocol.Handler = { (502, Data($0.url.absoluteString.utf8)) }
        let wrong: StubURLProtocol.Handler = { _ in (200, Data("[]".utf8)) }
        for (handler, name) in [(offline, "offline"), (proxy, "proxy"), (wrong, "wrong")] {
            for ask in [
                { _ = try await client.crewLinkView(token) },
                { _ = try await client.joinCrew(token: token) },
            ] as [() async throws -> Void] {
                StubURLProtocol.install(handler)
                do {
                    try await ask()
                    XCTFail("\(name) must throw")
                } catch {
                    var printed = "\(error) \(error as NSError) \((error as NSError).userInfo)"
                    dump(error, to: &printed)
                    XCTAssertFalse(printed.contains(secret), "\(name): \(printed)")
                }
            }
        }
        // The code is still there to tell offline from the rest.
        StubURLProtocol.install(offline)
        do {
            _ = try await client.crewLinkView(token)
        } catch CrossyAPIError.transport(let underlying) {
            XCTAssertEqual((underlying as? URLError)?.code, .notConnectedToInternet)
        }
    }
}
