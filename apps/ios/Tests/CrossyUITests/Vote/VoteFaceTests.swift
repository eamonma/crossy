// The reader's own face on the two keys, against a clock the test holds: every way a hand can move it.

import CoreGraphics
import XCTest

@testable import CrossyUI

final class VoteFaceTests: XCTestCase {
    /// A 17 Pro Max's keys with three people, and an SE's.
    private static let keyboards = [CGSize(width: 416, height: 236), CGSize(width: 351, height: 194)]

    private func seats(_ box: CGSize = keyboards[0], _ count: Int = 3) -> VoteFaceSeats {
        MainActor.assumeIsolated {
            VoteKeysLayout(Self.people(count), in: box, isLarge: false, showsSides: false).seats
        }
    }

    @MainActor static func people(_ count: Int, _ ballot: ElectorBallot = .unvoted) -> [Voter] {
        (0..<count).map { i in
            Voter(
                member: VoteSample.member(i), ballot: i == 0 ? .unvoted : i == 1 ? .approved : ballot,
                isMe: i == 0, isAsker: i == 1)
        }
    }

    /// Runs the clock at 120 frames a second, keeping what every frame drew and every answer given.
    private struct Run {
        var hold: VoteFaceHold
        var now = 100.0
        var frames: [CGPoint] = []
        var answers: [(at: Double, check: Bool)] = []

        init(_ seats: VoteFaceSeats, end: Double? = nil, counted: VoteFaceHold.Rest? = nil) {
            hold = VoteFaceHold(seats, counted: counted)
            hold.end = end
            _ = hold.tick(now)
        }

        mutating func wait(_ seconds: Double) {
            let until = now + seconds
            while now < until - 1e-9 {
                now += 1 / 120
                if let answer = hold.tick(now) { answers.append((now, answer)) }
                frames.append(hold.at)
            }
        }

        /// A finger from where it is to `x`, over some seconds, and what the face did for each of its steps.
        mutating func slide(_ p: inout CGPoint, to x: CGFloat, over seconds: Double) -> [(finger: CGFloat, face: CGFloat)] {
            let steps = max(1, Int(seconds * 120))
            let from = p.x
            return (1...steps).map { i in
                let next = CGPoint(x: from + (x - from) * CGFloat(i) / CGFloat(steps), y: p.y)
                let (finger, face) = (next.x - p.x, hold.at.x)
                p = next
                hold.move(p)
                wait(1 / 120)
                return (finger, hold.at.x - face)
            }
        }
    }

    // MARK: - The finger owns the face

    func test_aSlowWalkBothWays_isOneToOne_fromTheFirstPoint_andNothingIsGivenWhileTheFingerIsDown() {
        for box in Self.keyboards {
            let seats = seats(box)
            var run = Run(seats)
            // Not on the face's middle, so that a face that jumped to the finger would show.
            var finger = CGPoint(x: seats.socket.x + 9, y: seats.socket.y - 6)
            let before = run.hold.at
            run.hold.down(finger)
            XCTAssertEqual(run.hold.at, before)
            for x in [seats.keep.x, seats.check.x, seats.keep.x, seats.check.x] {
                for step in run.slide(&finger, to: x + 9, over: 1.4) { XCTAssertEqual(step.face, step.finger, accuracy: 0.001) }
                XCTAssertEqual(run.hold.at.x, x, accuracy: 0.001)
                XCTAssertGreaterThan(run.hold.lit(x == seats.keep.x ? .keep : .check), 0.95)
                XCTAssertEqual(run.hold.lit(x == seats.keep.x ? .check : .keep), 0)
            }
            XCTAssertTrue(run.answers.isEmpty)
            run.hold.up(finger, speed: .zero)
            run.wait(1.5)
            XCTAssertEqual(run.answers.map(\.check), [true])
        }
    }

    func test_aFingerAnywhereOnTheKeys_bringsTheFaceWithIt_withoutAJump() {
        let seats = seats()
        var run = Run(seats)
        var finger = CGPoint(x: seats.check.x + 60, y: seats.check.y + 20)
        run.hold.down(finger)
        // A press so far: the key under the finger says so, and the face has not moved.
        XCTAssertEqual(run.hold.pressed, .check)
        XCTAssertGreaterThan(run.hold.lit(.check), 0.5)
        let steps = run.slide(&finger, to: finger.x - 170, over: 0.8)
        for step in steps { XCTAssertLessThanOrEqual(abs(step.face), abs(step.finger) + 0.001) }
        // One to one from where it began to be a slide.
        for step in steps.dropFirst(12) { XCTAssertEqual(step.face, step.finger, accuracy: 0.001) }
        XCTAssertNil(run.hold.pressed)
        XCTAssertEqual(run.hold.lit(.check), 0)
        XCTAssertGreaterThan(run.hold.lit(.keep), 0.95)
        run.hold.up(finger, speed: .zero)
        run.wait(1.5)
        XCTAssertEqual(run.answers.map(\.check), [false])
    }

