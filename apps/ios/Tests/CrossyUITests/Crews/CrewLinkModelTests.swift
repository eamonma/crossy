import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What a crew's link is, and what pressing Join came to. The twin of the web's useCrewLink.

@MainActor
final class CrewLinkModelTests: XCTestCase {
    private var server = CrewsStandIn()
    private var model: CrewLinkModel!
    private let view = CrewLinkView(
        name: "Sunday crew",
        people: [CrewLinkPerson(firstName: "Maya", slot: 0), CrewLinkPerson(firstName: nil, slot: 3)], full: false)

    override func setUp() async throws {
        server = CrewsStandIn()
        model = CrewLinkModel(
            token: try XCTUnwrap(CrewToken("mM3nq0aVt8Lx2cYb7RkQzA")), crews: CrewsModel(port: server))
    }

    func test_aLinkSaysWhoIsInTheCrew_andKeepsAPlaceForTheReader() {
        XCTAssertEqual(CrewLinkModel.line(view), "Sunday crew is Maya and Someone.")
        XCTAssertEqual(CrewLinkModel.chairs(view).map(\.stands), [.up, .up, .yours])
        let full = CrewLinkView(name: nil, people: view.people, full: true)
        XCTAssertEqual(CrewLinkModel.chairs(full).map(\.stands), [.up, .up])
        XCTAssertEqual(CrewLinkModel.line(full), "Maya and Someone solve crosswords together.")
    }

    func test_eachEndOfALink_isToldFromTheOthers() async {
        for (code, end) in [
            (APIErrorCode.crewLinkReplaced, CrewLinkModel.Link.replaced), (.crewLinkNotFound, .notFound),
        ] {
            server.link = .failure(CrewsFailure(.code(code)))
            await model.load()
            XCTAssertEqual(model.link, end)
        }
        server.link = .failure(CrewsFailure(.offline))
        await model.load()
        XCTAssertEqual(model.link, .failed(CrewsFailure(.offline)))
    }

    func test_somebodyRemoved_learnsSoOnlyWhenTheyPressJoin() async {
        server.link = .success(view)
        await model.load()
        XCTAssertEqual(model.link, .open(view))
        server.joinedCrew = .failure(CrewsFailure(.code(.denied)))
        let crew = await model.join()
        XCTAssertNil(crew)
        XCTAssertEqual(model.link, .denied)
    }

    func test_theLastPlaceTakenMeanwhile_showsAFullCrew() async {
        server.link = .success(view)
        await model.load()
        server.joinedCrew = .failure(CrewsFailure(.code(.crewFull)))
        _ = await model.join()
        XCTAssertEqual(model.problem, Copy.crews.error.full)
        guard case .open(let now) = model.link else { return XCTFail("closed") }
        XCTAssertTrue(now.full)
    }

    func test_inTwentyCrews_theLinkStaysOpen_andSaysWhy() async {
        server.link = .success(view)
        await model.load()
        server.joinedCrew = .failure(CrewsFailure(.code(.crewLimit)))
        _ = await model.join()
        XCTAssertEqual(model.link, .open(view))
        XCTAssertEqual(model.problem, Copy.crews.error.limit)
    }
}
