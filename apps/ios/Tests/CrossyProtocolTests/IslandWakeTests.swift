import CrossyProtocol
import Foundation
import XCTest

// The island's wake rules: which event wakes Crosstopher, for how long, what wins when two
// overlap, and that each milestone fires once per game. Pure: states and instants in, the
// moment out.
final class IslandWakeTests: XCTestCase {
    private let t0 = Date(timeIntervalSince1970: 1_000_000)

    private func puck(_ initial: String, _ id: String?, connected: Bool = true) -> IslandPuck {
        IslandPuck(initial: initial, red: 10, green: 20, blue: 30, connected: connected, userId: id)
    }

    private func room(
        _ pucks: [IslandPuck], filled: Int, total: Int = 120,
        status: IslandStatus = .ongoing, completedAt: Date? = nil
    ) -> IslandContentState {
        IslandContentState(
            pucks: pucks, filled: filled, total: total, status: status,
            completedAt: completedAt.map { ISO8601DateFormatter().string(from: $0) })
    }

    private var crew: [IslandPuck] { [puck("E", "e"), puck("A", "a")] }

    private func at(_ seconds: Double) -> Date { t0.addingTimeInterval(seconds) }

    // MARK: - Lengths

    func test_eachBeatWakesHimForItsLength() {
        XCTAssertEqual(IslandBeat.join.seconds, 8)
        XCTAssertEqual(IslandBeat.half.seconds, 10)
        XCTAssertEqual(IslandBeat.threeQuarters.seconds, 10)
        XCTAssertEqual(IslandBeat.finish.seconds, 15)
    }

    // MARK: - Seeding

    func test_aSeededGameIsAsleepAndFiresNothingAlreadyTrue() {
        var wake = IslandWake(seeding: room(crew, filled: 80), at: t0)
        XCTAssertNil(wake.awake(at: t0))
        // Half was passed before the island existed: it never fires for this game.
        XCTAssertNil(wake.observe(room(crew, filled: 81), at: at(1)))
        XCTAssertNil(wake.awake(at: at(1)))
    }

