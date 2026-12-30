// Who plays the far end. It looks 22 times a second, takes a moment to see that a shot has been played, works out where
// the glass will cross by running the same physics on, walls and all, and is less sure the faster that comes. It has no
// learning in it and sees nothing that is not on the ice.
//
// It loses honestly: it works out the right thing and now and then does a lesser one that somebody might have done.
// It never shakes its aim to let anybody win. The twin of packages/air-hockey's mind.ts, and the dice are asked in the
// same order. Pure.

import Foundation
import simd

struct HockeyMind: Codable, Sendable {
    let style: HockeyStyle
    private let rink: HockeyRink
    private var dice: HockeyDice
    private(set) var mallet: HockeyMallet
    /// How many goals it is ahead, or behind when less than nothing, where it is to go by that. It eases a little when
    /// well ahead and is sharper when behind.
    var ahead = 0

    private struct Plan: Codable {
        var bank: Double
        var off: Double
        var hard: Double
        /// Seconds it stays out there after.
        var stays: Double
        var isHitting = false
        var time = 0.0
    }
    private var plan: Plan?
    private var to: SIMD2<Double>
    private var fast = 700.0
    private var speed = SIMD2(0.0, 0.0)
    private var looksIn = 0.0
    private var sawAt = 0.0
    private var was = 0.0
    private var lean = 0.0
    private var leansFor = 0.0
    /// The wall it plays off next, when it takes turns.
    private var turn = 1.0
    /// It has this shot wrong: one that comes off a wall is read as if there were none, and one that comes straight, and
    /// is better saved, it goes out to hit.
    private var misreads = false
    private var out = 0.0
    private var lies = 0.0

    private static let own = HockeyNumbers.own.mind
    private var way: HockeyNumbers.Way { style.way }

    init(_ style: HockeyStyle, in rink: HockeyRink, seed: UInt32, at: SIMD2<Double>? = nil) {
        (self.style, self.rink, dice) = (style, rink, HockeyDice(seed: seed))
        mallet = HockeyMallet(at: at ?? SIMD2(rink.middle.x, rink.top + HockeyNumbers.own.match.far))
        to = mallet.at
        if way.takesTurns { turn = seed % 2 == 0 ? 1 : -1 }
    }

    /// Which wall the shot it is on is to come off: -1 the left, 1 the right, 0 neither. Nil with no shot in mind.
    var banks: Double? { plan?.bank }
    private var pace: Double { rink.pace }
    private var home: Double { rink.top + way.home }

    /// How often it does the lesser thing now.
    private var lesser: Double {
        let eases = Self.own.eases
        let eased = ahead >= eases.from ? min(1, Double(ahead - eases.from + 1) / Double(eases.over)) * eases.most : 0
        return isSharp ? 0 : way.lesser + eased
    }
    private var isSharp: Bool { ahead <= -Self.own.eases.from }
    private mutating func slips() -> Bool { lesser > 0 && dice.next() < lesser }

    mutating func step(_ puck: HockeyPuck, _ dt: Double) {
        looksIn -= dt
        sawAt -= dt
        leansFor -= dt
        out -= dt
        if leansFor <= 0 {
            leansFor = dice.within(way.leansFor)
            let side: Double = dice.next() < 0.5 ? -1 : 1
            lean = (way.takesTurns ? turn : side) * dice.within(way.leans)
        }
        if puck.speed.y < -Self.own.toward * pace, was >= -Self.own.toward * pace {
            sawAt = dice.within(way.notices) * (isSharp ? Self.own.sharp.notices : 1)
            misreads = slips()
        }
        was = puck.speed.y
        if looksIn <= 0, sawAt <= 0 {
            looksIn = Self.own.looks
            look(puck)
        }
        go(dt)
    }
    /// Somebody else is to serve. It goes to its place and stands still. False once it does.
    mutating func wait(_ dt: Double) -> Bool {
        (plan, fast, to, lies, out) = (nil, Self.own.waits, SIMD2(rink.middle.x, home), 0, 0)
        guard (to - mallet.at).length < 0.05 else {
            go(dt)
            return true
        }
        speed = .zero
        mallet = HockeyMallet(at: mallet.at)
        return false
    }

    // MARK: - What it makes of it

