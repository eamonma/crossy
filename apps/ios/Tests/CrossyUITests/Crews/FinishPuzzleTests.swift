import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// A solved puzzle joining a crew at its finish and being taken out again (PROTOCOL.md section 12d, "Adding a
// puzzle", "Taking a puzzle out", "At a finish"). Which crews are offered is vectors/crews/offered.json; this
// holds the row, its presses and what every way in says to it.

@MainActor
final class FinishPuzzleTests: XCTestCase {
    private var server = CrewsStandIn()
    private var crews: CrewsModel!
    private var heard: [String] = []

    private typealias Words = Copy.crews.finish.puzzle

    private static let wes = Sample.person("wes", "Wes Clarke", slot: 7)
    private static let dot = Sample.person("dot", "Dot Moreau", slot: 9)
    private let sun = Sample.crew("sun", name: "Sunday crew", [Sample.maya, Sample.theo, Sample.priya, wes, dot])
    private let duo = Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo])
    private let unnamed = Sample.crew("plain", name: nil, [Sample.maya, Sample.theo, Sample.priya])
    private let puzzle = "Tuesday Mini"

    override func setUp() async throws {
        server = CrewsStandIn()
        heard = []
        UserDefaults.standard.removePersistentDomain(forName: "FinishPuzzleTests")
        crews = CrewsModel(
            port: server, announce: { [weak self] text, _ in self?.heard.append(text) },
            shelf: CrewsShelfStore(UserDefaults(suiteName: "FinishPuzzleTests")!))
    }

    override func tearDown() async throws { crews.forget() }

    // MARK: A finish

    private func seat(_ id: String, _ role: Role = .solver) -> NextGame.Person {
        NextGame.Person(
            userId: id, name: id.prefix(1).uppercased() + id.dropFirst(), avatarUrl: nil, slot: 0, role: role)
    }

    /// Everybody took their seat before the solve, unless `joinedAt` says otherwise.
    private func room(
        _ ids: [String], in crew: RoomCrew? = nil, joinedAt: [String: String] = [:], isOver: Bool = true
    ) -> FinishedRoom {
        let early = Dictionary(uniqueKeysWithValues: ids.map { ($0, "2026-12-22T19:00:00.000Z") })
        return FinishedRoom(
            gameId: "g", completedAt: "2026-12-22T19:58:00.000Z", puzzle: puzzle, people: ids.map { seat($0) },
            room: CrewRoom(crew: crew, joinedAt: early.merging(joinedAt) { $1 }, isOver: isOver))
    }

    private func open(_ list: [Crew]) async -> FinishOfferModel {
        server.crewList = .success(list)
        crews.account("maya", features: ["crews"])
        await crews.reload()
        return FinishOfferModel(crews: crews)
    }

    private final class Went {
        var next: [NextGame] = []
        var crews: [String] = []
    }

    /// The rows the timeline ends on, as the room has them.
    private func rows(_ model: FinishOfferModel, _ room: FinishedRoom, _ went: Went = Went()) -> [any FinishRow] {
        CrewFinishRoom(
            crews: crews, gameId: room.gameId, title: room.puzzle, room: room.room, onNext: { went.next.append($0) },
            onCrew: { went.crews.append($0) }
        ).rows(room, model)
    }

    private func puzzleRow(_ model: FinishOfferModel, _ room: FinishedRoom) -> FinishPuzzle? {
        rows(model, room).first { $0.place == .puzzle } as? FinishPuzzle
    }

    private func nextRow(_ model: FinishOfferModel, _ room: FinishedRoom) throws -> FinishNext {
        try XCTUnwrap(rows(model, room).first { $0.place == .next } as? FinishNext)
    }

    private func settle() async { try? await Task.sleep(for: .milliseconds(40)) }

    private func has(_ crew: Crew, may: Bool = true) -> PuzzleIn {
        .crew(RoomCrew(brief: crew.brief, canRemovePuzzle: may))
    }

    // MARK: The question

    func test_twoOfACrewOfFive_areAskedToAddThePuzzle_beforeTheNextOne() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"])
        XCTAssertEqual(rows(model, room).map(\.place), [.puzzle, .next])
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.title(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(row.lines, [Words.body(names: "Priya Raman, Wes Clarke, and Dot Moreau")])
        XCTAssertEqual(row.choices, [.init(press: .addPuzzle("sun"), title: Words.add(crew: "Sunday crew"))])
        XCTAssertEqual(row.main, .addPuzzle("sun"))
    }

    func test_withNobodyMissing_nothingIsSaidOfWhoWillSee() async throws {
        let model = await open([duo])
        XCTAssertEqual(try XCTUnwrap(puzzleRow(model, room(["maya", "theo", "oskar"]))).lines, [])
    }

    func test_moreCrews_haveAButtonEach_theFewestDifferencesFirst_andNoneIsTheMainOne() async throws {
        let model = await open([sun, unnamed, duo])
        let row = try XCTUnwrap(puzzleRow(model, room(["maya", "theo"])))
        XCTAssertEqual(row.title, Words.titleMany(puzzle: puzzle))
        XCTAssertEqual(row.lines, [Words.bodyMany])
        XCTAssertEqual(
            row.choices.map(\.title),
            [
                Words.add(crew: "Duo"), Words.addUnnamed(crew: "Theo Adeyemi and Priya Raman"),
                Words.add(crew: "Sunday crew"),
            ])
        XCTAssertNil(row.main)
    }

    func test_aCrewNobodyNamed_isSaidByItsPeople() async throws {
        let model = await open([unnamed])
        let row = try XCTUnwrap(puzzleRow(model, room(["maya", "theo", "priya"])))
        XCTAssertEqual(row.title, Words.titleUnnamed(puzzle: puzzle, crew: "Theo Adeyemi and Priya Raman"))
    }

    /// One filled button at a time: the puzzle's, and then the next puzzle's.
    func test_theNextPuzzleIsTheMainThing_onceThisOneIsSettled() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        XCTAssertNil(try nextRow(model, room).main)
        server.made = .success(duo)
        server.puzzleIn = has(duo)
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await settle()
        XCTAssertNil(try XCTUnwrap(puzzleRow(model, room)).main)
        XCTAssertEqual(try nextRow(model, room).main, .next)
    }

    /// People are waiting for that answer, and this puzzle can wait.
    func test_anInvitationToTheNextPuzzle_keepsTheFilledButton() async throws {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p", from: "g"))])
        let model = await open([duo])
        let room = room(["maya", "theo"])
        crews.stand(at: .room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish(gameId: "g", crewId: "duo", completedAt: room.completedAt, playing: false))
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.choices.map(\.press), [.addPuzzle("duo")])
        XCTAssertNil(row.main)
        XCTAssertEqual(try nextRow(model, room).main, .join)
    }

    // MARK: What else a finish asks

    /// They share a crew, so a new one is the last thing offered and never the question.
    func test_peopleWhoShareACrew_areNotAskedToMakeOne() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"])
        let next = try nextRow(model, room)
        XCTAssertEqual(next.title, Copy.crews.finish.againWith(crew: "Sunday crew"))
        XCTAssertEqual(next.choices.map(\.press), [.next, .make])
        XCTAssertEqual(next.choices.last?.title, Copy.crews.finish.newCrew)
        XCTAssertEqual(model.next(next.offer, at: room).crewId, "sun")
        XCTAssertEqual(server.calls("add"), [], "two of five are not the crew, so nothing joins by itself")
    }

    /// With people of no crew beside them they are not that crew, and still have one.
    func test_peopleWhoShareACrew_withOthersBesideThem_areNotAskedToMakeOne() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo", "oskar", "june"])
        let next = try nextRow(model, room)
        XCTAssertEqual(next.title, Copy.crews.finish.again)
        XCTAssertEqual(next.choices.map(\.press), [.next, .make])
        XCTAssertNil(model.next(next.offer, at: room).crewId)
    }

    /// Somebody who came to look afterwards shares the crew all the same.
    func test_nobodyWhoSharesACrew_isAskedToMakeOne_howeverLateTheyCame() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"], joinedAt: ["maya": "2026-12-22T20:30:00.000Z"])
        XCTAssertNil(puzzleRow(model, room), "who did not solve a puzzle cannot add it")
        XCTAssertEqual(try nextRow(model, room).choices.first?.press, .next)
    }

    func test_untilTheCrewsAreKnown_nothingIsAsked_andAfterAFailureNobodyIsAskedToMakeOne() async throws {
        crews.account("maya", features: ["crews"])
        let model = FinishOfferModel(crews: crews)
        XCTAssertEqual(rows(model, room(["maya", "theo"])).count, 0)
        server.crewList = .failure(CrewsFailure(.offline))
        await crews.reload()
        XCTAssertNil(puzzleRow(model, room(["maya", "theo"])))
        XCTAssertEqual(try nextRow(model, room(["maya", "theo"])).choices.map(\.press), [.next])
    }

    // MARK: Adding, and Undo

    func test_adding_sendsThePuzzleAlone_andTheRowSaysSo_withUndo() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"])
        server.made = .success(sun)
        server.puzzleIn = has(sun)
        puzzleRow(model, room)?.act(.addPuzzle("sun"))
        await settle()
        XCTAssertEqual(server.calls("add"), ["add sun "])
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.joined(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(row.lines, [])
        XCTAssertEqual(row.choices, [.init(press: .undoPuzzle, title: Copy.crews.said.undo)])
        XCTAssertEqual(heard, [Words.joined(puzzle: puzzle, crew: "Sunday crew")])
        // The crew has the puzzle now, so the next one is offered to that crew.
        XCTAssertEqual(try nextRow(model, room).title, Copy.crews.finish.againWith(crew: "Sunday crew"))
    }

    func test_undo_takesThePuzzleOut_asksAgain_andTheNextPuzzleDoesNotAddItAgain() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        server.made = .success(duo)
        server.puzzleIn = has(duo)
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await settle()
        puzzleRow(model, room)?.act(.undoPuzzle)
        await settle()
        XCTAssertEqual(server.calls("takeOut"), ["takeOut g duo"])
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.title(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(row.lines, [Copy.crews.said.puzzleRemoved(puzzle: puzzle)])
        try nextRow(model, room).act(.next)
        await settle()
        XCTAssertEqual(server.calls("add").count, 1)
        XCTAssertNil(crews.said())
    }

    func test_anUndoThatFailed_isSaid_andCanBePressedAgain() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        server.made = .success(duo)
        server.puzzleIn = has(duo)
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await settle()
        server.takenOut = .failure(CrewsFailure(.offline))
        puzzleRow(model, room)?.act(.undoPuzzle)
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.lines, [Copy.crews.error.removePuzzle(puzzle: puzzle)])
        XCTAssertEqual(row.choices.map(\.press), [.undoPuzzle])
    }

    func test_aFailure_isSaid_andTheQuestionStands() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"])
        server.made = .failure(CrewsFailure(.offline))
        puzzleRow(model, room)?.act(.addPuzzle("sun"))
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.lines.first, Words.failed(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(row.lines.count, 2, "who will see is still said")
        XCTAssertEqual(row.choices.map(\.press), [.addPuzzle("sun")])
    }

    func test_onePressIsOneRequest() async {
        let model = await open([sun])
        let room = room(["maya", "theo"])
        server.made = .success(sun)
        server.puzzleIn = has(sun)
        for _ in 0..<3 { puzzleRow(model, room)?.act(.addPuzzle("sun")) }
        await settle()
        XCTAssertEqual(server.calls("add").count, 1)
    }

    // MARK: A lost race

    func test_whoeverWasSecond_isToldWhichCrewHasThePuzzle_ifTheyAreInIt_PROTOCOL12d() async throws {
        let model = await open([sun, duo])
        let room = room(["maya", "theo"])
        server.made = .success(sun)
        server.puzzleIn = has(duo)
        puzzleRow(model, room)?.act(.addPuzzle("sun"))
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.joined(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(row.lines, [Words.first(puzzle: puzzle)])
        XCTAssertEqual(row.choices.map(\.press), [.removePuzzle], "nobody undoes what somebody else did")
    }

    /// Nothing is said of a crew the reader is not in, and nothing here adds the puzzle after all.
    func test_whoeverIsNotInTheCrewThatWasFirst_isToldOnlyThatItWasNotAdded_PROTOCOL12d() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        server.made = .success(duo)
        server.puzzleIn = .nowhere
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.failed(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(row.choices, [])
        try nextRow(model, room).act(.next)
        await settle()
        XCTAssertEqual(server.calls("add").count, 1)
    }

    /// A server from before `puzzleIn`: the room itself says.
    func test_aServerThatDoesNotSayWhereThePuzzleIs_isAskedForTheRoom_PROTOCOL12d() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        server.made = .success(duo)
        server.puzzleIn = .unsaid
        server.room = .success(CrewRoom(crew: RoomCrew(brief: duo.brief, canRemovePuzzle: false)))
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await settle()
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.joined(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(row.choices, [], "with no way out there is no Undo")
    }

    // MARK: Taking it out later

    func test_aPuzzleAddedBefore_hasTheWayOut_onlyForWhoeverMay_andItAsksFirst() async throws {
        let model = await open([sun])
        let mine = room(["maya", "theo"], in: RoomCrew(brief: sun.brief, canRemovePuzzle: true))
        let theirs = room(["maya", "theo"], in: RoomCrew(brief: sun.brief, canRemovePuzzle: false))
        XCTAssertNil(puzzleRow(model, theirs))
        let row = try XCTUnwrap(puzzleRow(model, mine))
        XCTAssertEqual(row.title, Words.joined(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(row.choices, [.init(press: .removePuzzle, title: Copy.crews.page.removePuzzle)])
        XCTAssertNil(row.main)

        row.act(.removePuzzle)
        await settle()
        XCTAssertEqual(server.calls("takeOut"), [])
        let words = Copy.crews.confirm.removePuzzle.self
        let question = try XCTUnwrap(model.question)
        XCTAssertEqual(question.title, words.title(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(question.body, words.body)
        XCTAssertEqual(question.yes, words.yes)

        await model.confirm(at: mine)
        XCTAssertNil(model.question)
        XCTAssertEqual(server.calls("takeOut"), ["takeOut g sun"])
        // The room goes on with no crew, and the puzzle can be added again.
        XCTAssertEqual(try XCTUnwrap(puzzleRow(model, mine)).choices.map(\.press), [.addPuzzle("sun")])
    }

    /// Nobody else solved the crew's puzzle, so there is nothing to offer after it is taken out.
    func test_afterTheWayOut_withNoCrewToAddItTo_whatHappenedIsStillSaid() async throws {
        let model = await open([sun])
        let room = room(["maya"], in: RoomCrew(brief: sun.brief, canRemovePuzzle: true))
        puzzleRow(model, room)?.act(.removePuzzle)
        await model.confirm(at: room)
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Copy.crews.said.puzzleRemoved(puzzle: puzzle))
        XCTAssertEqual(row.choices, [])
    }

    // MARK: The other ways in

    func test_exactlyACrew_choosingTheNextPuzzle_addsThisOne_andSaysSoOnTheNextPage_withUndo() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        let went = Went()
        server.made = .success(duo)
        server.puzzleIn = has(duo)
        rows(model, room, went).last?.act(.next)
        await settle()
        XCTAssertEqual(went.next, [NextGame(crewId: "duo", after: nil)])
        XCTAssertEqual(server.calls("add"), ["add duo "])
        let message = try XCTUnwrap(crews.said())
        XCTAssertEqual(message.text, Words.joined(puzzle: puzzle, crew: "Duo"))
        XCTAssertTrue(message.hasUndo)
        crews.places.pressUndo(.heading)
        await settle()
        XCTAssertEqual(server.calls("takeOut"), ["takeOut g duo"])
        XCTAssertEqual(crews.said()?.text, Copy.crews.said.puzzleRemoved(puzzle: puzzle))
        XCTAssertEqual(crews.said()?.hasUndo, false)
    }

    func test_exactlyACrew_choosingTheNextPuzzle_saysThatThisOneWasNotAdded() async throws {
        let model = await open([duo])
        server.made = .failure(CrewsFailure(.offline))
        try nextRow(model, room(["maya", "theo"])).act(.next)
        await settle()
        XCTAssertEqual(crews.said()?.text, Words.failed(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(crews.said()?.hasUndo, false)
    }

    func test_aPuzzleThatIsInACrew_isNotAddedAgain_byChoosingTheNext() async throws {
        let model = await open([duo])
        try nextRow(model, room(["maya", "theo"], in: RoomCrew(brief: duo.brief, canRemovePuzzle: true))).act(.next)
        await settle()
        XCTAssertEqual(server.calls("add"), [])
    }

    /// Whoever leaves with the press still out hears of it in the heading of the page they are on, once, and it is not sent twice.
    func test_whoeverHasGoneOnBeforeTheAnswer_isToldOnThePageTheyAreOn() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo"])
        server.made = .success(duo)
        server.puzzleIn = has(duo)
        server.beforeAdded = { try? await Task.sleep(for: .milliseconds(30)) }
        puzzleRow(model, room)?.act(.addPuzzle("duo"))
        await Task.yield()
        try nextRow(model, room).act(.next)
        for _ in 0..<500 where crews.said() == nil { try? await Task.sleep(for: .milliseconds(10)) }
        await settle()
        XCTAssertEqual(server.calls("add").count, 1)
        XCTAssertEqual(crews.said()?.text, Words.joined(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(crews.said()?.hasUndo, true)
    }

    func test_addingAPerson_saysThatThePuzzleJoinedToo() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo", "oskar"])
        let now = Sample.crew(
            "duo", name: "Duo", [Sample.maya, Sample.theo, Sample.person("oskar", "Oskar", asked: true)])
        server.made = .success(now)
        server.puzzleIn = has(now)
        try nextRow(model, room).act(.add)
        await settle()
        XCTAssertEqual(server.calls("add"), ["add duo oskar"])
        let row = try XCTUnwrap(puzzleRow(model, room))
        XCTAssertEqual(row.title, Words.joined(puzzle: puzzle, crew: "Duo"))
        XCTAssertEqual(row.choices.map(\.press), [.undoPuzzle])
        XCTAssertEqual(try nextRow(model, room).lines, [Copy.crews.finish.invited(names: "Oskar")])
    }

    func test_addingAPerson_saysThatThePuzzleDidNotJoin() async throws {
        let model = await open([duo])
        let room = room(["maya", "theo", "oskar"])
        server.made = .success(duo)
        server.puzzleIn = .nowhere
        try nextRow(model, room).act(.add)
        await settle()
        XCTAssertEqual(puzzleRow(model, room)?.title, Words.failed(puzzle: puzzle, crew: "Duo"))
    }

    func test_makingACrew_saysWhereThePuzzleIs_onThePageItLeadsTo() async throws {
        _ = await open([])
        let made = Sample.crew("new", name: nil, [Sample.maya, Sample.person("wes", "Wes", asked: true)])
        server.made = .success(made)
        server.puzzleIn = has(made)
        _ = await MakeCrewModel(room: room(["maya", "wes"]), crews: crews).make()
        XCTAssertEqual(crews.said()?.text, Words.joinedUnnamed(puzzle: puzzle, crew: "Wes"))
        XCTAssertEqual(crews.said()?.hasUndo, true)

        server.puzzleIn = .nowhere
        _ = await MakeCrewModel(room: room(["maya", "wes"]), crews: crews).make()
        XCTAssertEqual(crews.said()?.text, Words.failedUnnamed(puzzle: puzzle, crew: "Wes"))
    }

    /// The puzzle stays with the crew it was in, and nobody was first to anything.
    func test_makingACrewInTheRoomOfAnother_saysWhereThePuzzleStays() async throws {
        _ = await open([sun])
        let made = Sample.crew("new", name: "Two of us", [Sample.maya, Sample.theo])
        server.made = .success(made)
        server.puzzleIn = has(sun)
        let room = room(["maya", "theo"], in: RoomCrew(brief: sun.brief, canRemovePuzzle: true))
        _ = await MakeCrewModel(room: room, crews: crews).make()
        XCTAssertEqual(crews.said()?.text, Words.joined(puzzle: puzzle, crew: "Sunday crew"))
        XCTAssertEqual(crews.said()?.hasUndo, false)
    }

    // MARK: Who was there

    /// Somebody the room did not know of when it was opened: the server says when they came.
    func test_whoeverCameAfterTheSolve_isNotCounted_onceTheRoomIsReadAgain() async throws {
        let model = await open([sun])
        let room = FinishedRoom(
            gameId: "g", completedAt: "2026-12-22T19:58:00.000Z", puzzle: puzzle, people: [seat("maya"), seat("theo")],
            room: CrewRoom(joinedAt: ["maya": "2026-12-22T19:00:00.000Z"]))
        XCTAssertNotNil(puzzleRow(model, room))
        server.room = .success(CrewRoom(joinedAt: ["theo": "2026-12-22T20:30:00.000Z"]))
        await model.learn(room)
        XCTAssertNil(puzzleRow(model, room))
        await model.learn(room)
        XCTAssertEqual(server.calls("room").count, 1)
    }

    /// Theo has added it while Maya's titles ran.
    func test_aRoomThatWasOpenedBeforeItsSolve_isReadAgainAtItsFinish() async throws {
        let model = await open([sun])
        let room = room(["maya", "theo"], isOver: false)
        server.room = .success(CrewRoom(crew: RoomCrew(brief: sun.brief, canRemovePuzzle: true)))
        await model.learn(room)
        XCTAssertEqual(puzzleRow(model, room)?.choices.map(\.press), [.removePuzzle])
        let over = self.room(["maya", "theo"])
        await FinishOfferModel(crews: crews).learn(over)
        XCTAssertEqual(server.calls("room").count, 1, "one that says all there is to know is not")
    }

    // MARK: Where a finger presses

    private let row = CGRect(x: 0, y: 100, width: 300, height: 120)
    private let button: [(press: FinishNext.Press, frame: CGRect)] = [
        (.addPuzzle("sun"), CGRect(x: 0, y: 176, width: 200, height: 44))
    ]

    /// Absent people will see who solved what, so only the button that says so adds the puzzle.
    func test_theQuestionItself_isNotAPress() {
        func hit(_ x: CGFloat, _ y: CGFloat, floor: CGFloat = .infinity) -> FinishNext.Press? {
            FinishNextTarget.hit(CGPoint(x: x, y: y), row: row, choices: button, isButtonsOnly: true, floor: floor)
        }
        XCTAssertNil(hit(60, 120))
        XCTAssertNil(hit(260, 200))
        XCTAssertEqual(hit(60, 200), .addPuzzle("sun"))
        XCTAssertEqual(hit(203, 173), .addPuzzle("sun"), "a hair outside is still the button")
        XCTAssertNil(hit(60, 200, floor: 190), "behind the bar nothing is pressed")
    }
}
