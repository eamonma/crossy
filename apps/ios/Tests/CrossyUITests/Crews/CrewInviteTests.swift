import CrossyCopy
import CrossyCrews
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Inviting a crew to a puzzle that is being solved, from the room's share menu (PROTOCOL.md section 12d,
// "Inviting a crew midway"). Which crews are offered is vectors/crews/inviting.json; this holds the rows, the
// eight seconds with Undo, when the server hears, and what is said. The twin of the web's inviting.test.ts and
// inviteCrew.test.tsx.

@MainActor
final class CrewInviteTests: XCTestCase {
    private typealias Words = Copy.crews.invite

    private let server = CrewsStandIn()
    private let clock = HandClock()
    private var crews: CrewsModel!
    private var notice: RoomNoticeModel!
    private var model: CrewInviteModel!
    private var awake = 0
    private var heard: [String] = []
    private var uptime: TimeInterval = 100

    private static let wes = Sample.person("wes", "Wes Clarke", slot: 7)
    private let sun = Sample.crew("sun", name: "Sunday crew", [Sample.maya, Sample.theo, Sample.priya, wes])
    private let film = Sample.crew("film", name: "Film club", [Sample.maya, Sample.theo, wes])
    private let unnamed = Sample.crew("plain", name: nil, [Sample.maya, Sample.theo, wes])
    private let puzzle = "Tuesday Mini"

    override func setUp() async throws { await open([sun]) }

    override func tearDown() async throws {
        model.leave()
        crews.forget()
        await clock.pass(.zero)
    }

    private func open(_ list: [Crew], undoFor: Duration? = nil) async {
        server.crewList = .success(list)
        heard = []
        UserDefaults.standard.removePersistentDomain(forName: "CrewInviteTests")
        crews = CrewsModel(
            port: server, stands: { undoFor ?? .seconds($0) },
            stayAwake: { [unowned self] in
                awake += 1
                return { self.awake -= 1 }
            },
            sleep: clock.sleep, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewInviteTests")!))
        crews.inFront(true)
        crews.account("maya", features: ["crews"])
        await crews.reload()
        notice = RoomNoticeModel(
            places: Places(sleep: clock.sleep, announce: { [unowned self] in heard.append($0) }), gameId: "g")
        model = CrewInviteModel(gameId: "g", now: { [unowned self] in uptime })
        model.stand(in: notice)
        model.stand(with: crews)
    }

    private func room(
        _ people: [String] = ["maya", "theo"], host: String = "maya", isOver: Bool = false
    ) -> RoomToInviteTo {
        RoomToInviteTo(
            you: "maya", puzzle: puzzle,
            people: people.map { RoomPerson(userId: $0, role: $0 == host ? .host : .solver) }, isOver: isOver)
    }

    private func settle() async { for _ in 0..<200 { await Task.yield() } }
    private var told: [String] { server.calls("invite ") }
    private func has(_ crew: Crew, may: Bool = true) -> RoomCrew { RoomCrew(brief: crew.brief, canRemovePuzzle: may) }
    private func press(_ crewId: String = "sun") { model.act(.invite(crewId), in: room()) }
    private var line: String? { shown?.text }
    /// What the clue bar says.
    private var shown: PlaceMessage? { notice.places.heading(inRoom: "g")?.said }

    /// Holds the server's answer until the test lets it go.
    private func holdAnswer() -> () -> Void {
        let gate = Gate()
        server.beforeInvited = { while !gate.isOpen { await Task.yield() } }
        return { gate.isOpen = true }
    }

    // MARK: The rows

    func test_oneCrew_isARowThatNamesIt_andSaysWhoCanComeAndUntilWhen() {
        XCTAssertEqual(
            model.menu(in: room()),
            CrewInviteMenu(rows: [
                .init(
                    title: Words.action(crew: "Sunday crew"), line: Words.body, symbol: "person.3", act: .invite("sun"))
            ]))
    }

    /// Under each button a screen reader hears it as well.
    func test_threeCrews_haveARowEach_andTheSentenceIsShownOnce() async {
        await open([sun, unnamed, film])
        let menu = model.menu(in: room())
        XCTAssertEqual(menu?.header, Words.body)
        XCTAssertEqual(
            menu?.rows.map(\.title),
            [
                Words.action(crew: "Sunday crew"), Words.actionUnnamed(crew: "Theo Adeyemi and Wes Clarke"),
                Words.action(crew: "Film club"),
            ])
        XCTAssertEqual(menu?.rows.map(\.line), [nil, nil, nil])
        XCTAssertEqual(menu?.rows.map(\.hint), [Words.body, Words.body, Words.body])
    }

    func test_whereThereIsNoCrewToInvite_theMenuIsWhatItWas() async {
        XCTAssertNil(model.menu(in: room(["maya", "oskar"], host: "oskar")), "the host is in none of them")
        XCTAssertNil(model.menu(in: room(["maya", "theo", "priya", "wes"])), "everybody is here")
        XCTAssertNil(model.menu(in: room([])), "nobody knows yet who is here")
        XCTAssertNil(model.menu(in: room(isOver: true)), "the puzzle is over")
        model.read(CrewRoom(crew: has(sun, may: false), isOver: false))
        XCTAssertNil(model.menu(in: room()), "a crew has it, and the reader can do nothing about that")
        await open([])
        XCTAssertNil(model.menu(in: room()))
    }

    func test_anAccountWithNoCrews_asksForNothing() async {
        crews.account("maya", features: [])
        await settle()
        let calls = server.calls
        XCTAssertNil(model.menu(in: room()))
        model.opened(in: room())
        await settle()
        XCTAssertEqual(server.calls, calls)
    }

    // MARK: The press

    func test_aPress_isHeldEightSeconds_withUndo_andNobodyHasHeard() async {
        server.invited = .success(.crew(has(sun)))
        press()
        XCTAssertEqual(line, Words.inviting(crew: "Sunday crew"))
        XCTAssertEqual(heard, [Words.inviting(crew: "Sunday crew")])
        XCTAssertEqual(
            model.menu(in: room()),
            CrewInviteMenu(
                header: Words.inviting(crew: "Sunday crew"),
                rows: [.init(title: Copy.crews.said.undo, symbol: "arrow.uturn.backward", act: .undo)]))
        await clock.pass(.milliseconds(7_999))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(1))
        XCTAssertEqual(told, ["invite sun g"])
        XCTAssertEqual(line, Words.invited(crew: "Sunday crew"))
        XCTAssertEqual(awake, 0)
    }

