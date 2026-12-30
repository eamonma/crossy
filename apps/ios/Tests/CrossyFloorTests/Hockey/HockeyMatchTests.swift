import XCTest

@testable import CrossyFloor

/// The rules, and time as it is drawn: first to five, whoever let it in serves, and nothing on a clock.
final class HockeyMatchTests: XCTestCase {
    private func match(_ style: HockeyStyle = .steady, seed: UInt32 = 7) -> HockeyMatch {
        HockeyMatch(rink: HockeyRink(), style: style, seed: seed)
    }
    /// The glass is sent into a goal by hand.
    private func score(_ side: HockeyRink.Side, _ match: inout HockeyMatch) {
        match.start(HockeyPuck(at: SIMD2(216, side == .far ? 30 : 806), speed: SIMD2(0, side == .far ? -1500 : 1500)))
        for _ in 0..<12 { match.advance(1 / 120) }
    }

    func test_nothingMovesUntilTheReaderServes_andThenNothingIsDrawn() {
        var match = match()
        var frames = 0
        while match.advance(1 / 120), frames < 1200 { frames += 1 }
        XCTAssertLessThan(frames, 400, "it comes to rest, and asks for no more frames")
        XCTAssertTrue(match.isWaiting)
        for _ in 0..<120 * 20 { XCTAssertFalse(match.advance(1 / 120)) }
        XCTAssertEqual(match.score, HockeyScore(), "nobody waits too long: there is no clock on a serve")
    }

    func test_aHitServes_andTheGlassIsOff() {
        var match = match()
        match.place(match.puck.at + SIMD2(0, 90))
        for k in 0..<12 {
            match.point(match.puck.at + SIMD2(0, 90 - Double(k) * 9))
            match.advance(1 / 120)
        }
        XCTAssertFalse(match.isWaiting)
        XCTAssertLessThan(match.puck.speed.y, -200)
        XCTAssertTrue(match.takeEvents().contains { if case .hit(_, .near) = $0 { true } else { false } })
    }

    func test_theMalletIsExactlyWhereTheFingerPutsIt() {
        var match = match()
        for k in 0..<60 {
            let at = SIMD2(120 + Double(k) * 2, 640 - Double(k))
            match.point(at)
            match.advance(1 / 120)
            XCTAssertEqual(match.shown.mine.x, at.x, accuracy: 1e-9)
            XCTAssertEqual(match.shown.mine.y, at.y, accuracy: 1e-9)
        }
    }

    func test_whoeverLetItInServes() {
        for (side, serves) in [(HockeyRink.Side.far, HockeyRink.Side.far), (.near, .near)] {
            var match = match()
            score(side, &match)
            XCTAssertEqual(match.score, HockeyScore(mine: side == .far ? 1 : 0, theirs: side == .near ? 1 : 0))
            for _ in 0..<130 { match.advance(1 / 120) }
            XCTAssertEqual(rinkSide(match), serves)
        }
    }
    private func rinkSide(_ match: HockeyMatch) -> HockeyRink.Side { match.puck.at.y > match.rink.middle.y ? .near : .far }

    func test_firstToFive_andTheNextHitBeginsAgain() {
        var match = match()
        for _ in 0..<5 {
            XCTAssertNil(match.winner)
            score(.far, &match)
            for _ in 0..<120 { match.advance(1 / 120) }
        }
        XCTAssertEqual(match.winner, .near)
        XCTAssertEqual(match.score.mine, 5)
        XCTAssertEqual(rinkSide(match), .near)
        for _ in 0..<600 { match.advance(1 / 120) }
        XCTAssertFalse(match.advance(1 / 120), "over, and nothing moves")
        match.place(match.puck.at + SIMD2(0, 80))
        for k in 0..<8 {
            match.point(match.puck.at + SIMD2(0, 80 - Double(k) * 10))
            match.advance(1 / 120)
        }
        XCTAssertNil(match.winner)
        XCTAssertEqual(match.score, HockeyScore())
    }

    func test_sevenSecondsInOneHalf_andTheGlassGoesOver() {
        var match = match()
        match.start(HockeyPuck(at: SIMD2(60, 600), speed: SIMD2(3, 0)))
        for _ in 0..<Int(6.8 * 120) { match.advance(1 / 120) }
        XCTAssertEqual(rinkSide(match), .near)
        for _ in 0..<Int(1.25 * 120) { match.advance(1 / 120) }
        XCTAssertEqual(rinkSide(match), .far)
        XCTAssertEqual(match.score, HockeyScore())
    }

    func test_drawnBetweenTwoSteps_itNeverGoesBack_atAnyRate() {
        for rate in [120.0, 90, 60, 37] {
            var match = match()
            match.start(HockeyPuck(at: SIMD2(200, 560), speed: SIMD2(0, -600)))
            // What is drawn is a step behind, from the second frame on.
            match.advance(1 / rate)
            var (was, least, most) = (match.shown.glass.y, Double.infinity, 0.0)
            for _ in 0..<Int(rate * 0.4) {
                match.advance(1 / rate)
                let now = match.shown.glass.y
                (least, most) = (min(least, was - now), max(most, was - now))
                was = now
            }
            // Even steps are what is seen as smooth: what is left is only the glass slowing.
            XCTAssertGreaterThan(least, 600 / rate * 0.8)
            XCTAssertLessThan(most, 600 / rate * 1.01)
        }
    }

