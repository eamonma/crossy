import CrossyCrews
import XCTest

// When `GET /invitations` is asked (PROTOCOL.md section 12d, "When to ask"). The clock is a number the
// test moves.

final class InvitationTimingTests: XCTestCase {
    private typealias Effect = InvitationTiming.Effect

    /// 2026-12-22T20:00:00.000Z
    private let start: Int64 = 1_797_969_600_000
    private var now: Int64 = 0
    private var timing = InvitationTiming()

    override func setUp() {
        now = start
        timing = InvitationTiming()
    }

    @discardableResult
    private func tell(_ input: InvitationTiming.Input) -> [Effect] {
        timing.handle(input, at: now)
    }

    /// An account with crews, in front, on home, its first ask answered.
    private func settled(tag: String? = "t-1") {
        tell(.features(["crews"]))
        tell(.screen("home", solvedAt: nil))
        XCTAssertEqual(tell(.inFront(true)), [.ask(turn: 1, tag: nil)])
        XCTAssertEqual(tell(.answered(turn: 1, .list(tag: tag))), [.take(turn: 1)])
    }

    /// Lets the time pass as a driver would, ticking when due, answering each ask at once. Returns
    /// when each ask went out, in seconds from the start.
    private func asks(for seconds: Int64) -> [Int64] {
        let end = now + seconds * 1000
        var times: [Int64] = []
        while let due = timing.dueAt, due <= end {
            now = max(now, due)
            for case .ask(let turn, _) in tell(.tick) {
                times.append((now - start) / 1000)
                tell(.answered(turn: turn, .unchanged))
            }
        }
        now = end
        return times
    }

    // MARK: - While somebody is looking

    func test_everyThirtySecondsInFront_PROTOCOL12d() {
        settled()
        XCTAssertEqual(asks(for: 120), [30, 60, 90, 120])
    }

    func test_nothingInTheBackground_PROTOCOL12d() {
        settled()
        tell(.inFront(false))
        XCTAssertNil(timing.dueAt)
        for input in [.tick, .online, .acting, .acted, .screen("crew", solvedAt: nil), .features(["crews"])]
            as [InvitationTiming.Input]
        {
            XCTAssertEqual(tell(input), [], "\(input)")
            XCTAssertNil(timing.dueAt, "\(input)")
        }
    }

    func test_atOnceOnReturn_andThirtySecondsFromThere_PROTOCOL12d() {
        settled()
        now += 5000
        tell(.inFront(false))
        now += 3000
        XCTAssertEqual(tell(.inFront(true)), [.ask(turn: 2, tag: "t-1")])
        XCTAssertEqual(timing.dueAt, now + 30_000)
        XCTAssertEqual(tell(.inFront(true)), [], "it was in front already")
    }

    func test_atOnceOnComingOnline_onAChangeOfScreen_andAfterAnAnswer_PROTOCOL12d() {
        settled()
        XCTAssertEqual(tell(.online), [.ask(turn: 2, tag: "t-1")])
        XCTAssertEqual(tell(.screen("crew", solvedAt: nil)), [.ask(turn: 3, tag: "t-1")])
        XCTAssertEqual(tell(.screen("crew", solvedAt: nil)), [], "the same screen")
        XCTAssertEqual(tell(.acted), [.ask(turn: 4, tag: nil)])
    }

    // MARK: - Accounts with nothing to do with crews

    func test_nothingWithoutTheFeature_PROTOCOL12d() {
        for features in [nil, [], ["slop"]] as [[String]?] {
            timing = InvitationTiming()
            if let features { tell(.features(features)) }
            for input in [
                .inFront(true), .online, .acted, .tick,
                .screen("g-1", solvedAt: "2026-12-22T20:00:00Z"),
            ] as [InvitationTiming.Input] {
                XCTAssertEqual(tell(input), [], "\(String(describing: features)) \(input)")
            }
            XCTAssertNil(timing.dueAt)
        }
    }

    func test_theFeatureComingAndGoing_whileInFront() {
        tell(.inFront(true))
        XCTAssertEqual(tell(.features(["slop", "crews"])), [.ask(turn: 1, tag: nil)])
        XCTAssertEqual(tell(.features(["crews"])), [], "it was on already")
        tell(.features([]))
        XCTAssertNil(timing.dueAt)
        XCTAssertEqual(tell(.answered(turn: 1, .list(tag: "t-1"))), [], "no longer asked for")
        XCTAssertEqual(tell(.features(["crews"])), [.ask(turn: 2, tag: nil)], "from nothing")
    }

    // MARK: - A finish

    func test_aFinishIsAskedEveryTenSecondsForThreeMinutes_PROTOCOL12d() {
        settled()
        XCTAssertEqual(
            tell(.screen("g-1", solvedAt: "2026-12-22T20:00:00.000Z")),
            [.ask(turn: 2, tag: "t-1")], "at once")
        XCTAssertEqual(asks(for: 60), [10, 20, 30, 40, 50, 60])
        XCTAssertEqual(asks(for: 180), [
            70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 210, 240,
        ])
    }