    // MARK: - Letting go

    func test_letGoInTheMiddle_goesBackToTheSocket_andAnswersNothing() {
        let seats = seats()
        var run = Run(seats)
        var finger = seats.socket
        run.hold.down(finger)
        _ = run.slide(&finger, to: seats.keep.x, over: 0.5)
        _ = run.slide(&finger, to: seats.socket.x - 20, over: 0.5)
        run.hold.up(finger, speed: .zero)
        run.wait(3)
        XCTAssertEqual(run.hold.at, seats.socket)
        XCTAssertTrue(run.answers.isEmpty)
    }

    func test_whatIsLit_isWhatLettingGoChooses_rightUpToTheEdge() {
        let seats = seats()
        for (past, wants) in [(-1.0, VoteFaceHold.Rest.socket), (1, .check)] {
            var run = Run(seats)
            var finger = seats.socket
            run.hold.down(finger)
            _ = run.slide(&finger, to: seats.socket.x + seats.half + past, over: 0.4)
            XCTAssertEqual(run.hold.lit(.check) > 0.5, wants == .check)
            run.hold.up(finger, speed: .zero)
            XCTAssertEqual(run.hold.rest, wants)
        }
    }

    func test_aThrow_carriesTheFace_atTheFingersOwnSpeed() {
        let seats = seats()
        var run = Run(seats)
        var finger = seats.socket
        run.hold.down(finger)
        // Let go in the middle, at 700 points a second.
        _ = run.slide(&finger, to: seats.socket.x - 24, over: 0.035)
        let last = run.hold.at.x
        run.hold.up(finger, speed: CGVector(dx: -700, dy: 0))
        run.wait(1 / 120)
        // No jump and no pause: the first frame goes on at about the speed of the last.
        XCTAssertEqual((run.hold.at.x - last) * 120, -700, accuracy: 180)
        run.wait(2)
        XCTAssertEqual(run.hold.at, seats.keep)
        XCTAssertEqual(run.answers.map(\.check), [false])
    }

    func test_aThrowTheOtherWay_atTheEdge_wins() {
        let seats = seats()
        var run = Run(seats)
        var finger = seats.socket
        run.hold.down(finger)
        _ = run.slide(&finger, to: seats.socket.x + seats.half + 6, over: 0.3)
        run.hold.up(finger, speed: CGVector(dx: -900, dy: 0))
        run.wait(2)
        XCTAssertEqual(run.answers.map(\.check), [false])
    }

    // MARK: - Presses

    func test_aPressOnAKey_sendsTheFaceThere_inOneGo() {
        let seats = seats()
        var run = Run(seats)
        run.hold.down(CGPoint(x: seats.keep.x - 40, y: seats.keep.y + 10))
        run.wait(0.08)
        XCTAssertEqual(run.hold.at, seats.socket)
        run.hold.up(CGPoint(x: seats.keep.x - 40, y: seats.keep.y + 10), speed: .zero)
        let from = run.now
        run.wait(1.5)
        XCTAssertEqual(run.answers.map(\.check), [false])
        // A second at the most from letting go.
        XCTAssertLessThan(run.answers[0].at - from, 1.05)
        XCTAssertGreaterThan(run.answers[0].at - from, VoteFaceHold.moment)
        // Never further from the key than it was the frame before, but for the little it goes past.
        for (a, b) in zip(run.frames, run.frames.dropFirst()) { XCTAssertLessThan(b.x - a.x, 1) }
    }

    func test_twoQuickPresses_onDifferentKeys_giveOneAnswer_theLast_andTheFaceTurnsWithoutAJump() {
        let seats = seats()
        var run = Run(seats)
        for (x, rest) in [(seats.keep.x, 0.16), (seats.check.x, 2.0)] {
            run.hold.down(CGPoint(x: x + (x < seats.socket.x ? -50 : 50), y: seats.keep.y))
            run.wait(0.05)
            run.hold.up(CGPoint(x: x + (x < seats.socket.x ? -50 : 50), y: seats.keep.y), speed: .zero)
            run.wait(rest)
        }
        XCTAssertEqual(run.answers.map(\.check), [true])
        for (a, b) in zip(run.frames, run.frames.dropFirst()) { XCTAssertLessThan(abs(b.x - a.x), 24) }
    }

