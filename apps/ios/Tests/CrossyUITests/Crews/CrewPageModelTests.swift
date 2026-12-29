import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What a crew's page says when something is asked, done or refused.

@MainActor
final class CrewPageModelTests: XCTestCase {
    private var server = CrewsStandIn()
    private var crews: CrewsModel!

    override func setUp() async throws {
        server = CrewsStandIn()
        UserDefaults.standard.removePersistentDomain(forName: "CrewPageModelTests")
        crews = CrewsModel(
            port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewPageModelTests")!))
    }

    override func tearDown() async throws { crews.forget() }

    private func page(_ crew: Crew, _ games: [CrewPuzzleSolved] = [], next: String? = nil) -> CrewsAnswer<CrewPage> {
        .success(
            CrewPage(crew: crew, link: CrewLink(address: "https://crossy.party/crew/a"), games: games, nextBefore: next))
    }

    private func open(_ crew: Crew, as you: String = "maya") async -> CrewPageModel {
        server.page = page(crew)
        server.crewList = .success([crew])
        crews.account(you, features: ["crews"])
        let model = CrewPageModel(crewId: "sun", crews: crews)
        await model.reload()
        return model
    }

    func test_aCrewTheReaderIsNotIn_isNotFound_andAFailureIsNot() async {
        crews.account("maya", features: ["crews"])
        server.page = .failure(CrewsFailure(.code(.crewNotFound)))
        let gone = CrewPageModel(crewId: "x", crews: crews)
        await gone.reload()
        XCTAssertEqual(gone.load, .missing)
        server.page = .failure(CrewsFailure(.offline))
        let offline = CrewPageModel(crewId: "x", crews: crews)
        await offline.reload()
        XCTAssertEqual(offline.load, .failed)
    }

    func test_oneReadThatFails_leavesThePageStanding() async {
        let model = await open(Sample.crew())
        server.page = .failure(CrewsFailure(.offline))
        await model.reload()
        XCTAssertEqual(model.load, .ready)
        XCTAssertNotNil(model.crew)
    }

    // The switch says nothing under it while it does what it says.
    func test_theSwitch_hasANoteOnlyWhenOffOrPaused() async {
        let on = await open(Sample.crew())
        XCTAssertTrue(on.invitationsAreOn)
        XCTAssertNil(on.invitationsNote)
        let muted = await open(Sample.crew(invitations: .muted))
        XCTAssertEqual(muted.invitationsNote, Copy.crews.settings.invitationsMuted)
        let quiet = await open(Sample.crew(invitations: .quiet))
        XCTAssertFalse(quiet.invitationsAreOn)
        XCTAssertEqual(quiet.invitationsNote, Copy.crews.settings.invitationsQuiet)
    }

    func test_aSwitchTheServerRefused_goesBack_andSaysWhy() async {
        let model = await open(Sample.crew())
        server.changed = .failure(CrewsFailure(.offline))
        await model.setInvitations(on: false)
        XCTAssertTrue(model.invitationsAreOn)
        XCTAssertEqual(crews.said(.invitations("sun"))?.text, Copy.common.errors.network)
    }

    func test_leaving_saysWhoCanRemovePeopleNext_onlyToWhoeverCan() async {
        let maker = await open(Sample.crew())
        maker.ask(to: .leave)
        XCTAssertEqual(
            maker.question?.body,
            Copy.crews.confirm.leave.body + " " + Copy.crews.confirm.leave.successor(name: "Priya Raman"))
        let other = await open(Sample.crew(), as: "theo")
        other.ask(to: .leave)
        XCTAssertEqual(other.question?.body, Copy.crews.confirm.leave.body)
        let alone = await open(Sample.crew(name: nil, [Sample.maya]))
        alone.ask(to: .leave)
        XCTAssertEqual(alone.question?.body, Copy.crews.confirm.leave.last)
    }

    func test_leaving_goesToRooms_whichSaysSoWithTheTimeToUndoIt() async throws {
        let model = await open(Sample.crew())
        model.ask(to: .leave)
        let left = await model.confirm(try XCTUnwrap(model.question))
        XCTAssertTrue(left)
        XCTAssertEqual(server.calls("leave"), [])
        XCTAssertEqual(crews.left, [CrewLeft(crewId: "sun", called: "Sunday crew", token: "a")])
        // The page is still on its way out, and still says whose it is.
        XCTAssertEqual(model.name, "Sunday crew")
    }

    func test_turningInvitationsOff_isOfferedBesideLeaving_whileTheyAreOn() async {
        let on = await open(Sample.crew())
        on.ask(to: .leave)
        XCTAssertEqual(on.question?.instead, Copy.crews.confirm.leave.instead)
        await on.instead()
        XCTAssertNil(on.question)
        XCTAssertEqual(server.calls("me").count, 1)
        XCTAssertEqual(server.calls("leave"), [])
        on.ask(to: .newLink)
        XCTAssertNil(on.question?.instead)
        // Nobody invites somebody who is alone, and their page has no switch.
        for crew in [Sample.crew(invitations: .muted), Sample.crew(invitations: .quiet), Sample.crew(name: nil, [Sample.maya])] {
            let off = await open(crew)
            off.ask(to: .leave)
            XCTAssertNil(off.question?.instead)
        }
    }

    func test_takingAnInvitationBack_isAskedInItsOwnWords() async throws {
        let wes = Sample.person("wes", "Wes Clarke", asked: true)
        let model = await open(Sample.crew(name: "Sunday crew", [Sample.maya, wes]))
        model.ask(to: .remove(wes))
        XCTAssertEqual(model.question?.title, Copy.crews.confirm.takeBack.title(name: "Wes Clarke"))
        let left = await model.confirm(try XCTUnwrap(model.question))
        XCTAssertFalse(left)
        XCTAssertEqual(crews.said()?.text, Copy.crews.said.takenBack(name: "Wes Clarke"))
    }

    /// The menu it was pressed in has closed, so the page's own name gives its place for it.
    func test_aNewLink_isSaidInTheHeading_andGoesByItself() async throws {
        let clock = HandClock()
        crews = CrewsModel(
            port: server, sleep: clock.sleep,
            shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewPageModelTests")!))
        let model = await open(Sample.crew())
        model.ask(to: .newLink)
        _ = await model.confirm(try XCTUnwrap(model.question))
        XCTAssertEqual(crews.said()?.text, Copy.crews.said.newLink)
        await clock.pass(.seconds(3))
        XCTAssertNil(crews.said())
    }

    // MARK: The floor

    private func tiles(_ stones: [CrewStone]?) -> CrewsAnswer<CrewTiles> {
        .success(CrewTiles(tiles: [], stones: stones, nextBefore: nil))
    }
    private static let stone = CrewStone(number: 1, x: 12, y: -7, cols: 15, rows: 15)

    func test_thereIsAWayToTheFloor_onlyWhenThereIsOne_PROTOCOL12d() async {
        let solved = Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z")
        server.tiles[nil] = tiles(nil)
        let older = await open(solved)
        XCTAssertNil(older.floor)
        server.tiles[nil] = tiles([Self.stone])
        let newer = await open(solved)
        XCTAssertEqual(newer.floor?.stones, [Self.stone])
    }

    func test_aCrewThatHasSolvedNothing_isNotAskedAfter() async {
        let model = await open(Sample.crew())
        XCTAssertNil(model.floor)
        XCTAssertEqual(server.calls("tiles"), [])
    }

    func test_theFloorIsAskedForOnce_andAgainAfterAnotherSolve() async {
        server.tiles[nil] = tiles([Self.stone])
        let model = await open(Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z"))
        await model.reload()
        await model.reload()
        XCTAssertEqual(server.calls("tiles").count, 1)
        server.page = page(Sample.crew(lastSolvedAt: "2026-12-23T19:41:00.000Z"))
        await model.reload()
        XCTAssertEqual(server.calls("tiles").count, 2)
    }

    func test_aFloorThatDidNotCome_isAskedForWithTheNextReading() async {
        server.tiles[nil] = .failure(CrewsFailure(.offline))
        let model = await open(Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z"))
        XCTAssertNil(model.floor)
        server.tiles[nil] = tiles([Self.stone])
        await model.reload()
        XCTAssertNotNil(model.floor)
    }

    // MARK: Taking a puzzle out

    private func solved(_ id: String, _ at: String, may: Bool = true) -> CrewPuzzleSolved {
        CrewPuzzleSolved(
            face: Sample.face(id), solve: CrewSolve(seconds: 60, by: ["maya"], others: 0), completedAt: at, open: true,
            canRemovePuzzle: may)
    }

    func test_takingAPuzzleOut_asksFirst_thenSaysSo_andTheListHasItNoLonger() async throws {
        let crew = Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z")
        let (new, old) = (solved("g2", "2026-12-22T19:41:00.000Z"), solved("g1", "2026-12-01T19:41:00.000Z"))
        let model = await open(crew)
        server.page = page(crew, [new], next: new.completedAt)
        await model.reload()
        server.older = .success(CrewGames(games: [old], nextBefore: nil))
        await model.older()
        XCTAssertEqual(model.games?.games, [new, old])

        model.ask(to: .removePuzzle(gameId: "g1", puzzle: "Loose Change"))
        let question = try XCTUnwrap(model.question)
        XCTAssertEqual(
            question.title, Copy.crews.confirm.removePuzzle.title(puzzle: "Loose Change", crew: "Sunday crew"))
        XCTAssertEqual(server.calls("takeOut"), [])
        let hasLeft = await model.confirm(question)
        XCTAssertFalse(hasLeft)
        XCTAssertEqual(server.calls("takeOut"), ["takeOut g1 sun"])
        XCTAssertEqual(crews.said(.puzzle("g1"))?.text, Copy.crews.said.puzzleRemoved(puzzle: "Loose Change"))
        XCTAssertTrue(crews.places.isKept(.puzzle("g1")), "its row says so, and the page does not move")
        // The first page never had it, so only the press can have taken it off the list.
        XCTAssertEqual(model.games?.games, [new])
    }

    func test_aPuzzleThatCouldNotBeTakenOut_isSaid_andStays() async throws {
        let crew = Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z")
        let model = await open(crew)
        server.page = page(crew, [solved("g1", "2026-12-22T19:41:00.000Z")])
        server.takenOut = .failure(CrewsFailure(.code(.forbidden)))
        model.ask(to: .removePuzzle(gameId: "g1", puzzle: "Loose Change"))
        _ = await model.confirm(try XCTUnwrap(model.question))
        XCTAssertEqual(crews.said(.puzzle("g1"))?.text, Copy.crews.error.removePuzzle(puzzle: "Loose Change"))
        XCTAssertFalse(crews.places.isKept(.puzzle("g1")))
        XCTAssertEqual(model.games?.games.map(\.face.gameId), ["g1"])
    }

    func test_whoeverMayNotTakeAPuzzleOut_isNotAskedAnything_PROTOCOL12d() {
        XCTAssertFalse(solved("g1", "2026-12-22T19:41:00.000Z", may: false).canRemovePuzzle)
        XCTAssertFalse(
            CrewPuzzleSolved(
                face: Sample.face(), solve: CrewSolve(seconds: nil, by: [], others: 0),
                completedAt: "2026-12-22T19:41:00.000Z", open: true
            ).canRemovePuzzle)
    }

    /// The crew's last solve is as it was when an older puzzle goes, and the floor is another all the same.
    func test_theFloorIsAskedForAgain_whenAPuzzleWasTakenOutOrAdded() async throws {
        let crew = Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z")
        server.tiles[nil] = tiles([Self.stone])
        let model = await open(crew)
        XCTAssertEqual(server.calls("tiles").count, 1)
        // From the finished room, over this page.
        _ = await crews.takeOut("g9", of: "sun")
        await model.reload()
        XCTAssertEqual(server.calls("tiles").count, 2)
        // By somebody else, seen in the list.
        server.page = page(crew, [solved("g1", "2026-12-22T19:41:00.000Z")])
        await model.reload()
        XCTAssertEqual(server.calls("tiles").count, 3)
        await model.reload()
        XCTAssertEqual(server.calls("tiles").count, 3)
    }

    func test_theLastPuzzleTakenOut_leavesNoFloor() async throws {
        server.tiles[nil] = tiles([Self.stone])
        let model = await open(Sample.crew(lastSolvedAt: "2026-12-22T19:41:00.000Z"))
        XCTAssertNotNil(model.floor)
        server.tiles[nil] = tiles([])
        server.page = page(Sample.crew())
        await model.reload()
        XCTAssertNil(model.floor)
    }

    // MARK: A puzzle being made

    func test_intoAPuzzleBeingMade_isTheWaitingRoom_orTheGameItHasBecome_PROTOCOL12d() async {
        let model = await open(Sample.crew(making: [Sample.making()]))
        var to = await model.enter(Sample.making())
        XCTAssertEqual(to, .waitingRoom("w"))
        XCTAssertEqual(server.calls("joinMaking"), ["joinMaking w sun"])
        server.joinedMaking = .success(.game("g"))
        to = await model.enter(Sample.making())
        XCTAssertEqual(to, .room(gameId: "g"))
    }

    func test_whoeverIsInTheWaitingRoom_goesStraightBackIn() async {
        let model = await open(Sample.crew(making: [Sample.making(inRoom: true)]))
        let to = await model.enter(Sample.making(inRoom: true))
        XCTAssertEqual(to, .waitingRoom("w"))
        XCTAssertEqual(server.calls("joinMaking"), [])
    }

    func test_aPuzzleThatWasNeverMade_saysSo_andThePageIsReadAgain_PROTOCOL12d() async {
        let model = await open(Sample.crew(making: [Sample.making()]))
        server.joinedMaking = .failure(CrewsFailure(.code(.slopOver), how: "neverMade"))
        server.page = page(Sample.crew())
        let to = await model.enter(Sample.making())
        XCTAssertNil(to)
        XCTAssertEqual(crews.said()?.text, Copy.crews.error.neverMade, "its row has gone, so the page says so")
        XCTAssertNil(crews.said(.making("w")))
        XCTAssertEqual(model.crew?.making, [])
    }

    func test_aPuzzleThatIsStillThere_saysWhyItself() async {
        let on = CrewPuzzleOn(
            face: Sample.face(), startedBy: "theo", startedAt: "2026-12-22T19:00:00.000Z", here: nil, inRoom: false)
        let model = await open(Sample.crew(on: [on]))
        server.started = .failure(CrewsFailure(.offline))
        _ = await model.enter(on)
        XCTAssertEqual(crews.said(.puzzle(on.face.gameId))?.text, Copy.common.errors.network)
        XCTAssertNil(crews.said())
    }

    func test_aPuzzleThatEndedBeforeThePress_saysHow() async {
        let model = await open(Sample.crew())
        server.started = .failure(CrewsFailure(.code(.gameEnded), how: "closed"))
        let on = CrewPuzzleOn(
            face: Sample.face(), startedBy: "theo", startedAt: "2026-12-22T19:00:00.000Z", here: nil,
            inRoom: false)
        let room = await model.enter(on)
        XCTAssertNil(room)
        XCTAssertEqual(crews.said()?.text, Copy.crews.error.puzzleClosed)
    }

    func test_aNameTheServerRefused_saysWhy() async {
        let model = await open(Sample.crew())
        server.made = .failure(CrewsFailure(.code(.nameTooLong)))
        await model.rename("A name")
        XCTAssertEqual(crews.said()?.text, Copy.crews.error.nameTooLong)
        await model.rename("Sunday crew")
        XCTAssertEqual(server.calls("name").count, 1)
    }
}