    private mutating func look(_ puck: HockeyPuck) {
        let middle = rink.middle
        let (p, v) = (puck.at, puck.speed)
        if puck.goal != nil || v.y > Self.own.away * pace || p.y > middle.y + 10 {
            (plan, lies) = (nil, 0)
            if out > 0 { return (to, fast) = (mallet.at, way.homeward * pace) }
            let across = p.x - middle.x
            let along = min(way.follows.most, max(-way.follows.most, across * way.follows.share))
            (to, fast) = (SIMD2(middle.x + along + lean, home), way.homeward * pace)
        } else if p.y < mallet.at.y - 6 {
            // It has got past: round behind the glass, never through it.
            (plan, fast) = (nil, Self.own.round * pace)
            let room = HockeyPuck.radius + HockeyMallet.radius + 10
            var side: Double = mallet.at.x >= p.x ? 1 : -1
            if abs(p.x + side * room - middle.x) > rink.halfWidth - 36 { side = -side }
            to = SIMD2(p.x + side * room, p.y - 30)
        } else if v.length > way.savesOver * pace, v.y < -Self.own.toward * pace, save(puck) {
            (plan, fast) = (nil, way.across * pace)
        } else if p.y - rink.top > way.reach, lies < way.patience {
            // Further out than it likes to go. It goes along with it in front of its goal.
            (plan, fast, lies) = (nil, way.homeward * pace, lies + Self.own.looks)
            to = SIMD2(middle.x + min(70, max(-70, (p.x - middle.x) * 0.45)), home)
        } else {
            strike(puck)
        }
    }

    /// Across to where the glass will cross in front of its goal. False when it would rather go out and hit it.
    private mutating func save(_ puck: HockeyPuck) -> Bool {
        var (glass, knocks) = (puck, HockeyKnocks())
        for _ in 0..<Self.own.runs where glass.at.y > home + HockeyPuck.radius && glass.goal == nil {
            glass.step(among: [], in: rink, 1 / Self.own.runSteps, &knocks)
        }
        let isBanked = knocks.wall > 0 && knocks.side != 0
        if misreads, !isBanked { return false }
        if misreads {
            // As it would be with no wall there: to the side it set out for.
            let time = (home + HockeyPuck.radius - puck.at.y) / puck.speed.y
            glass.at.x = puck.at.x + puck.speed.x * time
        }
        let wrong = (isBanked ? way.wrong.banked : way.wrong.straight) * (isSharp ? Self.own.sharp.wrong : 1)
        let middle = rink.middle.x
        let most = rink.mouth / 2 + 4
        to.x = min(middle + most, max(middle - most, glass.at.x))
            + (dice.next() - 0.5) * wrong * puck.speed.length / 1000 / pace + lean * 0.35
        to.y = home - 8
        return true
    }

    private mutating func strike(_ puck: HockeyPuck) {
        var plan = plan ?? make()
        plan.time += Self.own.looks
        let room = HockeyPuck.radius + HockeyMallet.radius
        let glass = puck.at + puck.speed * Self.own.sees
        var goal = SIMD2(rink.middle.x + plan.off, rink.bottom)
        // Off a wall it aims at the goal as that is in the mirror.
        if plan.bank != 0 {
            goal.x = plan.bank > 0 ? 2 * (2 * rink.halfWidth - HockeyPuck.radius) - goal.x : 2 * HockeyPuck.radius - goal.x
        }
        let aim = (goal - glass) / max((goal - glass).length, 1e-9)
        let back = rink.keep(glass - aim * (room + Self.own.draws), .far)
        if !plan.isHitting, (mallet.at - back).length < 20 || plan.time > Self.own.slowest { plan.isHitting = true }
        if plan.isHitting {
            (to, fast, out) = (glass + aim * Self.own.through, plan.hard * pace, plan.stays)
            if plan.time > Self.own.gives { (self.plan, lies) = (nil, 0); return }
        } else {
            (to, fast) = (back, way.behind * pace)
        }
        self.plan = plan
    }
    private mutating func make() -> Plan {
        var bank = 0.0
        if way.takesTurns {
            bank = turn
            turn = -turn
        } else {
            let chance = dice.next()
            bank = chance < way.banks.left ? -1 : chance < way.banks.left + way.banks.right ? 1 : 0
        }
        let side: Double = dice.next() < 0.5 ? -1 : 1
        var plan = Plan(bank: bank, off: side * dice.within(way.aims), hard: dice.within(way.hard), stays: way.staysOut)
        // A soft one up the middle, for want of anything better, and it looks after that a moment too long.
        if slips() {
            (plan.off, plan.hard, plan.stays) = (
                plan.off * Self.own.soft.aims, plan.hard * Self.own.soft.hard, plan.stays + Self.own.soft.stays)
        }
        return plan
    }

    private mutating func go(_ dt: Double) {
        let way = rink.keep(to, .far) - mallet.at
        let far = way.length
        let want = far > 0.01 ? way / far * min(fast, far * 24) : .zero
        var push = want - speed
        let most = Self.own.push * pace * dt
        if push.length > most { push *= most / push.length }
        speed += push
        mallet.move(to: rink.keep(mallet.at + speed * dt, .far), dt)
    }
}