    // MARK: - The moment before an answer counts

    func test_takingHoldOfTheFaceInTheMoment_stopsTheAnswer() {
        let seats = seats()
        var run = Run(seats)
        run.hold.down(CGPoint(x: seats.check.x + 50, y: seats.check.y))
        run.hold.up(CGPoint(x: seats.check.x + 50, y: seats.check.y), speed: .zero)
        run.wait(0.75)
        XCTAssertGreaterThan(run.hold.sure(.check, at: run.now), 0.3)
        var finger = CGPoint(x: seats.check.x, y: seats.check.y)
        run.hold.down(finger)
        XCTAssertEqual(run.hold.sure(.check, at: run.now), 0)
        run.wait(3)
        XCTAssertTrue(run.answers.isEmpty)
        _ = run.slide(&finger, to: seats.keep.x, over: 0.4)
        run.hold.up(finger, speed: .zero)
        run.wait(1.2)
        XCTAssertEqual(run.answers.map(\.check), [false])
    }

    /// A ballot is sent once and cannot be moved (PROTOCOL.md section 10). The face gives a little, and stays.
    func test_afterTheAnswer_nothingMovesTheFace_andNothingElseIsGiven_PROTOCOL10() {
        let seats = seats()
        var run = Run(seats, end: 120)
        run.hold.choose(true)
        run.wait(1.5)
        XCTAssertEqual(run.hold.counted, .check)
        var finger = seats.check
        run.hold.down(finger)
        _ = run.slide(&finger, to: seats.keep.x, over: 0.3)
        XCTAssertGreaterThan(run.hold.at.x, seats.check.x - 14, "it gives, so that the finger is felt")
        XCTAssertLessThan(run.hold.at.x, seats.check.x)
        XCTAssertEqual(run.hold.lit(.check), 1, accuracy: 0.01)
        run.hold.up(finger, speed: CGVector(dx: -2000, dy: 0))
        run.wait(1)
        XCTAssertEqual(run.hold.at, seats.check)
        // A press on the other key, by name too, and the end of the time.
        run.hold.down(seats.keep)
        run.hold.up(seats.keep, speed: .zero)
        run.hold.choose(false)
        run.wait(20)
        XCTAssertEqual(run.hold.at, seats.check)
        XCTAssertEqual(run.answers.map(\.check), [true])
    }

    func test_anAnswerThatNeverArrived_isTakenBack_andCanBeGivenAgain() {
        let seats = seats()
        var run = Run(seats)
        run.hold.choose(true)
        run.wait(1.5)
        run.hold.take(nil)
        run.wait(1)
        XCTAssertEqual(run.hold.at, seats.socket)
        run.hold.choose(false)
        run.wait(1.5)
        XCTAssertEqual(run.answers.map(\.check), [true, false])
    }

    func test_anAnswerFromAnotherDevice_takesTheFaceThere_outOfTheHand() {
        let seats = seats()
        var run = Run(seats)
        var finger = seats.socket
        run.hold.down(finger)
        _ = run.slide(&finger, to: seats.keep.x, over: 0.2)
        run.hold.take(true)
        XCTAssertFalse(run.hold.isHeld)
        run.wait(1.5)
        XCTAssertEqual(run.hold.at, seats.check)
        XCTAssertTrue(run.answers.isEmpty)
    }

    // MARK: - Time

    func test_theTimeRunsOutWithTheFingerDown_andWhatTheFaceIsOverIsTheAnswer() {
        let seats = seats()
        for (x, wants) in [(seats.check.x, [true]), (seats.socket.x + 4, [])] {
            var run = Run(seats, end: 103)
            var finger = seats.socket
            run.hold.down(finger)
            _ = run.slide(&finger, to: x, over: 0.5)
            run.wait(4)
            XCTAssertEqual(run.answers.map(\.check), wants)
            // In time for the room to hear it.
            if let at = run.answers.first?.at { XCTAssertLessThanOrEqual(at, 103 - 0.3) }
            XCTAssertFalse(run.hold.isHeld)
        }
    }

    func test_anAnswerOnItsWayAsTheTimeEnds_isGivenInTime() {
        let seats = seats()
        var run = Run(seats, end: 100.7)
        run.hold.choose(true)
        run.wait(1)
        XCTAssertEqual(run.answers.map(\.check), [true])
        XCTAssertLessThan(run.answers[0].at, 100.7)
    }

