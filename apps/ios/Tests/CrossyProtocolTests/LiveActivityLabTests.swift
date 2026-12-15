#if DEBUG
import CrossyProtocol
import XCTest

// The Live Activity lab's fixtures: one room per step, walked through the real wake rules, so
// the lab on a phone wakes him exactly where a real room would.
final class LiveActivityLabTests: XCTestCase {
    func test_theWalkEndsAndHolds() {
        var step = LiveActivityLabStep.idle
        for expected in [LiveActivityLabStep.join, .half, .threeQuarters, .finish, .ended, .ended] {
            step = step.next
            XCTAssertEqual(step, expected)
        }
    }

    /// The lab replays a step by seeding the step before it: each one then wakes him for its own
    /// beat on its own, however many times it is tapped.
    func test_eachStepReplaysFromTheStepBefore() {
        let now = Date(timeIntervalSince1970: 1_000)
        XCTAssertEqual(
            LiveActivityLabStep.allCases.map(\.previous), [nil, .idle, .join, .half, .threeQuarters, nil])
        for step in LiveActivityLabStep.allCases {
            var wake = IslandWake(seeding: (step.previous ?? step).room(at: now), at: now)
            XCTAssertEqual(wake.observe(step.room(at: now), at: now)?.beat, step.beat, "\(step)")
        }
    }

    func test_INV6_theFixturesCarryCountsOnly() {
        let now = Date(timeIntervalSince1970: 100)
        let states = LiveActivityLabStep.allCases.map { $0.room(at: now) }
        XCTAssertEqual(states.map(\.filled), [32, 32, 60, 90, 120, 120])
        XCTAssertTrue(states.allSatisfy { $0.total == 120 })
        XCTAssertEqual(states.map { $0.pucks.count }, [2, 3, 3, 3, 3, 3])
        XCTAssertTrue(states.prefix(4).allSatisfy { $0.status == .ongoing && $0.completedAt == nil })
        XCTAssertTrue(
            states.suffix(2).allSatisfy {
                $0.status == .completed && $0.completedAt == "1970-01-01T00:01:40Z"
            })
    }

    func test_eachStepWakesHimForItsOwnBeat() {
        let start = Date(timeIntervalSince1970: 1_000)
        var wake = IslandWake(seeding: LiveActivityLabStep.idle.room(at: start), at: start)
        var beats: [IslandBeat?] = []
        for (index, step) in LiveActivityLabStep.allCases.enumerated() where step != .ended {
            // A minute apart, so every beat has ended before the next step.
            let now = start.addingTimeInterval(Double(index) * 60)
            beats.append(wake.observe(step.room(at: now), at: now)?.beat)
        }
        XCTAssertEqual(beats, [nil, .join, .half, .threeQuarters, .finish])
        XCTAssertEqual(
            LiveActivityLabStep.allCases.map(\.beat), [nil, .join, .half, .threeQuarters, .finish, nil])
    }
}
#endif
