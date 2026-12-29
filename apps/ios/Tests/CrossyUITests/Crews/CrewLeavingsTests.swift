import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// A crew that is left is gone from the screen at once, and the server hears of it when the time to undo it
// has passed, or sooner when the app may not be there later (design/crews/ARCHITECTURE.md section 8). The
// twin of the web's leaving.test.ts and keeping.test.tsx.

@MainActor
final class CrewLeavingsTests: XCTestCase {
    private let server = CrewsStandIn()
    private let clock = HandClock()
    private let sun = Sample.crew("sun")
    private let duo = Sample.crew("duo", name: "Lunch minis")
    private let link = CrewLink(address: "https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA")
    private var awake = 0
    private var heard: [String] = []
    private var open: [CrewsModel] = []

    override func tearDown() async throws {
        for model in open { model.forget() }
        await clock.pass(.zero)
    }

    private func model(undoFor: Duration = .seconds(8)) async -> CrewsModel {
        server.crewList = .success([sun, duo])
        UserDefaults.standard.removePersistentDomain(forName: "CrewLeavingsTests")
        let model = CrewsModel(
            port: server, stands: { _ in undoFor },
            stayAwake: { [unowned self] in
                self.awake += 1
                return { self.awake -= 1 }
            },
            sleep: clock.sleep, announce: { [unowned self] text, _ in self.heard.append(text) }, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewLeavingsTests")!))
        open.append(model)
        model.stand(at: .home)
        model.account("priya", features: ["crews"])
        model.inFront(true)
        await settle()
        return model
    }

    private func settle() async { for _ in 0..<200 { await Task.yield() } }
    private var told: [String] { server.calls("leave") }

    /// Holds the server's answer to a leaving until the test lets it go.
    private func holdAnswer() -> () -> Void {
        let gate = Gate()
        server.beforeLeft = { while !gate.isOpen { await Task.yield() } }
        return { gate.isOpen = true }
    }

    func test_aCrewThatIsLeft_isHiddenAtOnce_andTheServerHearsAfterEightSeconds() async {
        let model = await model()
        model.leave(sun, link: link)
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        XCTAssertNil(model.crew("sun"))
        XCTAssertEqual(model.left.map(\.called), ["Sunday crew"])
        XCTAssertEqual(heard, [Copy.crews.said.left(crew: "Sunday crew")])
        XCTAssertEqual(model.said(.crew("sun"))?.text, heard[0], "on its picture")
        XCTAssertEqual(model.said(.crew("sun"))?.hasUndo, true)
        await clock.pass(.milliseconds(7_999))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(1))
        XCTAssertEqual(told, ["leave sun"])
        XCTAssertEqual(model.left, [])
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        XCTAssertNil(model.said(.crew("sun")))
        XCTAssertTrue(model.places.isKept(.crew("sun")), "the page does not move for its going")
    }

    /// The picture that is back says it to whoever sees.
    func test_undo_sendsNothingEver_andTellsAScreenReader() async {
        let model = await model()
        model.leave(sun, link: link)
        await clock.pass(.seconds(5))
        model.places.pressUndo(.crew("sun"))
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        XCTAssertEqual(model.left, [])
        XCTAssertEqual(heard.last, Copy.crews.said.stayed(crew: "Sunday crew"))
        XCTAssertTrue(model.places.said.isEmpty)
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
    }

    /// Somebody who moves by swipes or a switch needs longer than a hand does to reach Undo.
    func test_theTimeToUndo_isAsLongAsItsReaderNeeds() async {
        let model = await model(undoFor: .seconds(60))
        model.leave(sun, link: link)
        await clock.pass(.seconds(59))
        XCTAssertEqual(told, [])
        await clock.pass(.seconds(1))
        XCTAssertEqual(told, ["leave sun"])
    }

