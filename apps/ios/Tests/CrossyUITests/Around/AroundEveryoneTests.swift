import CrossyProtocol
import XCTest

@testable import CrossyUI

// Who stands round the board: apps/web/src/around/everyone.test.ts.

final class AroundEveryoneTests: XCTestCase {
    private func person(_ id: String, connected: Bool = true, watches: Bool = false) -> RosterMember {
        RosterMember(
            userId: id, displayName: id, wireColor: "#000001", avatarUrl: nil, isHost: false, isSpectator: watches,
            connected: connected)
    }

    private func crew(_ ids: String...) -> CrewBrief {
        CrewBrief(
            crewId: "c", name: nil,
            people: ids.enumerated().map { slot, id in
                CrewPerson(
                    userId: id, name: id == "nameless" ? nil : id, avatarUrl: nil, slot: slot, joinedAt: nil,
                    asked: id == "asked")
            })
    }

    /// `name` for somebody in the room and `(name)` for an outline, in the order they stand in.
    private func said(
        _ members: [RosterMember], _ crew: CrewBrief?, isOver: Bool = false, were: Set<String> = []
    ) -> [String] {
        let all = AroundEveryone.of(members, crew: crew, selfUserId: "me", isOver: isOver, were: were)
        XCTAssertEqual(all.here.count + all.toCome.count, all.all.count)
        return all.all.map { all.toCome.contains($0.userId) ? "(\($0.userId))" : $0.userId }
    }

    func test_aloneWithNoCrew_itIsYouAndNobodyElse() {
        XCTAssertEqual(said([person("me")], nil), ["me"])
    }

    func test_eachOfTheCrewWhoHasNotCome_hasAnOutline_somebodyAskedIntoTheCrewToo() {
        XCTAssertEqual(said([person("me")], crew("ada", "me", "bo", "asked")), ["me", "(bo)", "(asked)", "(ada)"])
    }

    func test_anOutlineIsFilledWhereItStands_andNobodyMoves() {
        let of = crew("ada", "me", "bo", "cy")
        XCTAssertEqual(said([person("me"), person("ada")], of), ["me", "(bo)", "(cy)", "ada"])
        XCTAssertEqual(said([person("me"), person("ada"), person("cy")], of), ["me", "(bo)", "cy", "ada"])
    }

    func test_somebodyWhoCameAndWent_orWasWatching_orWasRemoved_isNotStillToCome() {
        XCTAssertEqual(
            said(
                [person("me"), person("ada", connected: false), person("bo", connected: false, watches: true)],
                crew("me", "ada", "bo", "cy"), were: ["cy"]), ["me", "ada"])
    }

    func test_somebodyOfTheRoomWhoIsNotInTheCrew_standsAfterIt() {
        XCTAssertEqual(
            said([person("guest"), person("me"), person("bo")], crew("me", "ada", "bo")),
            ["me", "(ada)", "bo", "guest"])
    }

    func test_onceThePuzzleIsOver_nobodyIsWaitedFor() {
        XCTAssertEqual(said([person("me"), person("bo")], crew("me", "ada", "bo"), isOver: true), ["me", "bo"])
    }

    func test_theyWearTheCrewsColour_andStandAsAnOutline() {
        let all = AroundEveryone.of(
            [person("me")], crew: crew("me", "ada", "nameless"), selfUserId: "me", isOver: false, were: [])
        XCTAssertEqual(all.all.map(\.wireColor), ["#000001", "#000001", "#000002"])
        XCTAssertEqual(all.all.last?.displayName, "Someone")
        XCTAssertEqual(all.standing.map(\.stands), [.here, .toCome, .toCome])
    }
}
