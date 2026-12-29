import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Who a new game can be with, in what order, and what starting it does. The twin of the web's
// apps/web/src/newGame/company.ts.

@MainActor
final class NewGameModelTests: XCTestCase {
    private var server = CrewsStandIn()
    private var crews: CrewsModel!

    override func setUp() async throws {
        server = CrewsStandIn()
        UserDefaults.standard.removePersistentDomain(forName: "NewGameModelTests")
        crews = CrewsModel(port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "NewGameModelTests")!))
    }

    override func tearDown() async throws { crews.forget() }

    private func open(_ list: [Crew], next: NextGame? = nil) async -> NewGameModel {
        server.crewList = .success(list)
        crews.account("maya", features: ["crews"])
        await crews.reload()
        return NewGameModel(puzzleId: "p", crews: crews, next: next)
    }

    private func seat(_ id: String, _ name: String, _ role: Role = .solver) -> NextGame.Person {
        NextGame.Person(userId: id, name: name, avatarUrl: nil, slot: 0, role: role)
    }

    private func after(_ people: [NextGame.Person]) -> NextGame {
        NextGame(crewId: nil, after: .init(gameId: "g", people: people))
    }

    func test_theCrewThatWasChosen_isFirst_andTheRestAreAsTheServerSendsThem() async {
        let model = await open(
            [Sample.crew("a", name: "A"), Sample.crew("b", name: "B"), Sample.crew("c", name: "C")],
            next: NextGame(crewId: "b"))
        XCTAssertEqual(model.choices.map(\.title), ["B", "A", "C"])
        XCTAssertNil(model.line)
    }

    func test_aCrewTheReaderIsNotIn_isSaid() async {
        let model = await open([Sample.crew("a")], next: NextGame(crewId: "gone"))
        XCTAssertEqual(model.line, Copy.crews.newGame.missing)
    }

    func test_afterAFinish_withPeopleOfNoCrew_everyoneFromThatPuzzleIsFirst() async {
        let model = await open(
            [Sample.crew("a")],
            next: after([seat("maya", "Maya"), seat("wes", "Wes"), seat("dot", "Dot"), seat("g", "Guest", .spectator)]))
        XCTAssertEqual(model.choices.first?.whom, .same)
        XCTAssertEqual(model.choices.first?.note, "Wes and Dot")
        XCTAssertEqual(model.line, Copy.crews.newGame.sameLine)
    }

    func test_afterAFinish_withExactlyACrew_thatCrewIsFirst_andNobodyIsOfferedTwice() async {
        let model = await open(
            [Sample.crew("a", name: "A", [Sample.maya]), Sample.crew("b", name: "B")],
            next: after([seat("maya", "Maya"), seat("theo", "Theo"), seat("priya", "Priya")]))
        XCTAssertEqual(model.choices.map(\.title), ["B", "A"])
        XCTAssertNil(model.line)
    }

    func test_afterAFinish_withNearlyACrew_thatCrewIsFirst_andEveryoneFollows() async {
        let model = await open(
            [Sample.crew("b", name: "B")],
            next: after([
                seat("maya", "Maya"), seat("theo", "Theo"), seat("priya", "Priya"), seat("wes", "Wes"),
            ]))
        XCTAssertEqual(model.choices.map(\.whom), [.crew("b"), .same])
    }

    func test_startingForACrew_namesTheCrew_andTheLinkNamesNobody() async {
        let model = await open([Sample.crew("a")])
        let room = await model.start(with: .crew("a"))
        XCTAssertEqual(room, "game")
        _ = await model.start(with: .anyone)
        XCTAssertEqual(server.calls("start"), ["start p a", "start p anyone"])
    }

    func test_startingWithEveryone_makesTheCrewFirst_andAnotherPressDoesNotMakeItAgain() async {
        let model = await open([], next: after([seat("maya", "Maya"), seat("wes", "Wes")]))
        server.made = .success(Sample.crew("new", name: nil, [Sample.maya, Sample.person("wes", "Wes", asked: true)]))
        server.started = .failure(CrewsFailure(.offline))
        let first = await model.start(with: .same)
        XCTAssertNil(first)
        XCTAssertEqual(model.problem, Copy.common.errors.network)
        XCTAssertEqual(server.calls("make"), ["make wes"])
        // The crew is there now, whatever became of the game, and is who the next press is for.
        XCTAssertEqual(model.choices.map(\.whom), [.crew("new")])
    }

    /// Two of a crew of three: the crew they share comes before a crew of the two alone.
    func test_afterAFinish_withSomeOfACrew_thatCrewIsBeforeANewOne() async {
        let model = await open(
            [Sample.crew("a", name: "A", [Sample.maya]), Sample.crew("b", name: "B")],
            next: after([seat("maya", "Maya"), seat("theo", "Theo"), seat("wes", "Wes"), seat("dot", "Dot")]))
        XCTAssertEqual(model.choices.map(\.whom), [.crew("b"), .same, .crew("a")])
    }

    /// The sheet has gone by the time there is somewhere to say it, so the room that opens says it.
    func test_startingWithEveryone_saysThatTheLastPuzzleJoinedTheirCrew_PROTOCOL12d() async {
        let made = Sample.crew("new", name: nil, [Sample.maya, Sample.person("wes", "Wes", asked: true)])
        let next = NextGame(
            crewId: nil,
            after: .init(gameId: "g", people: [seat("maya", "Maya"), seat("wes", "Wes")], puzzle: "Tuesday Mini"))
        let said = Copy.crews.finish.puzzle.joinedUnnamed(puzzle: "Tuesday Mini", crew: "Wes")
        server.made = .success(made)
        server.puzzleIn = .crew(RoomCrew(brief: made.brief, canRemovePuzzle: true))
        var model = await open([], next: next)
        _ = await model.start(with: .same)
        XCTAssertEqual(crews.takeRoomLine(), said)
        XCTAssertNil(crews.takeRoomLine(), "once")

        server.started = .failure(CrewsFailure(.offline))
        model = await open([], next: next)
        _ = await model.start(with: .same)
        XCTAssertEqual(model.problem, Copy.common.errors.network + " " + said)
        XCTAssertNil(crews.takeRoomLine())
    }

    func test_whySomethingDidNotStart_isAboutTheGame() async {
        let model = await open([Sample.crew("a")])
        server.started = .failure(CrewsFailure(.busy))
        _ = await model.start(with: .crew("a"))
        XCTAssertEqual(model.problem, Copy.crews.newGame.tooMany)
        _ = await model.start(with: .anyone)
        XCTAssertEqual(model.problem, Copy.common.errors.rateLimited)
    }
}
