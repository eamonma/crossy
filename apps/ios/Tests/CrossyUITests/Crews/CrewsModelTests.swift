import CrossyCopy
import CrossyCrews
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What an answer does before the server has heard it, and what the model tells `placeInvitations`. Where
// each thing shows is vectors/crews/placement.json; when the list is asked for is InvitationTimingTests.
// The twin of apps/web/src/crews/invitationStore.test.ts.

@MainActor
final class CrewsModelTests: XCTestCase {
    private var server = CrewsStandIn()
    private var clock: Int64 = 0
    private var shelf: CrewsShelfStore!
    private var model: CrewsModel!

    override func setUp() async throws {
        server = CrewsStandIn()
        clock = 1_797_969_600_000
        shelf = CrewsShelfStore(UserDefaults(suiteName: "CrewsModelTests")!)
        UserDefaults.standard.removePersistentDomain(forName: "CrewsModelTests")
        model = CrewsModel(port: server, now: { [unowned self] in self.clock }, shelf: shelf)
    }

    override func tearDown() async throws { model.forget() }

    /// Lets everything the last press started run to its end.
    private func settle() async {
        for _ in 0..<200 { await Task.yield() }
        try? await Task.sleep(for: .milliseconds(20))
        for _ in 0..<50 { await Task.yield() }
    }

    private func open(_ screen: CrewsScreen = .home, features: [String] = ["crews"]) async {
        model.stand(at: screen)
        model.account("priya", features: features)
        model.inFront(true)
        await settle()
    }

    private var drawn: [String] {
        (model.placement?.band?.groups ?? []).flatMap(\.cards).map(\.id)
    }

    // MARK: Reading the crews

    /// Whoever waits for a read has the crews when it is over, though a newer read overtook it.
    func test_aReadThatWasOvertaken_waitsForTheOneThatCounts() async {
        server.crewList = .success([Sample.crew("duo", [Sample.maya, Sample.theo])])
        server.beforeCrews = { nth in for _ in 0..<(nth == 3 ? 80 : 10) { await Task.yield() } }
        model.account("priya", features: ["crews"])
        await Task.yield()
        let overtaken = Task {
            await model.reload()
            return model.known.map(\.crewId)
        }
        await Task.yield()
        let newest = Task { await model.reload() }
        let had = await overtaken.value
        XCTAssertEqual(had, ["duo"])
        await newest.value
        XCTAssertEqual(server.calls("crews").count, 3)
    }

    // MARK: Dark

