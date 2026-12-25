import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// An invitation answered from its notification (PROTOCOL.md section 12d, "On the phone"). The press can come
// before the app knows whose it is: a cold launch acts on it while GET /me is still out. Whichever is first,
// the person ends in the room, or on Rooms with what became of the invitation.

@MainActor
final class PressedInvitationTests: XCTestCase {
    private var server = CrewsStandIn()
    private var model: CrewsModel!
    private var went: [CrewDestination] = []
    private var roomsShown = 0

    override func setUp() async throws {
        server = CrewsStandIn()
        UserDefaults.standard.removePersistentDomain(forName: "PressedInvitationTests")
        model = CrewsModel(
            port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "PressedInvitationTests")!))
        (went, roomsShown) = ([], 0)
        model.onGo = { [unowned self] to, _ in went.append(to) }
        model.onShowInvitations = { [unowned self] in roomsShown += 1 }
        // The shell is up and in front, as on any launch, before the account has been read.
        model.expect("priya")
        model.stand(at: .home)
        model.inFront(true)
    }

    override func tearDown() async throws { model.forget() }

    private func settle() async {
        for _ in 0..<200 { await Task.yield() }
    }

    /// Runs `press` and the reading of the account in both orders, each with a fresh model.
    private func eachWay(
        features: [String] = ["crews"], _ press: () async -> Void, then check: (String) -> Void
    ) async throws {
        model.account("priya", features: features)
        await settle()
        await press()
        await settle()
        check("features first")
        let (list, joined, fails, crews) = (server.list, server.joined, server.listFails, server.crewList)
        try await tearDown()
        try await setUp()
        (server.list, server.joined, server.listFails, server.crewList) = (list, joined, fails, crews)
        await press()
        model.account("priya", features: features)
        await settle()
        check("press first")
    }

    private var drawn: [String] { (model.placement?.band?.groups ?? []).flatMap(\.cards).map(\.id) }

    func test_theAccountReadAfterTheAppIsInFront_stillHasItsInvitationsAskedFor() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.account("priya", features: ["crews"])
        await settle()
        XCTAssertEqual(drawn, ["p1"])
    }

    func test_anotherAccountAfterASignOut_hasItsInvitationsAskedFor() async {
        model.account("priya", features: ["crews"])
        await settle()
        model.forget()
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.account("maya", features: ["crews"])
        await settle()
        XCTAssertEqual(drawn, ["p1"])
    }

    func test_join_endsInTheRoom() async throws {
        server.joined = .success(.game(JoinedGame(gameId: "g", role: .solver)))
        try await eachWay {
            await model.join(invitation: "p1", fromNotification: true)
        } then: { order in
            XCTAssertEqual(went, [.room(gameId: "g")], order)
            XCTAssertEqual(roomsShown, 0, order)
            XCTAssertNil(model.message, order)
            XCTAssertTrue(model.isOn, order)
        }
    }

    func test_joinAPuzzleBeingMade_endsInTheWaitingRoom() async throws {
        server.joined = .success(.waitingRoom("w"))
        try await eachWay {
            await model.join(invitation: "w1", fromNotification: true)
        } then: { order in
            XCTAssertEqual(went, [.waitingRoom("w")], order)
            XCTAssertEqual(roomsShown, 0, order)
        }
    }

    /// Its notification can still be on the lock screen when the puzzle has landed, so where a press leads is
    /// asked for each time: the server answers whoever is in already as it did at first.
    func test_aPuzzleBeingMadePressedAgainOnceItHasLanded_leadsToTheGame_PROTOCOL12d() async {
        server.joined = .success(.waitingRoom("w"))
        model.account("priya", features: ["crews"])
        await settle()
        await model.join(invitation: "w1", fromNotification: true)
        server.joined = .success(.game(JoinedGame(gameId: "g", role: .solver)))
        await model.join(invitation: "w1", fromNotification: true)
        XCTAssertEqual(went, [.waitingRoom("w"), .room(gameId: "g")])
    }

    func test_joinACrew_endsOnItsPage_andIsAReasonForNotifications() async throws {
        server.joined = .success(.crew(crewId: "duo"))
        server.crewList = .success([Sample.crew("duo", [Sample.priya, Sample.theo])])
        // Before the join the server had no crew to send, which only the account read first can know.
        let joined = server.crewList
        server.crewList = .success([])
        try await eachWay {
            server.crewList = joined
            await model.join(invitation: "q1", fromNotification: true)
        } then: { order in
            XCTAssertEqual(went, [.crew(crewId: "duo")], order)
            XCTAssertNotNil(model.notificationReason, order)
        }
    }

    func test_joinOneThatIsOver_endsOnRooms_withTheReason() async throws {
        server.joined = .failure(CrewsFailure(.code(.invitationEnded), how: "solved"))
        // Nobody asks the person into anything else, so the account may have no crews at all.
        for features in [["crews"], []] {
            try await eachWay(features: features) {
                await model.join(invitation: "p1", fromNotification: true)
            } then: { order in
                XCTAssertEqual(went, [], order)
                XCTAssertEqual(roomsShown, 1, order)
                XCTAssertEqual(model.message?.text, Copy.crews.error.puzzleSolved, order)
            }
            try await tearDown()
            try await setUp()
            server.joined = .failure(CrewsFailure(.code(.invitationEnded), how: "solved"))
        }
    }

    func test_open_showsTheInvitationOnRooms() async throws {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.question("q1"))])
        try await eachWay {
            await model.open(invitation: "q1")
        } then: { order in
            XCTAssertEqual(roomsShown, 1, order)
            XCTAssertEqual(drawn, ["q1"], order)
            XCTAssertNil(model.message, order)
        }
    }

    func test_openOneThatIsNoLongerThere_saysSo() async throws {
        for features in [["crews"], []] {
            // Without the feature the route is not there.
            server.listFails = features.isEmpty ? .notOpen : nil
            try await eachWay(features: features) {
                await model.open(invitation: "q1")
            } then: { order in
                XCTAssertEqual(roomsShown, 1, order)
                XCTAssertEqual(model.message?.text, Copy.crews.error.withdrawn, order)
            }
            try await tearDown()
            try await setUp()
        }
    }

    func test_openWithNoNetwork_saysThat() async throws {
        server.listFails = .offline
        try await eachWay {
            await model.open(invitation: "q1")
        } then: { order in
            XCTAssertEqual(model.message?.text, Copy.common.errors.network, order)
        }
    }

    /// Somebody who said Not now and then pressed the notification wants to see the invitation.
    func test_openOneTheySaidNotNowTo_bringsItBack() async {
        server.list = Sample.list(
            passed: [PassedInvitation(invitation: Sample.question("q1"), keptUntil: nil)])
        model.account("priya", features: ["crews"])
        await settle()
        await model.open(invitation: "q1")
        XCTAssertEqual(server.calls("mark q1"), ["mark q1 waiting"])
    }

    func test_oneInvitationPressedInBothPlaces_isJoinedOnce() async {
        server.joined = .success(.game(JoinedGame(gameId: "g", role: .solver)))
        model.account("priya", features: ["crews"])
        await settle()
        let card = Task { [model] in _ = await model?.join(invitation: "p1") }
        let notification = Task { [model] in _ = await model?.join(invitation: "p1", fromNotification: true) }
        await card.value
        await notification.value
        XCTAssertEqual(server.calls("join "), ["join p1"])
        XCTAssertEqual(went, [.room(gameId: "g")])
        XCTAssertEqual(roomsShown, 0)
        // Its notification can still be on the lock screen, and leads to the same room.
        await model.join(invitation: "p1", fromNotification: true)
        XCTAssertEqual(server.calls("join "), ["join p1"])
        XCTAssertEqual(went, [.room(gameId: "g"), .room(gameId: "g")])
    }

    func test_notNowOnTheLockScreen_isGoneFromRoomsAtOnce_andSaysNothingThere() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.account("priya", features: ["crews"])
        await settle()
        XCTAssertEqual(drawn, ["p1"])
        model.inFront(false)
        server.list = Sample.list(passed: [PassedInvitation(invitation: Sample.puzzle("p1"), keptUntil: nil)])
        await model.notNow("p1", fromNotification: true)
        XCTAssertEqual(drawn, [])
        XCTAssertEqual(server.calls("mark p1 passed"), ["mark p1 passed"])
        XCTAssertNil(model.message)
        model.inFront(true)
        await settle()
        XCTAssertEqual(drawn, [])
        XCTAssertEqual(model.placement?.passed, ["p1"])
    }
}