    func test_undo_inTheClueBarOrInTheMenu_sendsNothingEver_andTheRowIsBack() async {
        let before = model.menu(in: room())
        press()
        notice.places.pressUndo(.inviting("g"))
        XCTAssertNil(line)
        XCTAssertEqual(model.menu(in: room()), before)
        press()
        model.act(.undo, in: room())
        XCTAssertNil(line)
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
    }

    func test_onePressAtATime() async {
        await open([sun, film])
        server.invited = .success(.crew(has(sun)))
        press("sun")
        press("film")
        await clock.pass(.seconds(8))
        XCTAssertEqual(told, ["invite sun g"])
    }

    /// Somebody who moves by swipes or a switch needs longer than a hand does to reach Undo.
    func test_theTimeToUndo_isAsLongAsItsReaderNeeds() async {
        await open([sun], undoFor: .seconds(60))
        press()
        await clock.pass(.seconds(59))
        XCTAssertEqual(told, [])
        await clock.pass(.seconds(1))
        XCTAssertEqual(told, ["invite sun g"])
    }

    func test_theTimeWaits_underAFingerOrTheFocus_andStartsAgainAfter() async {
        press()
        await clock.pass(.seconds(7))
        notice.places.hold(.inviting("g"), true, by: .finger)
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, [])
        notice.places.hold(.inviting("g"), false, by: .finger)
        await clock.pass(.milliseconds(7_999))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(1))
        XCTAssertEqual(told, ["invite sun g"])
    }

    /// Copy link is in the same menu. What it says takes no Undo away for good.
    func test_anotherMessageOverIt_stopsTheTime_andUndoIsThereAgainAfter() async {
        press()
        await clock.pass(.seconds(7))
        notice.post(.linkCopied)
        XCTAssertEqual(line, RoomNotice.linkCopied.text)
        await clock.pass(.seconds(RoomNotice.linkCopied.seconds))
        XCTAssertEqual(line, Words.inviting(crew: "Sunday crew"))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(7_999))
        XCTAssertEqual(told, [])
        await clock.pass(.milliseconds(1))
        XCTAssertEqual(told, ["invite sun g"])
        XCTAssertEqual(heard.filter { $0 == Words.inviting(crew: "Sunday crew") }.count, 1)
    }

    /// Pressed again while the line still says that it failed.
    func test_aPress_takesThePlaceOfAMessageThatIsPassing() async {
        notice.post(.crew(Words.failed(crew: "Sunday crew")))
        press()
        XCTAssertEqual(line, Words.inviting(crew: "Sunday crew"))
        await clock.pass(.seconds(8))
        XCTAssertEqual(told, ["invite sun g"])
    }

    func test_aMessageSwipedAway_leavesNothingToUndo() async {
        server.invited = .success(.crew(has(sun)))
        press()
        notice.places.finish(.inviting("g"))
        XCTAssertNil(line)
        await settle()
        XCTAssertEqual(told, ["invite sun g"])
        XCTAssertEqual(line, Words.invited(crew: "Sunday crew"))
    }

    func test_whileTheServerHears_itIsTooLateToUndo() async {
        let answer = holdAnswer()
        server.invited = .success(.crew(has(sun)))
        press()
        await clock.pass(.seconds(8))
        XCTAssertEqual(line, Words.inviting(crew: "Sunday crew"))
        XCTAssertEqual(shown?.isTooLate, true)
        XCTAssertEqual(
            model.menu(in: room()), CrewInviteMenu(rows: [.init(title: Words.inviting(crew: "Sunday crew"), act: nil)]))
        notice.places.pressUndo(.inviting("g"))
        press()
        answer()
        await settle()
        XCTAssertEqual(told, ["invite sun g"])
        XCTAssertEqual(line, Words.invited(crew: "Sunday crew"))
    }

    // MARK: Sent at once, or never

    func test_behindAnotherApp_theServerHearsAtOnceAndOnce_andTheLineWaitsForTheReader() async {
        let answer = holdAnswer()
        server.invited = .success(.crew(has(sun)))
        press()
        model.inFront(false, in: room())
        // Asked for before the phone can put the app to sleep.
        XCTAssertEqual(awake, 1)
        await settle()
        XCTAssertEqual(told, ["invite sun g"])
        answer()
        await settle()
        XCTAssertEqual(awake, 0)
        XCTAssertFalse(heard.contains(Words.invited(crew: "Sunday crew")))
        model.inFront(true, in: room())
        XCTAssertEqual(line, Words.invited(crew: "Sunday crew"))
        await clock.pass(.seconds(60))
        XCTAssertEqual(told, ["invite sun g"])
    }

    func test_outOfTheRoom_theServerHearsAtOnce_andItIsSaidOnTheNextPage() async {
        server.invited = .success(.crew(has(sun)))
        press()
        model.leave()
        XCTAssertNil(line)
        await settle()
        XCTAssertEqual(told, ["invite sun g"])
        XCTAssertEqual(crews.said()?.text, Words.invited(crew: "Sunday crew"))
        XCTAssertNil(line)
    }

    /// Out of the room and then out of the app, before the answer.
    func test_whatCameWhileTheAppWasAway_isSaidInTheHeadingOnTheWayBack() async {
        let answer = holdAnswer()
        server.invited = .failure(CrewsFailure(.unknown))
        press()
        model.leave()
        crews.inFront(false)
        answer()
        await settle()
        XCTAssertNil(crews.said())
        crews.inFront(true)
        XCTAssertEqual(crews.said()?.text, Words.failed(crew: "Sunday crew"))
    }

    func test_solvedFirst_itIsNeverSent() async {
        press()
        model.over()
        XCTAssertNil(line)
        await clock.pass(.seconds(60))
        model.leave()
        await settle()
        XCTAssertEqual(told, [])
    }

    // MARK: What came of it

    func test_theCrewIsInvited_theRoomIsTheirs_andWhoeverStartedItHasTheWayOut() async {
        server.invited = .success(.crew(has(sun)))
        let reads = server.calls("crews").count
        press()
        await clock.pass(.seconds(8))
        XCTAssertEqual(model.room.crew, has(sun))
        XCTAssertEqual(
            model.menu(in: room()),
            CrewInviteMenu(
                header: Words.invited(crew: "Sunday crew"),
                rows: [.init(title: Copy.crews.page.removePuzzle, symbol: "minus.circle", act: .remove)]))
        // The crews' pages read themselves again.
        XCTAssertEqual(crews.puzzleMoves, 1)
        XCTAssertEqual(server.calls("crews").count, reads + 1)
    }

    func test_somebodyWhoCannotTakeItOut_isOnlyToldThatTheCrewIsInvited() async {
        server.invited = .success(.crew(has(sun, may: false)))
        press()
        await clock.pass(.seconds(8))
        XCTAssertEqual(
            model.menu(in: room()), CrewInviteMenu(rows: [.init(title: Words.invited(crew: "Sunday crew"), act: nil)]))
    }

    func test_anotherOfTheReadersCrewsWasFirst_saysWhichHasThePuzzle() async {
        await open([sun, film])
        server.invited = .success(.crew(has(film, may: false)))
        press()
        await clock.pass(.seconds(8))
        let isIn = Copy.crews.finish.puzzle.joined(puzzle: puzzle, crew: "Film club")
        XCTAssertEqual(line, "\(isIn) \(Words.first)")
        XCTAssertEqual(model.menu(in: room()), CrewInviteMenu(rows: [.init(title: isIn, line: Words.first, act: nil)]))
    }

    /// Another crew has the puzzle, and the reader is not told that there is one.
    func test_aCrewTheReaderIsNotIn_wasFirst_saysOnlyThatTheirsWasNotInvited() async {
        server.invited = .success(.nowhere)
        server.room = .success(CrewRoom(isOver: false))
        let before = model.menu(in: room())
        press()
        await clock.pass(.seconds(8))
        XCTAssertEqual(line, Words.failed(crew: "Sunday crew"))
        XCTAssertEqual(model.menu(in: room()), before)
    }

    func test_whyACrewWasNotInvited_whereTheReaderCanDoSomething() {
        func why(_ why: CrewsFailure.Why, how: String? = nil) -> String {
            CrewWords.notInvited(sun.brief, CrewsFailure(why, how: how), you: "maya")
        }
        XCTAssertEqual(why(.offline), Copy.common.errors.network)
        XCTAssertEqual(why(.busy), Copy.crews.newGame.tooMany)
        XCTAssertEqual(why(.signedOut), Copy.common.errors.unauthorized)
        XCTAssertEqual(why(.code(.crewNotFound)), Copy.crews.page.missing.title)
        XCTAssertEqual(why(.code(.gameEnded), how: "solved"), Copy.crews.error.puzzleSolved)
        XCTAssertEqual(why(.code(.notTogether)), Words.failed(crew: "Sunday crew"))
        XCTAssertEqual(why(.notOpen), Words.failed(crew: "Sunday crew"))
        XCTAssertEqual(
            CrewWords.notInvited(unnamed.brief, nil, you: "maya"), Words.failedUnnamed(crew: "Theo Adeyemi and Wes Clarke"))
    }

    // MARK: Read again

    func test_openingTheMenu_readsTheRoomAgain_sinceSomebodyElseMayHaveInvitedACrew() async {
        server.room = .success(CrewRoom(crew: has(sun), isOver: false))
        XCTAssertNotNil(model.menu(in: room()))
        model.opened(in: room())
        await settle()
        XCTAssertEqual(server.calls("room"), ["room g"])
        XCTAssertEqual(
            model.menu(in: room())?.header, Copy.crews.finish.puzzle.joined(puzzle: puzzle, crew: "Sunday crew"))
        // The menu is drawn again with what was read, which is not another opening.
        model.opened(in: room())
        await settle()
        XCTAssertEqual(server.calls("room").count, 1)
        uptime += 5
        model.opened(in: room())
        await settle()
        XCTAssertEqual(server.calls("room").count, 2)
        uptime += 5
        model.opened(in: room(isOver: true))
        await settle()
        XCTAssertEqual(server.calls("room").count, 2)
    }

    /// The puzzle was taken out of the crew on another phone.
    func test_aRoomThatHasNoCrewAnyMore_offersTheCrewAgain() async {
        server.invited = .success(.crew(has(sun)))
        let before = model.menu(in: room())
        press()
        await clock.pass(.seconds(8))
        model.read(CrewRoom(isOver: false))
        XCTAssertEqual(model.menu(in: room()), before)
    }

    // MARK: The way out

    func test_removingThePuzzle_asksFirst_inTheWordsForAPuzzleThatIsOn() async {
        model.read(CrewRoom(crew: has(sun), isOver: false))
        let menu = model.menu(in: room())
        XCTAssertEqual(menu?.header, Copy.crews.finish.puzzle.joined(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(menu?.rows.map(\.act), [.remove])
        model.act(.remove, in: room())
        let words = Copy.crews.confirm.removePuzzle.self
        XCTAssertEqual(model.question?.title, words.title(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(model.question?.body, words.bodyOn)
        XCTAssertEqual(server.calls("takeOut"), [])
        await model.remove()
        XCTAssertNil(model.question)
        XCTAssertEqual(server.calls("takeOut"), ["takeOut g sun"])
        XCTAssertEqual(line, Copy.crews.said.puzzleRemoved(puzzle: puzzle))
        XCTAssertEqual(model.menu(in: room())?.rows.map(\.act), [.invite("sun")])
    }

    func test_aPuzzleThatWasNotRemoved_isStillTheCrews() async {
        server.takenOut = .failure(CrewsFailure(.offline))
        model.read(CrewRoom(crew: has(sun), isOver: false))
        model.act(.remove, in: room())
        await model.remove()
        XCTAssertEqual(line, Copy.crews.error.removePuzzle(puzzle: puzzle))
        XCTAssertEqual(model.room.crew, has(sun))
    }

    // MARK: The invitation

    func test_anInvitation_saysAboutHowFullTheBoardIs_last_INV6() {
        func said(_ filled: FilledPart?) -> CrewSaid {
            CrewWords.say(Sample.puzzle("p", here: ["maya"], filled: filled), you: "priya")
        }
        let ordinary = said(nil)
        for part in FilledPart.allCases {
            let now = said(part)
            XCTAssertEqual(now.title, ordinary.title)
            XCTAssertEqual(now.line, "\(ordinary.line!) \(Copy.crews.invitation.filled(part: part.rawValue))")
        }
        XCTAssertEqual(Set(FilledPart.allCases.map { said($0).line }).count, 6)
    }
}