    func test_withoutTheFeature_nothingIsAskedAndNothingIsDrawn() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        await open(features: ["studio"])
        model.stand(at: .elsewhere("puzzles", covered: false))
        model.stand(at: .home)
        model.inFront(false)
        model.inFront(true)
        model.online()
        await model.reload()
        await settle()
        XCTAssertEqual(server.calls, [])
        XCTAssertFalse(model.isOn)
        XCTAssertNil(model.placement)
    }

    func test_signedOut_nothingOfTheAccountIsLeft() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        server.crewList = .success([Sample.crew()])
        await open()
        XCTAssertEqual(drawn, ["p1"])
        model.forget()
        XCTAssertNil(model.placement)
        XCTAssertEqual(model.rows, [:])
        XCTAssertEqual(model.crews, .loading)
    }

    // MARK: Rooms

    func test_aCardThatIsDrawn_isMarkedSeenOnce_soNoBannerFollows() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        await open()
        XCTAssertEqual(drawn, ["p1"])
        model.online()
        await settle()
        XCTAssertEqual(server.calls("mark"), ["mark p1 aside"])
        model.stand(at: .elsewhere("puzzles", covered: false))
        XCTAssertNil(model.placement?.toast)
        XCTAssertEqual(model.placement?.count, 1)
    }

    func test_aCardIsHeldBackUnderAHand_andComesInOnceThePageIsStill() async {
        await open()
        model.pressed()
        clock += 200
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.online()
        await settle()
        XCTAssertEqual(drawn, [])
        XCTAssertEqual(model.placement?.count, 1)
        XCTAssertEqual(server.calls("mark"), [])
        clock += 1000
        model.settle()
        XCTAssertEqual(drawn, ["p1"])
    }

    func test_aCardThatSaidItWasOver_staysUntilDone() async {
        let over = EndedInvitation(
            invitation: Sample.puzzle("e1"), end: .solved(CrewSolve(seconds: 60, by: ["maya"], others: 0)))
        server.list = Sample.list(ended: [over])
        await open()
        await settle()
        XCTAssertEqual(server.calls("mark"), ["mark e1 told"])
        server.list = Sample.list()
        model.online()
        await settle()
        XCTAssertEqual(drawn, ["e1"])
        model.clear("e1")
        XCTAssertEqual(drawn, [])
    }

    func test_theCardForSomebodyInNoCrew_onceClosed_staysClosedForTheAccount() async {
        await open()
        XCTAssertFalse(model.hidesCard)
        model.hideCard()
        let next = CrewsModel(port: server, shelf: shelf)
        next.account("priya", features: ["crews"])
        XCTAssertTrue(next.hidesCard)
        next.account("theo", features: ["crews"])
        XCTAssertFalse(next.hidesCard)
        next.forget()
    }

    func test_aColdStart_holdsThePlaceOfAsManyCrewsAsLastTime() async {
        server.crewList = .success([Sample.crew("a"), Sample.crew("b")])
        await open()
        let next = CrewsModel(port: server, shelf: shelf)
        next.expect("priya")
        XCTAssertEqual(next.blanks, 2)
        next.account("priya", features: [])
        XCTAssertNil(next.blanks)
        let after = CrewsModel(port: server, shelf: shelf)
        after.expect("priya")
        XCTAssertNil(after.blanks)
    }

    // MARK: Answers

    private let hands = HandClock()

    /// A model whose messages stand by the test's own clock, and what a screen reader was told.
    private func timed(slow: Bool = false) -> () -> [String] {
        let heard = Heard()
        model.forget()
        model = CrewsModel(
            port: server, now: { [unowned self] in self.clock },
            stands: { .seconds(slow ? 60 : $0) }, sleep: hands.sleep,
            announce: { text, isUrgent in heard.said.append((isUrgent ? "now: " : "") + text) }, shelf: shelf)
        return { heard.said }
    }

    /// The website's times for the same words (apps/web/src/components/ui/sonner.tsx).
    func test_aMessage_standsAsLongAsOnTheWebsite() async {
        _ = timed()
        for (tone, seconds) in [(CrewMessage.Tone.done, 2.0), (.plain, 3.2), (.failure, 4)] {
            model.say("Said", as: tone)
            await hands.pass(.seconds(seconds) - .milliseconds(1))
            XCTAssertEqual(model.message?.text, "Said", "\(tone)")
            await hands.pass(.milliseconds(1))
            XCTAssertNil(model.message, "\(tone)")
        }
        model.say("Said", as: .plain, undo: "p1")
        await hands.pass(.milliseconds(5_999))
        XCTAssertEqual(model.message, CrewMessage("Said", undo: "p1"))
        await hands.pass(.milliseconds(1))
        XCTAssertNil(model.message)
    }

    /// A line with an Undo of somebody else's (design/solve/ASKING.md A26): what follows it happens once, however
    /// the line goes, and never after Undo.
    func test_aLentLine_isOverOnce_howeverItGoes_andNotAfterUndo() async {
        var heard: [String] = []
        func lend(_ line: String) {
            model.say(line, for: 60, undo: { heard.append("undo \(line)") }, gone: { heard.append("gone \(line)") })
        }
        lend("a")
        lend("b")
        XCTAssertEqual(heard, ["gone a"])
        model.undoLent()
        XCTAssertEqual(heard, ["gone a", "undo b"])
        XCTAssertNil(model.message)
        lend("c")
        model.say("another", as: .plain)
        XCTAssertEqual(heard.last, "gone c")
        model.unsayLent()
        XCTAssertEqual(model.message?.text, "another", "the crews' own line stands")
        lend("d")
        model.dismissMessage()
        lend("e")
        model.forget()
        XCTAssertEqual(heard.suffix(2), ["gone d", "gone e"])
    }

    /// Somebody who moves by swipes or a switch needs longer than a hand does to reach Undo.
    func test_aMessage_standsForAsLongAsItsReaderNeeds() async {
        _ = timed(slow: true)
        model.say("Said", as: .plain, undo: "p1")
        await hands.pass(.seconds(59))
        XCTAssertEqual(model.message, CrewMessage("Said", undo: "p1"))
        await hands.pass(.seconds(1))
        XCTAssertNil(model.message)
    }

    func test_aMessage_waitsUnderAFinger_andGoesWhenSwipedAway() async {
        _ = timed()
        model.say("Said", as: .done)
        await hands.pass(.seconds(1))
        model.holdMessage(true)
        await hands.pass(.seconds(60))
        XCTAssertNotNil(model.message)
        model.holdMessage(false)
        await hands.pass(.milliseconds(1_999))
        XCTAssertNotNil(model.message)
        await hands.pass(.milliseconds(1))
        XCTAssertNil(model.message)

        model.say("Said", as: .done)
        model.holdMessage(true)
        model.dismissMessage()
        XCTAssertNil(model.message)
        // The finger that swiped one message away does not hold the next.
        model.say("Next", as: .done)
        await hands.pass(.seconds(2))
        XCTAssertNil(model.message)
    }

    /// Over the tabs a message goes first, and the invitation is there again after it.
    func test_aMessage_hidesAnInvitationOnlyWhileItStands() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        let heard = timed()
        await open(.elsewhere("puzzles", covered: false))
        XCTAssertEqual(model.overTabs, .invitation(.one(id: "p1")))
        model.say("Said", as: .failure)
        XCTAssertEqual(model.overTabs, .message(CrewMessage("Said")))
        await hands.pass(.seconds(4))
        XCTAssertEqual(model.overTabs, .invitation(.one(id: "p1")))
        XCTAssertEqual(heard().count, 2)
        XCTAssertEqual(server.calls("mark"), [])
    }

    // MARK: Out loud

    func test_anInvitationThatArrives_isAnnouncedOnce() async {
        let heard = timed()
        await open(.elsewhere("puzzles", covered: false))
        XCTAssertEqual(heard(), [])
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.online()
        await settle()
        let said = model.rows["p1"]!.said(you: "priya").spoken
        XCTAssertEqual(heard(), [said])
        model.stand(at: .elsewhere("crew sun", covered: false))
        await settle()
        XCTAssertEqual(heard(), [said])
        server.list = Sample.list(waiting: [
            Sample.waiting(Sample.puzzle("p1")), Sample.waiting(Sample.puzzle("p2")),
        ])
        model.online()
        await settle()
        XCTAssertEqual(heard(), [said, Copy.crews.waiting.many(count: 2)])
    }

    func test_anInvitationThatArrivesUnderAMessage_isAnnouncedAfterIt() async {
        let heard = timed()
        await open(.elsewhere("puzzles", covered: false))
        model.say("Said", as: .failure)
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.online()
        await settle()
        XCTAssertEqual(heard(), ["now: Said"])
        await hands.pass(.seconds(4))
        XCTAssertEqual(heard(), ["now: Said", model.rows["p1"]!.said(you: "priya").spoken])
    }

    func test_anInvitationWithNoBannerToShowIt_isAnnouncedWhereThereIsOne() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        let heard = timed()
        await open(.elsewhere(CrewsScreen.slop, covered: false))
        XCTAssertEqual(heard(), [])
        model.stand(at: .elsewhere("puzzles", covered: false))
        await settle()
        XCTAssertEqual(heard().count, 1)
    }

    func test_onRooms_aCardThatArrivesIsAnnounced_andOneTheReaderBroughtBackIsNot() async {
        let heard = timed()
        await open()
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        model.online()
        await settle()
        let said = model.rows["p1"]!.said(you: "priya").spoken
        XCTAssertEqual(heard(), [said])
        await model.notNow("p1")
        await model.undo("p1")
        await settle()
        XCTAssertEqual(heard(), [said, "now: " + Copy.crews.said.passed])
    }

    func test_notNow_movesTheInvitationBelowTheRoomsAtOnce_andUndoBringsItBack() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        await open()
        server.list = Sample.list(
            passed: [PassedInvitation(invitation: Sample.puzzle("p1"), keptUntil: nil)])
        let press = Task { await model.notNow("p1") }
        await Task.yield()
        XCTAssertEqual(drawn, [])
        XCTAssertEqual(model.placement?.passed, ["p1"])
        XCTAssertEqual(model.message, CrewMessage(Copy.crews.said.passed, undo: "p1"))
        await press.value
        // Undo comes back under the hand that pressed it.
        model.pressed()
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"), toast: false)])
        await model.undo("p1")
        await settle()
        XCTAssertEqual(drawn, ["p1"])
        XCTAssertNil(model.message)
        XCTAssertEqual(server.calls("mark").suffix(2), ["mark p1 passed", "mark p1 waiting"])
    }

    func test_aQuestionAnsweredNotNow_isKeptForThirtyDays() {
        let list = Sample.list(waiting: [Sample.waiting(Sample.question("q"))])
            .passing("q", now: 1_797_969_600_000)
        XCTAssertEqual(list.passed.first?.keptUntil, "2027-01-21T20:00:00Z")
        XCTAssertEqual(list.waiting, [])
    }

    func test_joiningAPuzzle_goesToTheRoom_andClearsTheCard() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        server.joined = .success(.game(JoinedGame(gameId: "g-p1", role: .solver)))
        await open()
        var went: [CrewDestination] = []
        model.onGo = { to, _ in went.append(to) }
        server.list = Sample.list()
        let to = await model.join(invitation: "p1")
        XCTAssertEqual(to, .room(gameId: "g-p1"))
        XCTAssertEqual(went, [.room(gameId: "g-p1")])
        // Rooms keeps the card under the room that grew from it, and has let it go once they are back.
        model.stand(at: .room("g-p1"))
        XCTAssertEqual(model.home?.band?.groups.count, 1)
        await settle()
        model.stand(at: .home)
        XCTAssertNil(model.home?.band)
        XCTAssertTrue(model.busy.isEmpty)
    }

    // MARK: A puzzle being made

    func test_joiningAPuzzleBeingMade_goesToTheWaitingRoom_andClearsTheCard_PROTOCOL12d() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.wait("w1"))])
        server.joined = .success(.waitingRoom("w-w1"))
        await open()
        XCTAssertEqual(model.home?.band?.groups.flatMap(\.cards).map(\.id), ["w1"])
        var went: [CrewDestination] = []
        model.onGo = { to, _ in went.append(to) }
        server.list = Sample.list()
        let to = await model.join(invitation: "w1")
        XCTAssertEqual(to, .waitingRoom("w-w1"))
        XCTAssertEqual(went, [.waitingRoom("w-w1")])
        model.stand(at: .elsewhere("slop", covered: false))
        await settle()
        model.stand(at: .home)
        XCTAssertNil(model.home?.band)
    }

    /// The same invitation, with the same id, is to the puzzle once it has landed.
    func test_aPuzzleThatLands_changesItsCardInPlace_PROTOCOL12d() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.wait("i"))])
        await open()
        XCTAssertNil(model.rows["i"]?.face)
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("i"), toast: false)])
        await model.open(invitation: "i")
        XCTAssertEqual(model.rows["i"]?.face?.gameId, "g-i")
        XCTAssertEqual(model.home?.band?.groups.flatMap(\.cards).map(\.id), ["i"])
        XCTAssertNil(model.home?.arrives)
    }

    func test_notNowToAPuzzleBeingMade_isKeptUntilItIsOver_PROTOCOL12d() {
        let list = Sample.list(waiting: [Sample.waiting(Sample.wait("w1"))]).passing("w1", now: 0)
        XCTAssertEqual(list.passed.map(\.invitation.invitationId), ["w1"])
        XCTAssertNil(list.passed.first?.keptUntil)
    }

    func test_aPuzzleThatWasNeverMade_saysSo_andGoesNowhere_PROTOCOL12d() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.wait("w1"))])
        server.joined = .failure(CrewsFailure(.code(.invitationEnded), how: "neverMade"))
        await open()
        model.onGo = { _, _ in XCTFail("went somewhere") }
        await model.join(invitation: "w1")
        XCTAssertEqual(model.message?.text, Copy.crews.error.neverMade)
    }

    func test_aPuzzleThatEndedUnderThePress_saysHow_andGoesNowhere() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        server.joined = .failure(CrewsFailure(.code(.invitationEnded), how: "solved"))
        await open()
        model.onGo = { _, _ in XCTFail("went somewhere") }
        await model.join(invitation: "p1")
        XCTAssertEqual(model.message?.text, Copy.crews.error.puzzleSolved)
    }

    func test_removedFromTheRoomByItsHost_isAboutTheRoom_notTheCrew() async {
        server.joined = .failure(CrewsFailure(.code(.denied)))
        await open()
        await model.join(invitation: "p1")
        XCTAssertEqual(model.message?.text, Copy.common.removedByHost)
    }

    // MARK: From a crew's picture on Rooms

    func test_intoAPuzzleBeingMade_whoeverIsInTheWaitingRoomGoesStraightIn_PROTOCOL12e() async {
        await open()
        var went: [CrewDestination] = []
        model.onGo = { to, _ in went.append(to) }
        await model.enter(Sample.making(inRoom: true), of: "sun")
        XCTAssertEqual(server.calls("joinMaking"), [])
        await model.enter(Sample.making(), of: "sun")
        // The puzzle landed since the crews were read.
        server.joinedMaking = .success(.game("g"))
        await model.enter(Sample.making(), of: "sun")
        XCTAssertEqual(went, [.waitingRoom("w"), .waitingRoom("w"), .room(gameId: "g")])
        server.joinedMaking = .failure(CrewsFailure(.code(.slopOver), how: "neverMade"))
        let reads = server.calls("crews").count
        await model.enter(Sample.making(), of: "sun")
        XCTAssertEqual(model.message?.text, Copy.crews.error.neverMade)
        XCTAssertEqual(went.count, 3)
        XCTAssertEqual(server.calls("crews").count, reads + 1)
    }

    func test_intoAPuzzle_whoeverHasASeatGoesStraightIn() async {
        await open()
        var went: [CrewDestination] = []
        model.onGo = { to, _ in went.append(to) }
        await model.enter(Sample.on("g", inRoom: true), of: "sun")
        XCTAssertEqual(server.calls("joinPuzzle"), [])
        await model.enter(Sample.on("g"), of: "sun")
        XCTAssertEqual(went, [.room(gameId: "g"), .room(gameId: "game")])
    }

    // MARK: The seam for notifications

    func test_somebodyWithACrew_isAskedAboutNotifications_whereverTheyJoined() async {
        await open()
        XCTAssertNil(model.notificationReason)
        // Joined on the website, say: the app only ever reads it.
        server.crewList = .success([Sample.crew("sun"), Sample.crew("moon")])
        await model.reload()
        XCTAssertEqual(model.notificationReason, .crew(Sample.crew("sun")))
    }

    func test_somebodyInNoCrewWithAnInvitation_isAskedAboutInvitations() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1"))])
        await open()
        XCTAssertEqual(model.notificationReason, .invitation)
    }

    func test_anAnswerAboutNotifications_isKeptForTheAccount_andNotForAnother() async {
        server.crewList = .success([Sample.crew("sun")])
        await open()
        model.answerNotifications()
        XCTAssertNil(model.notificationReason)
        model.forget()
        await model.joined(byLink: "sun", as: "priya")
        XCTAssertNil(model.notificationReason, "asked twice")
        model.forget()
        await model.joined(byLink: "sun", as: "maya")
        XCTAssertNotNil(model.notificationReason, "another account's answer")
    }

    /// Somebody the feature is off for joins by a link: they are in a crew now, so they have crews.
    func test_joiningByALink_turnsCrewsOn() async {
        await open(features: [])
        server.crewList = .success([Sample.crew("sun")])
        await model.joined(byLink: "sun", as: "priya")
        XCTAssertTrue(model.isOn)
        XCTAssertEqual(model.known.map(\.crewId), ["sun"])
        XCTAssertNotNil(model.notificationReason)
    }

    func test_openingAnInvitationById_asksForTheListIfItIsNotKnown_andShowsRooms() async {
        await open()
        var shown = 0
        model.onShowInvitations = { shown += 1 }
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p9"))])
        await model.open(invitation: "p9")
        XCTAssertNotNil(model.rows["p9"])
        XCTAssertEqual(shown, 1)
    }

    // MARK: Places

    func test_aBoardHasTheCountAlone_andAFinishShowsItsOwn() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p1", from: "g"))])
        await open(.room("g"))
        XCTAssertEqual(model.placement?.count, 1)
        XCTAssertNil(model.placement?.card)
        let at = "2026-12-22T19:58:00.000Z"
        model.finish(CrewsFinish(gameId: "g", crewId: nil, completedAt: at, playing: true))
        XCTAssertNil(model.placement?.card)
        XCTAssertEqual(model.placement?.count, 0)
        model.finish(CrewsFinish(gameId: "g", crewId: nil, completedAt: at, playing: false))
        XCTAssertEqual(model.placement?.card, "p1")
        // Another room is a board again.
        model.stand(at: .room("other"))
        XCTAssertNil(model.placement?.card)
    }
}

@MainActor
private final class Heard {
    var said: [String] = []
}
