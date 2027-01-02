import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What a finish offers its people. Which crew they are is vectors/crews/nearest.json; this holds the
// offer to it. The twin of the web's FinishOffer.

@MainActor
final class FinishOfferModelTests: XCTestCase {
    private var server = CrewsStandIn()
    private var crews: CrewsModel!

    override func setUp() async throws {
        server = CrewsStandIn()
        UserDefaults.standard.removePersistentDomain(forName: "FinishOfferModelTests")
        crews = CrewsModel(
            port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "FinishOfferModelTests")!))
    }

    override func tearDown() async throws { crews.forget() }

    private func seat(_ id: String, _ role: Role = .solver, slot: Int = 0) -> NextGame.Person {
        NextGame.Person(
            userId: id, name: id.prefix(1).uppercased() + id.dropFirst(), avatarUrl: nil, slot: slot, role: role)
    }

    private func room(_ people: [NextGame.Person], of crew: Crew? = nil) -> FinishedRoom {
        FinishedRoom(
            gameId: "g", completedAt: "2026-12-22T19:58:00.000Z", puzzle: "Tuesday Mini", people: people,
            room: CrewRoom(crew: crew.map { RoomCrew(brief: $0.brief, canRemovePuzzle: false) }))
    }

    private func open(_ list: [Crew]) async -> FinishOfferModel {
        server.crewList = .success(list)
        crews.account("maya", features: ["crews"])
        await crews.reload()
        return FinishOfferModel(crews: crews)
    }

    private let duo = Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo])
    private let five = Sample.crew(
        "five", name: "Five",
        [Sample.maya, Sample.theo] + ["priya", "june", "lena"].map { Sample.person($0, $0.capitalized) })

    func test_peopleOfNoCrew_areOfferedOne() async {
        let model = await open([])
        let room = room([seat("maya"), seat("wes"), seat("dot"), seat("guest", .spectator)])
        XCTAssertEqual(model.offer(at: room), .make)
        XCTAssertEqual(
            model.said(.make, at: room),
            CrewSaid(Copy.crews.finish.title(names: "Wes and Dot")))
    }

    /// Somebody with a crew knows what one is for. The form says so, and the record keeps its room.
    func test_whatACrewIsFor_isSaidOnTheForm_onlyToSomebodyInNone() async {
        let room = room([seat("maya"), seat("wes")])
        _ = await open([])
        XCTAssertEqual(MakeCrewModel(room: room, crews: crews).purpose, Copy.crews.finish.body)
        _ = await open([Sample.crew("other", [Sample.maya, Sample.person("a", "A")])])
        XCTAssertNil(MakeCrewModel(room: room, crews: crews).purpose)
    }

    func test_beforeTheCrewsAreRead_nothingIsOffered() async {
        crews.account("maya", features: ["crews"])
        let model = FinishOfferModel(crews: crews)
        XCTAssertNil(model.offer(at: room([seat("maya"), seat("wes")])))
    }

    func test_somebodyAlone_orWatching_isOfferedNothing() async {
        let model = await open([])
        XCTAssertNil(model.offer(at: room([seat("maya")])))
        XCTAssertNil(model.offer(at: room([seat("maya", .spectator), seat("wes"), seat("dot")])))
    }

    func test_nearlyACrew_offersToAddWhoeverIsNew_thenTheNextPuzzle() async {
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo"), seat("oskar")])
        guard case .crew(let crew, let toAdd, let makes)? = model.offer(at: room) else { return XCTFail("no crew") }
        XCTAssertEqual(crew.crewId, "duo")
        XCTAssertEqual(toAdd.map(\.userId), ["oskar"])
        let offer = FinishOfferModel.Offer.crew(crew, toAdd: toAdd, makes: makes)
        XCTAssertEqual(model.said(offer, at: room).title, "Add Oskar to Duo?")
        XCTAssertEqual(model.mainTitle(offer), "Add Oskar")

        server.made = .success(
            Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo, Sample.person("oskar", "Oskar", asked: true)]))
        await model.add(toAdd, to: crew, at: room)
        guard let after = model.offer(at: room), case .crew(_, let none, _) = after else { return XCTFail("no crew") }
        XCTAssertEqual(none, [])
        XCTAssertEqual(
            model.said(after, at: room),
            CrewSaid(Copy.crews.finish.againWith(crew: "Duo"), Copy.crews.finish.invited(names: "Oskar")))
        XCTAssertEqual(model.next(after, at: room), NextGame(crewId: "duo", after: nil))
    }

    func test_somebodyTheServerWouldNotAsk_isNotOfferedAgain_andNoReasonIsGiven() async {
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo"), seat("oskar")])
        server.made = .success(duo)
        await model.add([seat("oskar")], to: duo.brief, at: room)
        XCTAssertEqual(model.problem, Copy.crews.finish.notInvited(names: "Oskar"))
        guard case .crew(_, let toAdd, _)? = model.offer(at: room) else { return XCTFail("no crew") }
        XCTAssertEqual(toAdd, [])
    }

    func test_exactlyACrew_makesThePuzzleTheirs_onTheWayToTheNext() async throws {
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo")])
        let offer = try XCTUnwrap(model.offer(at: room))
        XCTAssertEqual(offer, .crew(duo.brief, toAdd: [], makes: false))
        XCTAssertEqual(model.next(offer, at: room), NextGame(crewId: "duo", after: nil))
        await waitForUI("add") { !self.server.calls("add").isEmpty }
        XCTAssertEqual(server.calls("add"), ["add duo "])
    }

    func test_somebodyWhoHasAlreadyAskedTheReader_isNotAskedBack() async {
        server.list = Sample.list(waiting: [
            Sample.waiting(Sample.question("q", by: .init(userId: "wes", name: "Wes", inCrew: true)))
        ])
        let model = await open([])
        crews.stand(at: .home)
        crews.inFront(true)
        await waitForUI("the question") { self.crews.rows["q"] != nil }
        XCTAssertNil(model.offer(at: room([seat("maya"), seat("wes"), seat("dot")])))
    }

    func test_anInvitationThatFollowsThisFinish_standsBeforeAnyOffer() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p", from: "g"))])
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo")])
        crews.stand(at: .room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish(gameId: "g", crewId: "duo", completedAt: room.completedAt, playing: false))
        await waitForUI("the invitation") { self.crews.rows["p"] != nil }
        guard case .invitation(let row)? = model.offer(at: room) else { return XCTFail("no invitation") }
        XCTAssertEqual(row.id, "p")
    }

    // MARK: On the timeline

    /// The offer as the finished room's timeline ends on it, and what its presses came to.
    private func next(_ model: FinishOfferModel, _ room: FinishedRoom, _ on: Said) -> FinishNext? {
        model.offer(at: room).map {
            FinishNext(
                room: room,
                finish: CrewFinishRoom(
                    crews: crews, gameId: room.gameId, title: nil, room: room.room, onNext: { on.next.append($0) },
                    onCrew: { on.crews.append($0) }), model: model, offer: $0)
        }
    }

    private final class Said {
        var next: [NextGame] = []
        var crews: [String] = []
    }

    func test_theCrewsNextPuzzleIsOneQuestionWithOneThingToPress() async throws {
        let model = await open([duo])
        let on = Said()
        let next = try XCTUnwrap(next(model, room([seat("maya"), seat("theo")]), on))
        XCTAssertEqual(next.title, "Solve another puzzle with Duo?")
        XCTAssertEqual(next.lines, [])
        XCTAssertEqual(next.choices, [.init(press: .next, title: "Choose next puzzle")])
        next.act(.next)
        XCTAssertEqual(on.next, [NextGame(crewId: "duo", after: nil)])
    }

    func test_twoOfACrewOfFive_areOfferedThatCrew_andThenOneOfTheirOwn() async throws {
        let model = await open([five])
        let on = Said()
        let pair = room([seat("maya"), seat("theo")])
        let next = try XCTUnwrap(next(model, pair, on))
        XCTAssertEqual(next.title, "Solve another puzzle with Five?")
        XCTAssertEqual(next.choices.map(\.press), [.next, .make])
        next.act(.next)
        XCTAssertEqual(on.next.map(\.crewId), ["five"])
        XCTAssertEqual(on.next.first?.after?.gameId, "g", "New game has these people to choose as well")

        let form = MakeCrewModel(room: pair, crews: crews)
        XCTAssertEqual(form.line, Copy.crews.finish.name.same(crew: "Five"))
        XCTAssertTrue(form.canMake)
    }

    func test_inTheCrewsOwnRoom_thoseWhoWereThereAreNotOfferedANewCrew() async throws {
        let model = await open([five])
        let theirs = room([seat("maya"), seat("theo")], of: five)
        XCTAssertEqual(try XCTUnwrap(next(model, theirs, Said())).choices.map(\.press), [.next])
    }

    func test_peopleOfNoCrewMakeOneOrChooseAPuzzle() async throws {
        let model = await open([])
        let on = Said()
        let next = try XCTUnwrap(next(model, room([seat("maya"), seat("wes")]), on))
        XCTAssertEqual(next.choices.map(\.press), [.make, .next])
        next.act(.make)
        XCTAssertTrue(model.isMaking)
        next.finish.made(.crew("new"), model)
        XCTAssertFalse(model.isMaking)
        XCTAssertEqual(on.crews, ["new"])
        next.finish.made(.kept, model)
        XCTAssertEqual(next.lines, [Copy.crews.finish.name.kept])
    }

    func test_somebodyNewIsAddedFromTheRow_andWhatBecameOfItIsSaidThere() async throws {
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo"), seat("oskar")])
        let next = try XCTUnwrap(next(model, room, Said()))
        XCTAssertEqual(next.choices.map(\.press), [.add, .next, .make])
        XCTAssertEqual(next.choices.first?.title, "Add Oskar")
        server.made = .failure(CrewsFailure(.offline))
        next.act(.add)
        await waitForUI("the problem") { model.problem != nil }
        XCTAssertNotNil(model.problem)
        XCTAssertEqual(next.lines, [model.problem])
    }

    func test_anInvitationIsAnsweredFromTheRow() async throws {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p", from: "g"))])
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo")])
        crews.stand(at: .room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish(gameId: "g", crewId: "duo", completedAt: room.completedAt, playing: false))
        await waitForUI("the invitation") { self.crews.rows["p"] != nil }
        let next = try XCTUnwrap(next(model, room, Said()))
        XCTAssertEqual(next.choices.map(\.press), [.join, .notNow])
        next.act(.join)
        await waitForUI("join") { !self.server.calls("join").isEmpty }
        XCTAssertEqual(server.calls("join"), ["join p"])
    }

    // MARK: Making a crew

    func test_theForm_leavesPeopleOut_andNeverTheReader() async {
        _ = await open([])
        let form = MakeCrewModel(room: room([seat("maya"), seat("theo"), seat("wes")]), crews: crews)
        XCTAssertEqual(form.unnamed, "Theo and Wes")
        form.toggle("wes")
        form.toggle("maya")
        XCTAssertEqual(form.staying.map(\.userId), ["maya", "theo"])
        form.name = "  Tuesday people "
        server.made = .success(Sample.crew("new", name: "Tuesday people", [Sample.maya, Sample.theo]))
        let made = await form.make()
        XCTAssertEqual(made, .crew("new"))
        XCTAssertEqual(server.calls("make"), ["make theo"])
        form.toggle("theo")
        XCTAssertFalse(form.canMake)
    }

    func test_exactlyACrewTheReaderHas_cannotBeMadeAgain() async {
        _ = await open([duo])
        let form = MakeCrewModel(room: room([seat("maya"), seat("theo"), seat("wes")]), crews: crews)
        XCTAssertEqual(form.line, Copy.crews.finish.name.near(crew: "Duo"))
        XCTAssertTrue(form.canMake)
        form.toggle("wes")
        XCTAssertEqual(form.line, Copy.crews.finish.name.same(crew: "Duo"))
        XCTAssertFalse(form.canMake)
    }

    func test_twoPeoplePressAtOneFinish_andTheSecondIsToldAnInvitationIsComing() async {
        let model = await open([])
        let form = MakeCrewModel(room: room([seat("maya"), seat("theo")]), crews: crews)
        server.made = .failure(CrewsFailure(.code(.crewKept), crewId: "x"))
        let made = await form.make()
        XCTAssertEqual(made, .kept)
        model.say(CrewsFailure(.code(.crewKept)))
        XCTAssertEqual(model.problem, Copy.crews.finish.name.kept)
    }
}