    func test_byAFranticHand_itIsNeverInsideAMalletOrAWall_norStuck() {
        for style in HockeyStyle.all {
            var match = match(style, seed: 11)
            var dice = HockeyDice(seed: 11)
            var (still, longest, was) = (0.0, 0.0, match.shown.glass)
            for k in 0..<120 * 240 {
                let p = match.puck.at
                if k % 3 == 0 { match.point(SIMD2(p.x + (dice.next() - 0.5) * 70, p.y + (dice.next() - 0.5) * 90)) }
                match.advance(1 / 120)
                if match.isBetween || match.puck.goal != nil { continue }
                let q = match.puck
                XCTAssertTrue(match.rink.holds(q.at))
                let room = HockeyPuck.radius + HockeyMallet.radius
                // The step that brings it over the line is the other half's, which knows nothing of this mallet. It is put right
                // by the next one, and is never drawn.
                XCTAssertGreaterThan((q.at - match.mine.at).length, room - HockeyPuck.fastest * match.rink.pace * HockeyRink.step)
                let drawn = SIMD2(match.shown.glass.x, match.shown.glass.y)
                XCTAssertGreaterThan((drawn - match.shown.mine).length, room - 0.4)
                XCTAssertLessThanOrEqual(q.speed.length, HockeyPuck.fastest * match.rink.pace + 1)
                let now = match.shown.glass
                still = (SIMD2(now.x, now.y) - SIMD2(was.x, was.y)).length < 0.03 && !match.isWaiting ? still + 1 / 120 : 0
                (longest, was) = (max(longest, still), now)
            }
            XCTAssertLessThan(longest, 7.5)
        }
    }

    func test_withNoHandOnThePhone_itStopsUntilThereIsOne() {
        var match = match()
        match.start(HockeyPuck(at: SIMD2(200, 200), speed: SIMD2(0, -700)))
        match.isHandDown = false
        var seconds = 0.0
        while match.advance(1 / 120), seconds < 60 { seconds += 1 / 120 }
        XCTAssertLessThan(seconds, HockeyMatch.rests + 0.1)
        match.isHandDown = true
        XCTAssertTrue(match.advance(1 / 120))
    }

    // MARK: One value, and two halves

    func test_whatCrossesTheLineIsOneSmallValue_andWhoeverOwnsAGoalSaysWhetherItWentIn() throws {
        // Each works out its own half, and is told nothing of the other but what crosses.
        let match = match()
        var (near, far) = (HockeyHalf(.near, in: match.rink), HockeyHalf(.far, in: match.rink))
        near.puck = HockeyPuck(at: SIMD2(150, 500), speed: SIMD2(200, -900))
        let still = [HockeyRink.Side.near: SIMD2(200.0, 700), .far: SIMD2(330.0, 92)].mapValues(HockeyMallet.init(at:))
        var (knocks, crossed) = (HockeyKnocks(), [HockeyCrossing]())
        for k in 0..<240 * 8 where far.puck?.goal == nil {
            if let out = near.step(still[.near]!, HockeyRink.step, at: Double(k), &knocks) {
                let sent = try JSONDecoder().decode(HockeyCrossing.self, from: JSONEncoder().encode(out))
                XCTAssertNil(near.puck)
                far.take(sent)
                crossed.append(sent)
            } else if let back = far.step(still[.far]!, HockeyRink.step, at: Double(k), &knocks) {
                near.take(back)
                crossed.append(back)
            }
        }
        XCTAssertFalse(crossed.isEmpty)
        XCTAssertLessThan(try JSONEncoder().encode(crossed[0]).count, 200)
        XCTAssertNotEqual(near.puck?.goal, .far, "never decided from the other end")
    }

    func test_aMatchThatIsStopped_goesOnExactlyAsItWouldHave_evenWrittenDown() throws {
        for style in HockeyStyle.all {
            var match = match(style, seed: 5)
            func play(_ match: inout HockeyMatch, from: Int, to: Int) {
                for k in from..<to {
                    match.point(SIMD2(200 + 110 * sin(Double(k) / 31), 620 - 70 * sin(Double(k) / 23)))
                    match.advance(1 / 120)
                }
            }
            play(&match, from: 0, to: 1700)
            var again = try JSONDecoder().decode(HockeyMatch.self, from: JSONEncoder().encode(match))
            match.stop()
            match.isHandDown = false
            XCTAssertFalse(match.advance(1 / 120), "a call has come")
            match.isHandDown = true
            play(&match, from: 1700, to: 4100)
            play(&again, from: 1700, to: 4100)
            XCTAssertEqual(match.shown, again.shown)
            XCTAssertEqual(match.score, again.score)
        }
    }

    func test_anotherAnimalHasTheFarEnd_inAMatchOfItsOwn_andNeverInTheMiddleOfAPoint() {
        var match = match()
        score(.far, &match)
        XCTAssertTrue(match.canSeat)
        let at = match.shown.theirs
        XCTAssertTrue(match.seat(.keeper))
        XCTAssertEqual(match.shown.theirs, at, "the mallet stays where it was")
        XCTAssertEqual(match.score, HockeyScore())
        XCTAssertFalse(match.hasBegun)
        for _ in 0..<130 { match.advance(1 / 120) }
        XCTAssertTrue(match.isWaiting, "the reader serves")
        XCTAssertEqual(rinkSide(match), .near)
        match.start(HockeyPuck(at: SIMD2(216, 200), speed: SIMD2(0, 400)))
        XCTAssertFalse(match.canSeat)
        XCTAssertFalse(match.seat(.banker))
    }
}
