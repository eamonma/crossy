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

    private func page(_ crew: Crew) -> CrewsAnswer<CrewPage> {
        .success(
            CrewPage(crew: crew, link: CrewLink(address: "https://crossy.party/crew/a"), games: [], nextBefore: nil))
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
        XCTAssertEqual(crews.message?.text, Copy.common.errors.network)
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
        XCTAssertEqual(crews.message?.text, Copy.crews.said.takenBack(name: "Wes Clarke"))
    }

    /// The page has no line of its own: what a press came to is said as anywhere else, and goes by itself.
    func test_aNewLink_isSaidOverTheTabs_andGoesByItself() async throws {
        let clock = HandClock()
        crews = CrewsModel(
            port: server, sleep: clock.sleep,
            shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewPageModelTests")!))
        let model = await open(Sample.crew())
        model.ask(to: .newLink)
        _ = await model.confirm(try XCTUnwrap(model.question))
        XCTAssertEqual(crews.overTabs, .message(CrewMessage(Copy.crews.said.newLink)))
        await clock.pass(.seconds(2))
        XCTAssertNil(crews.message)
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
        XCTAssertEqual(crews.message?.text, Copy.crews.error.neverMade)
        XCTAssertEqual(model.crew?.making, [])
    }

    func test_aPuzzleThatEndedBeforeThePress_saysHow() async {
        let model = await open(Sample.crew())
        server.started = .failure(CrewsFailure(.code(.gameEnded), how: "closed"))
        let on = CrewPuzzleOn(
            face: Sample.face(), startedBy: "theo", startedAt: "2026-12-22T19:00:00.000Z", here: nil,
            inRoom: false)
        let room = await model.enter(on)
        XCTAssertNil(room)
        XCTAssertEqual(crews.message?.text, Copy.crews.error.puzzleClosed)
    }

    func test_aNameTheServerRefused_saysWhy() async {
        let model = await open(Sample.crew())
        server.made = .failure(CrewsFailure(.code(.nameTooLong)))
        await model.rename("A name")
        XCTAssertEqual(crews.message?.text, Copy.crews.error.nameTooLong)
        await model.rename("Sunday crew")
        XCTAssertEqual(server.calls("name").count, 1)
    }
}