    func test_aFaceNobodyMoves_fallsToKeepSolving_answersNothing_andCanBeCaught() {
        let seats = seats()
        var run = Run(seats, end: 120)
        run.wait(20 - VoteFaceHold.last - 0.1)
        XCTAssertEqual(run.hold.at, seats.socket)
        run.wait(3)
        XCTAssertLessThan(run.hold.at.x, seats.socket.x - 4)
        var finger = run.hold.at
        let caught = run.hold.at
        run.hold.down(finger)
        XCTAssertEqual(run.hold.at, caught)
        _ = run.slide(&finger, to: seats.check.x, over: 0.4)
        run.hold.up(finger, speed: .zero)
        run.wait(1.5)
        XCTAssertEqual(run.answers.map(\.check), [true])

        var other = Run(seats, end: 120)
        other.wait(21)
        XCTAssertEqual(other.hold.at.x, seats.keep.x, accuracy: 12)
        XCTAssertTrue(other.answers.isEmpty)
    }

    /// Behind another app no frame is drawn, and the next comes after everything that happened meanwhile.
    func test_backFromAnotherApp_theFaceIsWhereItWas_orTheTimeIsOver() {
        let seats = seats()
        var run = Run(seats, end: 130)
        run.wait(1)
        run.now += 12
        run.wait(0.1)
        XCTAssertEqual(run.hold.at, seats.socket)
        run.hold.choose(true)
        run.wait(1.5)
        XCTAssertEqual(run.answers.map(\.check), [true])

        var late = Run(seats, end: 130)
        late.wait(1)
        late.now += 60
        late.wait(1)
        XCTAssertTrue(late.answers.isEmpty)
        late.hold.down(seats.check)
        late.hold.up(seats.check, speed: .zero)
        late.wait(1)
        XCTAssertTrue(late.answers.isEmpty, "the vote is over, whatever the screen still has")
    }

    // MARK: - Nothing else moves

    @MainActor
    func test_whereverTheFaceIs_andWhoeverElseIsWhere_noKeyAndNoSeatChanges() {
        for box in Self.keyboards {
            for count in [2, 3, 6, 12] {
                let layouts = [ElectorBallot.unvoted, .approved, .rejected].flatMap { ballot in
                    [true, false].map { VoteKeysLayout(Self.people(count, ballot), in: box, isLarge: false, showsSides: $0) }
                }
                for one in layouts {
                    XCTAssertEqual(one.seats, layouts[0].seats)
                    XCTAssertEqual([one.keep, one.check, one.socket], [layouts[0].keep, layouts[0].check, layouts[0].socket])
                }
                // The face goes along one level, and the socket is inside the keys' height.
                let seats = layouts[0].seats
                XCTAssertEqual(seats.keep.y, seats.socket.y)
                XCTAssertEqual(seats.check.y, seats.socket.y)
                XCTAssertGreaterThan(layouts[0].socket.minY, layouts[0].keep.minY)
                XCTAssertLessThan(layouts[0].socket.maxY, layouts[0].keep.maxY)
            }
        }
    }

    @MainActor
    func test_nobodyStandsOnTheReadersSeat_norOnAnybody() {
        for box in Self.keyboards {
            for (count, isLarge) in [(2, false), (3, false), (6, false), (12, false), (12, true)] {
                for ballot in [ElectorBallot.unvoted, .approved, .rejected] {
                    for sides in [true, false] {
                        let layout = VoteKeysLayout(Self.people(count, ballot), in: box, isLarge: isLarge, showsSides: sides)
                        XCTAssertEqual(layout.faces.count, count - 1)
                        XCTAssertEqual(layout.keep.maxY, box.height, accuracy: 0.1)
                        let own = [layout.seats.socket, layout.seats.keep, layout.seats.check].map { ($0, layout.seats.radius * 2) }
                        let all = layout.faces.values.map { ($0.at, $0.size) }
                        for (i, one) in all.enumerated() {
                            XCTAssertTrue(CGRect(origin: .zero, size: box).contains(one.0))
                            for other in own + all[(i + 1)...] {
                                XCTAssertGreaterThan(
                                    hypot(one.0.x - other.0.x, one.0.y - other.0.y), (one.1 + other.1) / 2 * 0.97,
                                    "\(count) \(isLarge) \(ballot) \(sides)")
                            }
                        }
                    }
                }
            }
        }
    }
}
