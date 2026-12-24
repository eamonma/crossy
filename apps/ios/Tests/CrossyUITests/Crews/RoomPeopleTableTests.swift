import CrossyProtocol
import SwiftUI
import XCTest

@testable import CrossyUI

// Who has a place at a crew's board as its room opens, and where.

@MainActor
final class RoomPeopleTableTests: XCTestCase {
    private func stands(_ arrival: CrewRoomArrival, here: Set<String>) -> [CrewChair.Stands] {
        arrival.chairs(here: here).map(\.stands)
    }

    func test_whoeverStartedTheGame_seesAnOutlineForEachStillToCome_andTheirPlaceTaken() {
        let arrival = CrewRoomArrival(crew: Sample.brief(), you: "maya", hasStarted: true)
        XCTAssertEqual(stands(arrival, here: []), [.up, .asked, .asked])
        XCTAssertEqual(stands(arrival, here: ["maya", "priya"]), [.up, .asked, .up])
    }

    func test_whoeverJoinsAGame_seesWhoIsThere() {
        let arrival = CrewRoomArrival(crew: Sample.brief(), you: "maya", hasStarted: false)
        XCTAssertEqual(stands(arrival, here: ["theo"]), [.up, .up, .back])
    }

    /// The crew's own question is nothing to the room: someone asked into the crew plays like the rest.
    func test_somebodyOnlyAskedIntoTheCrew_takesTheirPlaceLikeAnyone() {
        let crew = Sample.brief("c", name: nil, [Sample.maya, Sample.person("wes", "Wes", asked: true)])
        let arrival = CrewRoomArrival(crew: crew, you: "maya", hasStarted: false)
        XCTAssertEqual(stands(arrival, here: ["wes"]), [.up, .up])
    }

    func test_everyoneFromOneToTwelve_hasOnePlace_andTheReaderIsAtTheFoot() {
        for count in 1...12 {
            let chairs = (0..<count).map { index in
                CrewChair(id: "\(index)", name: "", initial: "", avatarUrl: nil, slot: 0, stands: .up)
            }
            let you = "\(count / 2)"
            let places = CrewBoardSeats<EmptyView>.places(chairs, you: you)
            XCTAssertEqual(Set(places.map(\.id)).count, count)
            XCTAssertEqual(places.first?.id, you)
            XCTAssertEqual(places.first?.side, 0)
        }
    }

    /// The picture grows into the room's own board, whose squares stop growing at the camera's limit.
    func test_aSmallBoard_growsNoLargerThanTheRoomDrawsIt() {
        let layout = SolveLayout.make(
            screen: CGSize(width: 390, height: 844), safeArea: SolveSafeArea(top: 47, bottom: 34))
        let small = RoomPeopleTable.landing(in: layout, rows: 5, cols: 5)
        let whole = layout.boardFrame(rows: 5, cols: 5)
        XCTAssertEqual(small.width, 5 * GridCamera.maxCellPoints, accuracy: 0.01)
        XCTAssertEqual(small.midX, whole.midX, accuracy: 0.01)
        XCTAssertEqual(small.midY, whole.midY, accuracy: 0.01)
        XCTAssertEqual(
            RoomPeopleTable.landing(in: layout, rows: 15, cols: 15), layout.boardFrame(rows: 15, cols: 15))
    }
}
