// What a finished room offers, and when, with no screen (Crews/CrewsAtFinish.swift).

import CrossyCrews
import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class CrewsAtFinishTests: XCTestCase {
    private let server = CrewsStandIn()
    private let store = GameStore()
    private let puzzle = GridPuzzle(rows: 1, cols: 3, blocks: [])
    private var crews: CrewsModel!
    private lazy var atFinish = CrewsAtFinish(store: store)
    private let duo = Sample.crew("duo", name: "Duo", [Sample.maya, Sample.theo])

    override func setUp() async throws {
        UserDefaults.standard.removePersistentDomain(forName: "CrewsAtFinishTests")
        crews = CrewsModel(port: server, shelf: CrewsShelfStore(UserDefaults(suiteName: "CrewsAtFinishTests")!))
        server.crewList = .success([duo])
        crews.account("maya", features: ["crews"])
        await crews.reload()
    }

    override func tearDown() async throws { crews.forget() }

    /// The room as its crews know it.
    private var known: CrewFinishRoom {
        CrewFinishRoom(
            crews: crews, gameId: "g", title: "Tuesday Mini",
            room: CrewRoom(crew: RoomCrew(brief: duo.brief, canRemovePuzzle: false)), onNext: { _ in }, onCrew: { _ in })
    }

    private func sight(isFinished: Bool = true, isPlaying: Bool = false) -> FinishSight {
        FinishSight(puzzle: puzzle, isFinished: isFinished, me: "maya", isPlaying: isPlaying)
    }

    private func solve() {
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "maya", role: .host),
                    board: Board(
                        seq: 1, status: .completed, firstFillAt: "2026-12-22T19:50:00.000Z",
                        completedAt: "2026-12-22T19:58:00.000Z", abandonedAt: nil,
                        cells: (0..<3).map { _ in Cell(v: "A", by: "maya") },
                        participants: ["maya", "theo"].map {
                            Participant(userId: $0, displayName: $0, color: "#3366cc", role: .solver, connected: true)
                        }, cursors: [], recentCommandIds: [], stats: nil))))
    }

    private func stand(_ sight: FinishSight) { atFinish.stand(known, sight, isStill: true) }

    func test_nothingIsOfferedUnderTheTitles_andTheNextPuzzleStandsOnceTheyAreGiven() {
        solve()
        stand(sight(isPlaying: true))
        XCTAssertTrue(atFinish.rows(known, sight(isPlaying: true)).isEmpty)
        stand(sight())
        XCTAssertEqual(atFinish.rows(known, sight()).map(\.place), [.next])
        // The titles again, by a press.
        stand(sight(isPlaying: true))
        XCTAssertEqual(atFinish.rows(known, sight(isPlaying: true)).map(\.place), [.next])
    }

    func test_aRoomStillBeingSolved_orWithNoCrews_offersNothing() {
        solve()
        stand(sight(isFinished: false))
        XCTAssertNil(atFinish.offer)
        atFinish.stand(nil, sight(), isStill: true)
        XCTAssertNil(atFinish.offer)
        XCTAssertTrue(atFinish.rows(nil, sight()).isEmpty)
    }

    /// A finished room opened again may have its puzzle and not its people yet.
    func test_beforeItIsKnownWhoIsInTheRoom_thereIsNoFinish() {
        XCTAssertEqual(store.sync, .connecting)
        XCTAssertNil(atFinish.room(known, sight()))
        solve()
        XCTAssertEqual(atFinish.room(known, sight())?.people.map(\.userId), ["maya", "theo"])
    }

    func test_aRoomThatIsNotOverAfterAll_keepsNothingOfWhatItWasOffered_INV3() {
        solve()
        stand(sight())
        XCTAssertFalse(atFinish.rows(known, sight()).isEmpty)
        stand(sight(isFinished: false, isPlaying: true))
        XCTAssertNil(atFinish.offer)
        stand(sight(isPlaying: true))
        XCTAssertTrue(atFinish.rows(known, sight(isPlaying: true)).isEmpty, "its titles are to come")
    }

    /// What was pressed, and what came of it, is in the offer: the room goes on changing round it.
    func test_theOfferIsTheSameOne_howeverOftenTheRoomChanges() {
        solve()
        stand(sight(isPlaying: true))
        let offer = atFinish.offer
        offer?.isMaking = true
        stand(sight())
        XCTAssertTrue(atFinish.offer === offer)
        XCTAssertEqual(atFinish.offer?.isMaking, true)
    }

    /// An invitation that follows the finish waits for its titles too.
    func test_theCrewsAreToldWhetherTheTitlesRun() async {
        server.list = Sample.list(waiting: [Sample.waiting(Sample.puzzle("p", from: "g"))])
        solve()
        crews.stand(at: .room("g"))
        crews.inFront(true)
        stand(sight(isPlaying: true))
        await waitForUI("the invitation") { self.crews.rows["p"] != nil }
        XCTAssertNil(crews.placement?.card)
        stand(sight())
        await waitForUI("its place") { self.crews.placement?.card == "p" }
    }

    /// The room was opened before its solve, since when somebody may have added the puzzle.
    func test_theRoomIsReadAgainOnce() async {
        solve()
        stand(sight(isPlaying: true))
        await waitForUI("the room") { self.server.calls("room").count == 1 }
        stand(sight())
        for _ in 0..<20 { await Task.yield() }
        XCTAssertEqual(server.calls("room"), ["room g"])
    }
}
