import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Whom a held clue can be asked of, and when (design/solve/ASKING.md A3, A4, A7, A8).

final class AskPeopleTests: XCTestCase {
    private let me = AskSample.member("me", connected: true)
    private let clue = AskSample.clues.across[1]

    // MARK: - A3

    func test_A3_everybodyElseOfTheRoom_awayFirst_eachInTheOrderTheyJoined() {
        let roster = [
            AskSample.member("host", connected: true), me, AskSample.member("leon"),
            AskSample.member("guest", isSpectator: true), AskSample.member("ana", connected: true),
        ]
        let people = AskPeople.of(roster: roster, crews: [], selfUserId: "me")
        XCTAssertEqual(people.room.map(\.userId), ["leon", "guest", "host", "ana"])
        XCTAssertTrue(people.everyone)
    }

    func test_A3_thePeopleOfTheCrews_eachOnce_withNoSeatInTheRoom_andNobodyWhoHasNotComeIn() {
        let crews = [
            AskSample.crew("c1", ["me", "leon", "ivo"].map { AskSample.person($0) }),
            AskSample.crew(
                "c2",
                [
                    AskSample.person("ivo"), AskSample.person("sena"),
                    AskSample.person("mara", joined: false, asked: true),
                ]),
        ]
        let people = AskPeople.of(roster: [me, AskSample.member("leon")], crews: crews, selfUserId: "me")
        XCTAssertEqual(people.crews.map(\.userId), ["ivo", "sena"])
        XCTAssertEqual(people.room.map(\.userId), ["leon"])
    }

    func test_A3_aPartWithNobodyInIt_isLeftOut() {
        XCTAssertTrue(AskPeople.of(roster: [me], crews: [], selfUserId: "me").isEmpty)
        let away = AskPeople.of(roster: [me, AskSample.member("leon")], crews: [], selfUserId: "me")
        XCTAssertFalse(away.everyone, "nobody else is here to be shown the clue")
        XCTAssertTrue(away.crews.isEmpty)
    }

    /// Being asked says nothing of anybody, so nobody is drawn fainter than anybody else.
    func test_A22_aFaceIsNeverFaint() {
        XCTAssertTrue(AskSample.member("leon").atFullStrength.connected)
    }

    // MARK: - A4

    func test_A4_aHostOrASolver_whileThePuzzleIsOn_onAClueWithAnEmptySquare() {
        func offered(_ seated: Bool, _ status: RoomStatus, _ filled: Set<Int>) -> Bool {
            AskPeople.isOffered(clue, isSeated: seated, status: status, filled: filled)
        }
        XCTAssertTrue(offered(true, .ongoing, []))
        XCTAssertTrue(offered(true, .ongoing, [3, 5]))
        XCTAssertFalse(offered(false, .ongoing, []))
        XCTAssertFalse(offered(true, .completed, []))
        XCTAssertFalse(offered(true, .abandoned, []))
        XCTAssertFalse(offered(true, .ongoing, [3, 4, 5]))
    }

    // MARK: - A7

    func test_A7_theSendersOwnSquare_whenTheHeldClueHoldsIt_inTheCluesDirection() {
        let from = GridSelection(cell: 4, isAcross: false)
        XCTAssertEqual(
            AskPeople.called(clue, from: from, filled: [3]), GridSelection(cell: 4, isAcross: true))
    }

    func test_A7_elseTheFirstEmptySquare_orTheFirstOfAFullWord() {
        let from = GridSelection(cell: 8, isAcross: false)
        XCTAssertEqual(
            AskPeople.called(clue, from: from, filled: [3]), GridSelection(cell: 4, isAcross: true))
        XCTAssertEqual(
            AskPeople.called(clue, from: from, filled: [3, 4, 5]), GridSelection(cell: 3, isAcross: true))
    }

    // MARK: - A8

    func test_A8_whoeverIsAway_theMostRecentlyHereFirst() {
        let roster = [me] + ["a", "b", "c"].map { AskSample.member($0) } + [AskSample.member("d", connected: true)]
        let away = AskPeople.away(roster: roster, departed: ["c", "gone"], selfUserId: "me")
        XCTAssertEqual(away.map(\.userId), ["c", "a", "b"])
    }

    func test_aSlotIsDrawnInItsOwnColour() {
        for slot in 0..<12 { XCTAssertEqual(IdentityRoster.slot(forWireColor: IdentityRoster.wire(slot: slot)), slot) }
    }
}
