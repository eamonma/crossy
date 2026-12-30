@testable import CrossyFloor
import XCTest

/// The glass as a puck: it runs, comes off a wall true, and nothing passes through anything at any speed.
final class HockeyPuckTests: XCTestCase {
    private let step = HockeyRink.step
    private let rink = HockeyRink()

    func test_atTheTopSpeed_itNeverPassesThroughAMallet_stillOrDrivenAtIt() {
        var dice = HockeyDice(seed: 3)
        var met = 0
        for _ in 0..<3000 {
            var mallet = HockeyMallet(at: SIMD2(200 + (dice.next() - 0.5) * 120, rink.middle.y + 130))
            var puck = HockeyPuck(at: mallet.at + SIMD2((dice.next() - 0.5) * 110, -63 - dice.next() * 60))
            puck.speed = SIMD2((dice.next() - 0.5) * 600, HockeyPuck.fastest * (0.3 + 0.7 * dice.next()))
            let drive = -dice.next() * 7000
            var side = (puck.at.y - mallet.at.y).sign
            var knocks = HockeyKnocks()
            for _ in 0..<60 {
                mallet.move(to: SIMD2(mallet.at.x, max(rink.middle.y + 40, mallet.at.y + drive * step)), step)
                puck.step(among: [mallet], in: rink, step, &knocks)
                let far = (puck.at - mallet.at).length
                XCTAssertTrue(far >= HockeyPuck.radius + HockeyMallet.radius - 0.05 || puck.goal != nil)
                if far < HockeyPuck.radius + HockeyMallet.radius + 1 { met += 1 }
                if puck.goal == nil, abs(puck.at.x - mallet.at.x) < 20, far < 200 {
                    XCTAssertEqual((puck.at.y - mallet.at.y).sign, side, "through it")
                } else {
                    side = (puck.at.y - mallet.at.y).sign
                }
            }
        }
        XCTAssertGreaterThan(met, 500)
    }

    func test_aStillWallAndAStillMalletGiveNoSpeed_andItStaysIn() {
        var dice = HockeyDice(seed: 9)
        for round in 0..<300 {
            var puck = HockeyPuck(at: rink.middle + SIMD2((dice.next() - 0.5) * 200, (dice.next() - 0.5) * 200))
            let a = dice.next() * 7
            puck.speed = SIMD2(cos(a), sin(a)) * HockeyPuck.fastest
            let mallet = HockeyMallet(at: rink.middle + SIMD2(0, 170))
            if (puck.at - mallet.at).length < 60 { continue }
            var (energy, knocks) = (puck.speed.length, HockeyKnocks())
            for _ in 0..<2400 where puck.goal == nil {
                puck.step(among: round % 2 == 0 ? [mallet] : [], in: rink, step, &knocks)
                XCTAssertLessThanOrEqual(puck.speed.length, energy + 1e-6)
                energy = puck.speed.length
                XCTAssertTrue(puck.goal != nil || rink.holds(puck.at), "out at \(puck.at)")
            }
        }
    }

    func test_itRunsFar_andLiesWhereItStops() {
        var (puck, knocks) = (HockeyPuck(at: SIMD2(60, 376), speed: SIMD2(1400, 0)), HockeyKnocks())
        var (far, was) = (0.0, puck.at)
        for _ in 0..<240 * 30 where puck.speed != .zero {
            puck.step(among: [], in: rink, step, &knocks)
            far += (puck.at - was).length
            was = puck.at
        }
        XCTAssertGreaterThan(far, 2200, "several times across")
        XCTAssertEqual(puck.speed, .zero)
        let rests = puck.at
        for _ in 0..<240 { puck.step(among: [], in: rink, step, &knocks) }
        XCTAssertEqual(puck.at, rests)
    }

    func test_offAStraightWallItLeavesAsItCame() {
        var (puck, knocks) = (HockeyPuck(at: SIMD2(200, 300), speed: SIMD2(900, 300)), HockeyKnocks())
        while knocks.wall == 0 { puck.step(among: [], in: rink, step, &knocks) }
        XCTAssertEqual(knocks.side, 1)
        // What is lost is lost across the wall and never along it.
        XCTAssertEqual(-puck.speed.x / puck.speed.y, 900.0 / 300 * HockeyPuck.wall, accuracy: 0.03)
    }

    func test_aMalletStaysInItsOwnHalf_andInsideTheWall() {
        var dice = HockeyDice(seed: 5)
        for _ in 0..<2000 {
            let p = SIMD2(dice.next() * 900 - 250, dice.next() * 1200 - 200)
            for side in [HockeyRink.Side.near, .far] {
                let at = rink.keep(p, side)
                XCTAssertLessThanOrEqual(rink.wall(at).out + HockeyMallet.radius, 0.6)
                let over = (at.y - rink.middle.y) * (side == .near ? 1 : -1)
                XCTAssertGreaterThanOrEqual(over, HockeyMallet.radius, "over the line")
            }
        }
    }
}
