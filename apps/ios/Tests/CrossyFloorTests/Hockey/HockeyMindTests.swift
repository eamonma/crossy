import XCTest

@testable import CrossyFloor

/// Who plays the far end, and what can be learned about each. Where they go to the letter is vectors/air-hockey.
final class HockeyMindTests: XCTestCase {
    private let step = HockeyRink.step

    func test_nobodyLeavesTheirHalf_orGoesFasterThanTheirOwnMost() {
        for style in HockeyStyle.all {
            let rink = HockeyRink()
            var mind = HockeyMind(style, in: rink, seed: 4)
            var dice = HockeyDice(seed: 8)
            var puck = HockeyPuck(at: rink.middle)
            var was = mind.mallet.at
            for k in 0..<240 * 60 {
                if k % 170 == 0 {
                    puck.at = SIMD2(40 + dice.next() * 320, rink.top + 40 + dice.next() * rink.halfLength * 1.8)
                    puck.speed = SIMD2(dice.next() - 0.5, dice.next() - 0.5) * 3000
                }
                mind.step(puck, step)
                XCTAssertLessThanOrEqual(rink.wall(mind.mallet.at).out + HockeyMallet.radius, 0.6)
                XCTAssertLessThan(mind.mallet.at.y, rink.middle.y - HockeyMallet.radius)
                XCTAssertLessThan((mind.mallet.at - was).length / step, style.way.hard.upperBound * rink.pace + 600)
                was = mind.mallet.at
            }
        }
    }

    func test_eachStandsWhereItsWayOfPlayingHasIt() {
        let rink = HockeyRink()
        func home(_ style: HockeyStyle) -> Double {
            var mind = HockeyMind(style, in: rink, seed: 2)
            let away = HockeyPuck(at: SIMD2(216, 700))
            for _ in 0..<480 { mind.step(away, step) }
            return mind.mallet.at.y - rink.top
        }
        XCTAssertLessThan(home(.keeper), home(.steady))
        XCTAssertGreaterThan(home(.attacker), home(.steady) + 50)
    }

    func test_theWallsOneLeansToTheSideItWillBankOff_soThatCanBeLearned() {
        let rink = HockeyRink()
        for seed: UInt32 in 1...40 {
            var mind = HockeyMind(.banker, in: rink, seed: seed)
            for _ in 0..<240 { mind.step(HockeyPuck(at: SIMD2(216, 700)), step) }
            let leans = (mind.mallet.at.x - 216).sign
            for _ in 0..<60 { mind.step(HockeyPuck(at: SIMD2(216, 260)), step) }
            XCTAssertEqual(mind.banks?.sign, leans)
        }
    }

    func test_whileSomebodyIsToServe_itStandsStill_soNothingIsDrawn() {
        for style in HockeyStyle.all {
            var mind = HockeyMind(style, in: HockeyRink(), seed: 3)
            var moves = true
            for _ in 0..<240 * 4 where moves { moves = mind.wait(step) }
            XCTAssertFalse(moves)
            let at = mind.mallet.at
            XCTAssertFalse(mind.wait(step))
            XCTAssertEqual(mind.mallet.at, at)
        }
    }

    func test_everyAnimalHasAWayOfPlaying_andTheSameOneAlways() {
        XCTAssertEqual(HockeyStyle.of("closer"), .keeper)
        XCTAssertEqual(HockeyStyle.of("sprinter"), .attacker)
        XCTAssertEqual(HockeyStyle.of("can-opener"), .banker)
        XCTAssertEqual(HockeyStyle.of("ice-breaker"), .steady)
        XCTAssertNotNil(HockeyStyle.of("not a kind this build knows"))
    }
}
