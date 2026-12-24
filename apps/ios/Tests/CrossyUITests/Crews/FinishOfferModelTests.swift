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

    private func room(_ people: [NextGame.Person], crew: CrewBrief? = nil) -> FinishedRoom {
        FinishedRoom(gameId: "g", completedAt: "2026-12-22T19:58:00.000Z", people: people, crew: crew)
    }

    private func open(_ list: [Crew]) async -> FinishOfferModel {
        server.crewList = .success(list)
        crews.account("maya", features: ["crews"])
        await crews.reload()
        return FinishOfferModel(crews: crews)
    }

    private let duo = Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo])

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
        guard case .crew(let crew, let toAdd)? = model.offer(at: room) else { return XCTFail("no crew") }
        XCTAssertEqual(crew.crewId, "duo")
        XCTAssertEqual(toAdd.map(\.userId), ["oskar"])
        XCTAssertEqual(model.said(.crew(crew, toAdd: toAdd), at: room).title, "Add Oskar to Duo?")
        XCTAssertEqual(model.mainTitle(.crew(crew, toAdd: toAdd)), "Add Oskar")
        XCTAssertEqual(model.chairs(.crew(crew, toAdd: toAdd), at: room).map(\.stands), [.up, .up, .asked])

        server.made = .success(
            Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo, Sample.person("oskar", "Oskar", asked: true)]))
        await model.add(toAdd, to: crew, at: room)
        guard let after = model.offer(at: room), case .crew(_, let none) = after else { return XCTFail("no crew") }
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
        guard case .crew(_, let toAdd)? = model.offer(at: room) else { return XCTFail("no crew") }
        XCTAssertEqual(toAdd, [])
    }

    func test_exactlyACrew_makesThePuzzleTheirs_onTheWayToTheNext() async throws {
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo")])
        let offer = try XCTUnwrap(model.offer(at: room))
        XCTAssertEqual(offer, .crew(duo.brief, toAdd: []))
        XCTAssertEqual(model.next(offer, at: room), NextGame(crewId: "duo", after: nil))
        for _ in 0..<20 { await Task.yield() }
        try? await Task.sleep(for: .milliseconds(20))
        XCTAssertEqual(server.calls("add"), ["add duo "])
    }

    func test_somebodyWhoHasAlreadyAskedTheReader_isNotAskedBack() async {
        server.list = Sample.list(waiting: [
            Sample.waiting(Sample.question("q", by: .init(userId: "wes", name: "Wes", inCrew: true)))
        ])
        let model = await open([])
        crews.stand(at: .home)
        crews.inFront(true)
        try? await Task.sleep(for: .milliseconds(40))
        XCTAssertNil(model.offer(at: room([seat("maya"), seat("wes"), seat("dot")])))
    }

    func test_anInvitationThatFollowsThisFinish_standsBeforeAnyOffer() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p", from: "g"))])
        let model = await open([duo])
        let room = room([seat("maya"), seat("theo")])
        crews.stand(at: .room("g"))
        crews.inFront(true)
        crews.finish(CrewsFinish(gameId: "g", crewId: "duo", completedAt: room.completedAt, playing: false))
        try? await Task.sleep(for: .milliseconds(40))
        guard case .invitation(let row)? = model.offer(at: room) else { return XCTFail("no invitation") }
        XCTAssertEqual(row.id, "p")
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