    func test_reseedingMarksWhatHappenedInTheForegroundWithoutWaking() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        // Back in the room: M arrived and the grid passed half while the person watched.
        wake.seed(room(crew + [puck("M", "m")], filled: 70), at: at(60))
        XCTAssertNil(wake.awake(at: at(60)))
        XCTAssertNil(wake.observe(room(crew + [puck("M", "m")], filled: 71), at: at(61)))
    }

    // MARK: - Joins

    func test_aNewConnectedPuckWakesHimForAJoin() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        let moment = wake.observe(room(crew + [puck("M", "m")], filled: 30), at: at(5))
        XCTAssertEqual(moment, IslandWake.Moment(beat: .join, initial: "M", until: at(13)))
        XCTAssertEqual(wake.awake(at: at(12.9))?.beat, .join)
        XCTAssertNil(wake.awake(at: at(13)))
    }

    func test_aReturnIsNotAJoin() {
        var wake = IslandWake(seeding: room([puck("E", "e"), puck("A", "a", connected: false)], filled: 30), at: t0)
        XCTAssertNil(wake.observe(room(crew, filled: 30), at: at(5)))
    }

    func test_anUnseenPuckArrivingAwayIsNotAJoin() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        XCTAssertNil(wake.observe(room(crew + [puck("M", "m", connected: false)], filled: 30), at: at(5)))
        // And once seen, connecting later is a return, not a join.
        XCTAssertNil(wake.observe(room(crew + [puck("M", "m")], filled: 30), at: at(6)))
    }

    func test_aPuckWithNoUserIdIsKnownByItsInitialAndColor() {
        var wake = IslandWake(seeding: room([puck("E", nil)], filled: 30), at: t0)
        XCTAssertNil(wake.observe(room([puck("E", nil)], filled: 31), at: at(1)))
        let moment = wake.observe(room([puck("E", nil), puck("M", nil)], filled: 31), at: at(2))
        XCTAssertEqual(moment?.beat, .join)
        XCTAssertEqual(moment?.initial, "M")
    }

    func test_aSecondJoinRestartsTheWindowWithTheNewcomer() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew + [puck("M", "m")], filled: 30), at: at(1))
        let moment = wake.observe(room(crew + [puck("M", "m"), puck("J", "j")], filled: 30), at: at(4))
        XCTAssertEqual(moment, IslandWake.Moment(beat: .join, initial: "J", until: at(12)))
    }

    // MARK: - Milestones, once per game

    func test_halfAndThreeQuartersWakeHimOnceEach() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        XCTAssertNil(wake.observe(room(crew, filled: 59), at: at(1)))
        XCTAssertEqual(wake.observe(room(crew, filled: 60), at: at(2)), .init(beat: .half, initial: nil, until: at(12)))
        XCTAssertEqual(
            wake.observe(room(crew, filled: 90), at: at(40)),
            .init(beat: .threeQuarters, initial: nil, until: at(50)))
    }

    func test_aMilestoneNeverFiresTwiceInOneGame() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew, filled: 61), at: at(1))
        // Someone erases back under half and fills past it again.
        XCTAssertNil(wake.observe(room(crew, filled: 58), at: at(30)))
        XCTAssertNil(wake.observe(room(crew, filled: 62), at: at(31)))
        XCTAssertNil(wake.awake(at: at(31)))
    }

    func test_crossingBothQuartersInOnePushWakesForThreeQuartersAlone() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        XCTAssertEqual(wake.observe(room(crew, filled: 100), at: at(1))?.beat, .threeQuarters)
        // Half is spent too: it never fires afterwards.
        XCTAssertNil(wake.observe(room(crew, filled: 101), at: at(20)))
    }

    func test_aGridWithNoTotalReachesNoMilestone() {
        var wake = IslandWake(seeding: room(crew, filled: 0, total: 0), at: t0)
        XCTAssertNil(wake.observe(room(crew, filled: 0, total: 0), at: at(1)))
    }

    // MARK: - The finish and the end

    func test_theFinishWakesHimFromTheCompletionInstant() {
        var wake = IslandWake(seeding: room(crew, filled: 100), at: t0)
        let done = room(crew, filled: 120, status: .completed, completedAt: at(9))
        XCTAssertEqual(wake.observe(done, at: at(10)), .init(beat: .finish, initial: nil, until: at(24)))
        // The end event re-renders the same frame: asleep once the beat is over.
        XCTAssertEqual(wake.observe(done, at: at(23))?.beat, .finish)
        XCTAssertNil(wake.observe(done, at: at(70)))
    }

    func test_aFinishSeenLateDoesNotWakeHim() {
        var wake = IslandWake(seeding: room(crew, filled: 100), at: t0)
        let done = room(crew, filled: 120, status: .completed, completedAt: at(0))
        XCTAssertNil(wake.observe(done, at: at(60)))
    }

    func test_aCompletionStampAheadOfTheDeviceClockStartsTheFinishNow() {
        var wake = IslandWake(seeding: room(crew, filled: 100), at: t0)
        let done = room(crew, filled: 120, status: .completed, completedAt: at(30))
        XCTAssertEqual(wake.observe(done, at: at(10))?.until, at(25))
    }

    func test_aFinishWithNoStampStartsNow() {
        var wake = IslandWake(seeding: room(crew, filled: 100), at: t0)
        let done = room(crew, filled: 120, status: .completed)
        XCTAssertEqual(wake.observe(done, at: at(10))?.until, at(25))
    }

    func test_aRoomOpenedFinishedNeverWakes() {
        var wake = IslandWake(
            seeding: room(crew, filled: 120, status: .completed, completedAt: t0), at: t0)
        XCTAssertNil(wake.observe(room(crew, filled: 120, status: .completed, completedAt: t0), at: at(1)))
    }

    func test_anAbandonedRoomPutsHimToSleep() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew + [puck("M", "m")], filled: 30), at: at(1))
        XCTAssertNil(wake.observe(room(crew + [puck("M", "m")], filled: 30, status: .abandoned), at: at(2)))
        XCTAssertNil(wake.awake(at: at(3)))
    }

    // MARK: - Overlap

    func test_aHigherBeatTakesOverALowerOne() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew + [puck("M", "m")], filled: 30), at: at(1))
        XCTAssertEqual(
            wake.observe(room(crew + [puck("M", "m")], filled: 60), at: at(3)),
            .init(beat: .half, initial: nil, until: at(13)))
    }

    func test_aLowerBeatDuringAHigherOneIsDropped() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew, filled: 90), at: at(1))
        // M joins while he is awake for three quarters: the quarter holds, the join is spent.
        let moment = wake.observe(room(crew + [puck("M", "m")], filled: 90), at: at(4))
        XCTAssertEqual(moment, .init(beat: .threeQuarters, initial: nil, until: at(11)))
        XCTAssertNil(wake.observe(room(crew + [puck("M", "m")], filled: 91), at: at(12)))
    }

    func test_aJoinAndAMilestoneInOnePushWakeForTheMilestone() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        XCTAssertEqual(wake.observe(room(crew + [puck("M", "m")], filled: 60), at: at(1))?.beat, .half)
    }

    func test_theFinishOutranksEverything() {
        XCTAssertLessThan(IslandBeat.join, .half)
        XCTAssertLessThan(IslandBeat.half, .threeQuarters)
        XCTAssertLessThan(IslandBeat.threeQuarters, .finish)
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew, filled: 90), at: at(1))
        let done = room(crew + [puck("M", "m")], filled: 120, status: .completed, completedAt: at(2))
        XCTAssertEqual(wake.observe(done, at: at(2))?.beat, .finish)
    }

    func test_aBeatAfterTheLastOneEndedWakesHimAgain() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew, filled: 90), at: at(1))
        XCTAssertEqual(wake.observe(room(crew + [puck("M", "m")], filled: 90), at: at(20))?.beat, .join)
    }

    // MARK: - Renders

    func test_aRepeatedRenderOfTheSameStateFiresNothingNew() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        let joined = room(crew + [puck("M", "m")], filled: 30)
        let first = wake.observe(joined, at: at(1))
        XCTAssertEqual(wake.observe(joined, at: at(2)), first)
        XCTAssertEqual(wake.observe(joined, at: at(3)), first)
    }

    func test_aStateWithNoPucksIsNotAnObservation() {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        let before = wake
        XCTAssertNil(wake.observe(IslandContentState(), at: at(1)))
        XCTAssertEqual(wake, before)
        // The cluster that follows is not news.
        XCTAssertNil(wake.observe(room(crew, filled: 30), at: at(2)))
    }

    func test_theMemoryRoundTripsThroughJSON() throws {
        var wake = IslandWake(seeding: room(crew, filled: 30), at: t0)
        wake.observe(room(crew + [puck("M", "m")], filled: 60), at: at(1))
        let data = try JSONEncoder().encode(wake)
        XCTAssertEqual(try JSONDecoder().decode(IslandWake.self, from: data), wake)
    }

    // MARK: - The book: one memory per game

    func test_theBookSeedsAGameItHasNeverSeenWithoutWaking() {
        var book = IslandWakeBook()
        XCTAssertNil(book.observe(game: "g1", state: room(crew, filled: 90), at: t0))
        XCTAssertEqual(book.observe(game: "g1", state: room(crew + [puck("M", "m")], filled: 90), at: at(1))?.beat, .join)
    }

    func test_theBookKeepsGamesApart() {
        var book = IslandWakeBook()
        book.seed(game: "g1", state: room(crew, filled: 30), at: t0)
        book.observe(game: "g1", state: room(crew, filled: 60), at: at(1))
        book.seed(game: "g2", state: room(crew, filled: 30), at: at(2))
        XCTAssertEqual(book.observe(game: "g2", state: room(crew, filled: 60), at: at(3))?.beat, .half)
    }

    func test_theBookForgetsAGame() {
        var book = IslandWakeBook()
        book.seed(game: "g1", state: room(crew, filled: 70), at: t0)
        book.forget(game: "g1")
        book.seed(game: "g1", state: room(crew, filled: 30), at: at(1))
        XCTAssertEqual(book.observe(game: "g1", state: room(crew, filled: 60), at: at(2))?.beat, .half)
    }

    func test_theBookKeepsOnlyTheMostRecentGames() {
        var book = IslandWakeBook()
        for index in 0...IslandWakeBook.capacity {
            book.seed(game: "g\(index)", state: room(crew, filled: 70), at: at(Double(index)))
        }
        XCTAssertEqual(book.games.count, IslandWakeBook.capacity)
        XCTAssertNil(book.games["g0"])
        XCTAssertNotNil(book.games["g\(IslandWakeBook.capacity)"])
    }

    func test_aGameIsKeyedByItsIdOrElseItsAnchor() {
        XCTAssertEqual(IslandWakeBook.key(gameId: "abc", firstFillAt: t0), "abc")
        XCTAssertEqual(IslandWakeBook.key(gameId: nil, firstFillAt: t0), "anchor-1000000")
    }
}