    func test_theTimeWaitsUnderAFinger_andStartsAgainWhenTheFingerGoes() async {
        let model = await model()
        model.leave(sun, link: link)
        await clock.pass(.seconds(7))
        model.places.hold(.crew("sun"), true, by: .finger)
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
        model.places.hold(.crew("sun"), false, by: .finger)
        await clock.pass(.milliseconds(7_999))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(1))
        XCTAssertEqual(told, ["leave sun"])
    }

    func test_aMessageSwipedAway_leavesNothingToUndo() async {
        let model = await model()
        model.leave(sun, link: link)
        model.places.finish(.crew("sun"))
        await settle()
        XCTAssertEqual(told, ["leave sun"])
        model.places.pressUndo(.crew("sun"))
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        XCTAssertTrue(model.places.said.isEmpty)
    }

    func test_eachCrew_saysSoItself_andHasATimeOfItsOwn() async {
        let model = await model()
        model.leave(sun, link: link)
        await clock.pass(.seconds(3))
        model.leave(duo, link: nil)
        XCTAssertEqual(model.left.map(\.called), ["Sunday crew", "Lunch minis"])
        XCTAssertEqual(Set(model.places.said.keys), [.crew("sun"), .crew("duo")])
        XCTAssertEqual(model.known, [])
        await clock.pass(.seconds(5))
        XCTAssertEqual(told, ["leave sun"])
        await clock.pass(.seconds(3))
        XCTAssertEqual(told, ["leave sun", "leave duo"])
    }

    // MARK: Sent at once

    func test_behindAnotherApp_theServerHearsAtOnceAndOnce_inTimeTheAppAskedFor() async {
        let answer = holdAnswer()
        let model = await model()
        model.leave(sun, link: link)
        XCTAssertEqual(awake, 0)
        model.inFront(false)
        // Asked for before the phone can put the app to sleep.
        XCTAssertEqual(awake, 1)
        await settle()
        XCTAssertEqual(told, ["leave sun"])
        XCTAssertEqual(awake, 1)
        answer()
        await settle()
        XCTAssertEqual(awake, 0)
        await clock.pass(.seconds(60))
        model.inFront(true)
        await settle()
        XCTAssertEqual(told.count, 1)
        XCTAssertEqual(model.left, [])
    }

    func test_theServerHears_beforeAnotherCrewIsJoinedOrMade() async throws {
        let answer = holdAnswer()
        let model = await model()
        model.leave(sun, link: link)
        let token = try XCTUnwrap(CrewToken("mM3nq0aVt8Lx2cYb7RkQzB"))
        let joined = Task { await model.joinCrew(token) }
        await settle()
        XCTAssertEqual(server.calls("joinCrew"), [])
        answer()
        _ = await joined.value
        model.leave(duo, link: link)
        _ = await model.keepNewCrew()
        XCTAssertEqual(
            server.calls.filter { call in ["leave", "join", "make"].contains { call.hasPrefix($0) } },
            ["leave sun", "joinCrew", "leave duo", "make alone"])
    }

    func test_theServerHears_beforeAQuestionIsAnswered_andNotBeforeAPuzzleIsJoined() async {
        server.list = Sample.list(waiting: [
            Sample.waiting(Sample.puzzle("p", crew: Sample.brief("duo"))),
            Sample.waiting(Sample.question("q", crew: Sample.brief("tea"))),
        ])
        server.joined = .success(.game(JoinedGame(gameId: "g-p", role: .solver)))
        let model = await model()
        model.leave(sun, link: link)
        await model.join(invitation: "p")
        XCTAssertEqual(told, [])
        server.joined = .success(.crew(crewId: "tea"))
        await model.join(invitation: "q")
        XCTAssertEqual(
            server.calls.filter { $0.hasPrefix("leave") || $0.hasPrefix("join") }, ["join p", "leave sun", "join q"])
    }

    /// Signing out takes away what the request is sent with, so it waits for the server, and not for ever.
    func test_beforeSigningOut_theServerIsTold_andASlowOneIsNotWaitedForLong() async {
        let model = await model()
        await model.sendLeavings()
        XCTAssertEqual(told, [])
        model.leave(sun, link: link)
        await model.sendLeavings()
        XCTAssertEqual(told, ["leave sun"])
        let answer = holdAnswer()
        model.leave(duo, link: link)
        var isOut = false
        let out = Task {
            await model.sendLeavings()
            isOut = true
        }
        await clock.pass(.seconds(2))
        XCTAssertEqual(told, ["leave sun", "leave duo"])
        XCTAssertFalse(isOut)
        await clock.pass(.seconds(1))
        await out.value
        XCTAssertTrue(isOut)
        answer()
        await settle()
    }

    // MARK: Undo without the button

    func test_openingTheCrewsPageOrItsLink_isUndo_andNothingElsesIs() async throws {
        let model = await model()
        model.leave(sun, link: link)
        CrewPageModel(crewId: "duo", crews: model).opened()
        await CrewLinkModel(token: try XCTUnwrap(CrewToken("mM3nq0aVt8Lx2cYb7RkQzB")), crews: model).load()
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        let page = CrewPageModel(crewId: "sun", crews: model)
        page.opened()
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        XCTAssertTrue(model.places.said.isEmpty)
        // The page they leave from is not opened again by going away.
        model.leave(sun, link: link)
        page.opened()
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        await CrewLinkModel(token: try XCTUnwrap(CrewToken("mM3nq0aVt8Lx2cYb7RkQzA")), crews: model).load()
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
    }

    // MARK: What the server says

    func test_aRefusal_bringsTheCrewBack_andSaysSo() async {
        let model = await model()
        server.leaves = .failure(CrewsFailure(.offline))
        model.leave(sun, link: link)
        await clock.pass(.seconds(8))
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        XCTAssertEqual(model.said(.crew("sun"))?.text, Copy.crews.error.notLeft(crew: "Sunday crew"))
    }

    func test_aRefusalThatCameBehindAnotherApp_isSaidOnComingBack() async {
        let model = await model()
        server.leaves = .failure(CrewsFailure(.offline))
        model.leave(sun, link: link)
        model.inFront(false)
        await settle()
        XCTAssertNil(model.said(.crew("sun")))
        model.inFront(true)
        XCTAssertEqual(model.said(.crew("sun"))?.text, Copy.crews.error.notLeft(crew: "Sunday crew"))
    }

    func test_aListReadBeforeTheServerKnew_doesNotBringTheCrewBack_andOneReadSinceIsRight() async {
        let model = await model()
        let gate = Gate()
        server.beforeCrews = { _ in while !gate.isOpen { await Task.yield() } }
        let early = Task { await model.reload() }
        await settle()
        model.leave(sun, link: link)
        model.places.finish(.crew("sun"))
        await settle()
        gate.isOpen = true
        await early.value
        XCTAssertEqual(model.known.map(\.crewId), ["duo"])
        // Joined again, on another phone.
        await model.reload()
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
    }

    // MARK: Whose crews

    func test_nothingIsSentForWhoeverSignsInNext_andNothingHiddenFromThem() async {
        let model = await model()
        model.leave(sun, link: link)
        model.forget()
        model.account("theo", features: ["crews"])
        await settle()
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
    }

    /// Deleting an account leaves its crews. A request after it would bring some of the account back.
    func test_nothingIsSentForAnAccountBeingDeleted_unlessTheDeletionCameToNothing() async {
        let model = await model()
        model.leave(sun, link: link)
        let failure = await model.whileDeleting { () -> String? in
            model.inFront(false)
            await clock.pass(.seconds(8))
            XCTAssertEqual(told, [])
            return "offline"
        }
        XCTAssertEqual(failure, "offline")
        model.inFront(true)
        XCTAssertEqual(model.known.map(\.crewId), ["sun", "duo"])
        model.leave(sun, link: link)
        await clock.pass(.seconds(8))
        XCTAssertEqual(told, ["leave sun"])
    }

    // MARK: What a crew that is left says no more

    func test_itsInvitationsGoWithIt_andUndoBringsThemBack() async {
        server.list = Sample.list(
            waiting: [
                Sample.waiting(Sample.puzzle("p", crew: Sample.brief("sun"))),
                Sample.waiting(Sample.puzzle("d", crew: Sample.brief("duo"))),
            ], notices: [.quiet(Sample.brief("sun"))])
        let model = await model()
        func drawn() -> Set<String> {
            Set((model.placement?.band?.groups ?? []).flatMap(\.cards).map(\.id))
        }
        XCTAssertEqual(drawn(), ["p", "d"])
        model.leave(sun, link: link)
        XCTAssertEqual(drawn(), ["d"])
        XCTAssertEqual(model.waiting, 1)
        XCTAssertEqual(model.notices, [])
        model.places.pressUndo(.crew("sun"))
        await settle()
        XCTAssertEqual(drawn(), ["p", "d"])
        // Once the server knows, a list that failed to be read again cannot bring them back.
        model.leave(sun, link: link)
        server.listFails = .offline
        model.places.finish(.crew("sun"))
        await settle()
        server.crewList = .success([duo])
        await model.reload()
        XCTAssertEqual(drawn(), ["d"])
    }

    func test_aNewCrewThatWasMadeAndLeft_isNotWhatNewCrewsPageShowsNext() async {
        let model = await model()
        server.made = .success(Sample.crew("made", name: nil, [Sample.priya]))
        _ = await model.keepNewCrew()
        XCTAssertEqual(model.idNow(NewCrew.id), "made")
        model.leave(model.theNewCrew, link: nil)
        XCTAssertEqual(model.idNow(NewCrew.id), NewCrew.id)
        XCTAssertEqual(model.left.map(\.called), [Copy.crews.new])
    }
}

@MainActor
private final class Gate {
    var isOpen = false
}

/// Time that passes when the test says so.
@MainActor
final class HandClock {
    private var now = Duration.zero
    private var next = 0
    private var sleepers: [Int: (until: Duration, wake: CheckedContinuation<Void, any Error>)] = [:]

    func sleep(_ time: Duration) async throws {
        next += 1
        let id = next
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (wake: CheckedContinuation<Void, any Error>) in
                if Task.isCancelled {
                    wake.resume(throwing: CancellationError())
                } else {
                    sleepers[id] = (now + time, wake)
                }
            }
        } onCancel: {
            Task { @MainActor in self.sleepers.removeValue(forKey: id)?.wake.resume(throwing: CancellationError()) }
        }
    }

    /// Lets this much time pass, and everything it wakes run.
    func pass(_ time: Duration) async {
        for _ in 0..<50 { await Task.yield() }
        now += time
        for (id, sleeper) in sleepers where sleeper.until <= now {
            sleepers[id] = nil
            sleeper.wake.resume()
        }
        for _ in 0..<200 { await Task.yield() }
    }
}