    func test_theThreeMinutesAreTheFinishs_notTheVisits_PROTOCOL12d() {
        settled()
        // Opened a minute after the solve, and an old finish not fast at all.
        tell(.screen("g-1", solvedAt: "2026-12-22T19:59:00.000Z"))
        XCTAssertEqual(asks(for: 180).filter { $0 <= 120 }.count, 12)
        tell(.screen("g-2", solvedAt: "2026-12-21T20:00:00.000Z"))
        XCTAssertEqual(timing.dueAt, now + 30_000)
    }

    func test_aBoardThatIsSolvedWhileOnScreen_isAskedAtOnce() {
        settled()
        tell(.screen("g-1", solvedAt: nil))
        now += 1000
        XCTAssertEqual(
            tell(.screen("g-1", solvedAt: "2026-12-22T20:00:01Z")), [.ask(turn: 3, tag: "t-1")])
        XCTAssertEqual(timing.dueAt, now + 10_000)
    }

    /// The solve is on the server's clock. A phone an hour behind it would otherwise ask every ten
    /// seconds for an hour and three minutes.
    func test_aPhoneWhoseClockIsBehind_isFastForThreeMinutesAndNoMore() {
        settled()
        tell(.screen("g-1", solvedAt: "2026-12-22T21:00:00.000Z"))
        XCTAssertEqual(asks(for: 300).filter { $0 > 180 }, [210, 240, 270, 300])
    }

    func test_aTimeThatDoesNotRead_isAnOrdinaryScreen() {
        settled()
        tell(.screen("g-1", solvedAt: "just now"))
        XCTAssertEqual(timing.dueAt, now + 30_000)
    }

    // MARK: - The tag and the answers

    func test_theTagIsTheLastLists_PROTOCOL12d() {
        settled(tag: "t-1")
        XCTAssertEqual(tell(.online), [.ask(turn: 2, tag: "t-1")])
        XCTAssertEqual(tell(.answered(turn: 2, .unchanged)), [.take(turn: 2)])
        XCTAssertEqual(tell(.online), [.ask(turn: 3, tag: "t-1")], "304 leaves the tag")
        XCTAssertEqual(tell(.answered(turn: 3, .list(tag: "t-2"))), [.take(turn: 3)])
        XCTAssertEqual(tell(.online), [.ask(turn: 4, tag: "t-2")])
        XCTAssertEqual(tell(.answered(turn: 4, .list(tag: nil))), [.take(turn: 4)])
        XCTAssertEqual(tell(.online), [.ask(turn: 5, tag: nil)], "that list came without one")
    }

    func test_anAskThatFails_keepsTheTagAndWaitsItsTurn() {
        settled()
        tell(.online)
        XCTAssertEqual(tell(.answered(turn: 2, .failed)), [])
        XCTAssertEqual(timing.dueAt, now + 30_000)
        XCTAssertEqual(asks(for: 30), [30])
        XCTAssertEqual(tell(.online), [.ask(turn: 4, tag: "t-1")])
    }

    /// Asked before the person answered, it would put back what they have just pressed.
    func test_anAnswerFromBeforeAnotherAsk_isDropped() {
        settled()
        tell(.online)
        XCTAssertEqual(tell(.acted), [.ask(turn: 3, tag: nil)])
        XCTAssertEqual(tell(.answered(turn: 2, .list(tag: "old"))), [])
        XCTAssertEqual(tell(.answered(turn: 3, .list(tag: "new"))), [.take(turn: 3)])
        XCTAssertEqual(tell(.answered(turn: 3, .list(tag: "twice"))), [])
        XCTAssertEqual(tell(.online), [.ask(turn: 4, tag: "new")])
    }

    func test_anAnswerFromBeforeAPress_isDroppedWhileThePressIsOnItsWay() {
        settled()
        tell(.online)
        XCTAssertEqual(tell(.acting), [])
        XCTAssertEqual(tell(.answered(turn: 2, .list(tag: "old"))), [])
        XCTAssertEqual(tell(.acted), [.ask(turn: 3, tag: nil)])
    }

    /// It may have failed, and then the list on screen is still ahead of the server's.

    /// It may have failed, and then the list on screen is still ahead of the server's.
    func test_afterAnAct_theTagStaysAwayUntilAListComes() {
        settled()
        tell(.acted)
        tell(.answered(turn: 2, .failed))
        XCTAssertEqual(tell(.online), [.ask(turn: 3, tag: nil)])
    }

    func test_anActInTheBackground_isStillAskedWholeOnReturn() {
        settled()
        tell(.inFront(false))
        tell(.acted)
        XCTAssertEqual(tell(.inFront(true)), [.ask(turn: 2, tag: nil)])
    }

    // MARK: - The clock

    func test_aTickThatComesEarly_asksNothing() {
        settled()
        now += 29_999
        XCTAssertEqual(tell(.tick), [])
        now += 1
        XCTAssertEqual(tell(.tick), [.ask(turn: 2, tag: "t-1")])
    }

    func test_aClockSetBack_doesNotStopTheAsking() {
        settled()
        now -= 3_600_000
        XCTAssertEqual(tell(.tick), [.ask(turn: 2, tag: "t-1")])
        XCTAssertEqual(timing.dueAt, now + 30_000)
    }
}
