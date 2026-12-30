// Who plays the far end. It looks 22 times a second, takes a moment to see that a shot has been played, works out where
// the glass will cross by running the same physics on, walls and all, and is less sure the faster that comes. It has no
// learning in it and sees nothing that is not on the ice.
//
// It loses honestly: it works out the right thing and now and then does a lesser one that somebody might have done. It
// never shakes its aim to let anybody win. The twin of iOS HockeyMind and packages/air-hockey's mind.ts, and the dice are
// asked in the same order. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/** Each of the four ways of playing has something it does well and something that can be learned about it
 *  (design/crews/AIR-HOCKEY.md), and is numbers alone. */
enum class HockeyStyle(internal val key: String) {
    /** A little of everything, and nothing to hold on to. */
    STEADY("steady"),

    /** Keeps goal, close to its line. It sends the glass back slowly, and leaves one that lies far out for a while. */
    KEEPER("keeper"),

    /** Goes for everything and hits hard. After a shot it is out of its place, and the goal is open. */
    ATTACKER("attacker"),

    /** Plays off the walls, left and right in turn. It leans toward the one it will use next. */
    BANKER("banker"),
    ;

    internal val way: HockeyNumbers.Way = HockeyNumbers.own.ways.getValue(key)

    companion object {
        /** Each animal's own way, by the title it stands for. One this build has no way for plays steadily. */
        fun of(kind: String): HockeyStyle = HockeyNumbers.own.plays[kind].let { way -> entries.firstOrNull { it.key == way } } ?: STEADY
    }
}

@Serializable
internal class HockeyMind private constructor(private val style: HockeyStyle, private val rink: HockeyRink, private val dice: HockeyDice, val mallet: HockeyMallet) {
    constructor(style: HockeyStyle, rink: HockeyRink, seed: Int, x: Double = rink.middleX, y: Double = rink.top + HockeyNumbers.own.match.far) :
        this(style, rink, HockeyDice(seed), HockeyMallet(x, y)) {
        if (way.takesTurns) turn = if (seed and 1 == 0) 1.0 else -1.0
    }

    /** How many goals it is ahead, or behind when less than nothing. It eases a little when well ahead and is sharper when
     *  behind. */
    var ahead = 0

    // The shot it is on: the wall that is to come off, how far off the middle it aims, how hard, and the seconds it stays
    // out there after.
    private var hasPlan = false
    private var bank = 0.0
    private var off = 0.0
    private var hard = 0.0
    private var stays = 0.0
    private var isHitting = false
    private var time = 0.0

    private var toX = mallet.x
    private var toY = mallet.y
    private var fast = 700.0
    private var dx = 0.0
    private var dy = 0.0
    private var looksIn = 0.0
    private var sawAt = 0.0
    private var was = 0.0
    private var lean = 0.0
    private var leansFor = 0.0

    /** The wall it plays off next, when it takes turns. */
    private var turn = 1.0

    /** It has this shot wrong: one that comes off a wall is read as if there were none, and one that comes straight, and is
     *  better saved, it goes out to hit. */
    private var misreads = false
    private var out = 0.0
    private var lies = 0.0

    @Transient private val found = HockeyWall()

    /** The glass as it will go, for finding where it crosses. */
    @Transient private val runs = HockeyPuck(0.0, 0.0, 0.0, 0.0)
    @Transient private val knocks = HockeyKnocks()

    private val way: HockeyNumbers.Way get() = style.way

    /** Which wall the shot it is on is to come off: -1 the left, 1 the right, 0 neither. Null with no shot in mind. For the tests. */
    val banks: Double? get() = if (hasPlan) bank else null
    private val pace: Double get() = rink.pace
    private val home: Double get() = rink.top + way.home

    private val isSharp: Boolean get() = ahead <= -own.eases.from

    /** It does the lesser thing now. */
    private fun slips(): Boolean {
        val eased = if (ahead >= own.eases.from) min(1.0, (ahead - own.eases.from + 1).toDouble() / own.eases.over) * own.eases.most else 0.0
        val lesser = if (isSharp) 0.0 else way.lesser + eased
        return lesser > 0 && dice.next() < lesser
    }

    fun step(puck: HockeyPuck, dt: Double) {
        looksIn -= dt
        sawAt -= dt
        leansFor -= dt
        out -= dt
        if (leansFor <= 0) {
            leansFor = dice.within(way.leansFor)
            val side = if (dice.next() < 0.5) -1.0 else 1.0
            lean = (if (way.takesTurns) turn else side) * dice.within(way.leans)
        }
        val toward = -own.toward * pace
        if (puck.dy < toward && was >= toward) {
            sawAt = dice.within(way.notices) * if (isSharp) own.sharp.notices else 1.0
            misreads = slips()
        }
        was = puck.dy
        if (looksIn <= 0 && sawAt <= 0) {
            looksIn = own.looks
            look(puck)
        }
        go(dt)
    }

    /** Somebody else is to serve. It goes to its place and stands still. False once it does. */
    fun wait(dt: Double): Boolean {
        hasPlan = false
        fast = own.waits
        toX = rink.middleX
        toY = home
        lies = 0.0
        out = 0.0
        if (lengthOf(toX - mallet.x, toY - mallet.y) >= 0.05) {
            go(dt)
            return true
        }
        dx = 0.0
        dy = 0.0
        mallet.put(mallet.x, mallet.y)
        return false
    }

    // What it makes of it

    private fun aim(x: Double, y: Double, fast: Double) {
        toX = x
        toY = y
        this.fast = fast
    }

    private fun look(puck: HockeyPuck) {
        val middle = rink.middleX
        val x = puck.x
        val y = puck.y
        if (puck.goal != null || puck.dy > own.away * pace || y > rink.middleY + 10) {
            hasPlan = false
            lies = 0.0
            if (out > 0) return aim(mallet.x, mallet.y, way.homeward * pace)
            val along = ((x - middle) * way.follows.share).coerceIn(-way.follows.most, way.follows.most)
            aim(middle + along + lean, home, way.homeward * pace)
        } else if (y < mallet.y - 6) {
            // It has got past: round behind the glass, never through it.
            hasPlan = false
            val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS + 10
            var side = if (mallet.x >= x) 1.0 else -1.0
            if (abs(x + side * room - middle) > rink.halfWidth - 36) side = -side
            aim(x + side * room, y - 30, own.round * pace)
        } else if (puck.speed > way.savesOver * pace && puck.dy < -own.toward * pace && saves(puck)) {
            hasPlan = false
            fast = way.across * pace
        } else if (y - rink.top > way.reach && lies < way.patience) {
            // Further out than it likes to go. It goes along with it in front of its goal.
            hasPlan = false
            lies += own.looks
            aim(middle + ((x - middle) * 0.45).coerceIn(-70.0, 70.0), home, way.homeward * pace)
        } else {
            strike(puck)
        }
    }

    /** Across to where the glass will cross in front of its goal. False when it would rather go out and hit it. */
    private fun saves(puck: HockeyPuck): Boolean {
        runs.put(puck)
        knocks.clear()
        for (i in 0 until own.runs) {
            if (runs.y > home + HockeyPuck.RADIUS && runs.goal == null) runs.step(null, null, rink, 1 / own.runSteps, knocks)
        }
        val isBanked = knocks.wall > 0 && knocks.side != 0
        if (misreads && !isBanked) return false
        var crosses = runs.x
        if (misreads) {
            // As it would be with no wall there: to the side it set out for.
            crosses = puck.x + puck.dx * ((home + HockeyPuck.RADIUS - puck.y) / puck.dy)
        }
        val wrong = (if (isBanked) way.wrong.banked else way.wrong.straight) * if (isSharp) own.sharp.wrong else 1.0
        val most = rink.mouth / 2 + 4
        toX = crosses.coerceIn(rink.middleX - most, rink.middleX + most) + (dice.next() - 0.5) * wrong * puck.speed / 1000 / pace + lean * 0.35
        toY = home - 8
        return true
    }

    private fun strike(puck: HockeyPuck) {
        if (!hasPlan) make()
        time += own.looks
        val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS
        val glassX = puck.x + puck.dx * own.sees
        val glassY = puck.y + puck.dy * own.sees
        var goalX = rink.middleX + off
        // Off a wall it aims at the goal as that is in the mirror.
        if (bank != 0.0) goalX = (if (bank > 0) 2 * (2 * rink.halfWidth - HockeyPuck.RADIUS) else 2 * HockeyPuck.RADIUS) - goalX
        val long = max(lengthOf(goalX - glassX, rink.bottom - glassY), 1e-9)
        val aimX = (goalX - glassX) / long
        val aimY = (rink.bottom - glassY) / long
        rink.keep(glassX - aimX * (room + own.draws), glassY - aimY * (room + own.draws), HockeySide.FAR, found)
        val backX = found.atX
        val backY = found.atY
        if (!isHitting && (lengthOf(mallet.x - backX, mallet.y - backY) < 20 || time > own.slowest)) isHitting = true
        if (!isHitting) return aim(backX, backY, way.behind * pace)
        aim(glassX + aimX * own.through, glassY + aimY * own.through, hard * pace)
        out = stays
        if (time > own.gives) {
            hasPlan = false
            lies = 0.0
        }
    }
    private fun make() {
        if (way.takesTurns) {
            bank = turn
            turn = -turn
        } else {
            val chance = dice.next()
            bank = if (chance < way.banks.left) -1.0 else if (chance < way.banks.left + way.banks.right) 1.0 else 0.0
        }
        val side = if (dice.next() < 0.5) -1.0 else 1.0
        off = side * dice.within(way.aims)
        hard = dice.within(way.hard)
        stays = way.staysOut
        isHitting = false
        time = 0.0
        hasPlan = true
        // A soft one up the middle, for want of anything better, and it looks after that a moment too long.
        if (!slips()) return
        off *= own.soft.aims
        hard *= own.soft.hard
        stays += own.soft.stays
    }

    private fun go(dt: Double) {
        rink.keep(toX, toY, HockeySide.FAR, found)
        val wayX = found.atX - mallet.x
        val wayY = found.atY - mallet.y
        val far = lengthOf(wayX, wayY)
        val want = if (far > 0.01) min(fast, far * 24) / far else 0.0
        var pushX = wayX * want - dx
        var pushY = wayY * want - dy
        val push = lengthOf(pushX, pushY)
        val most = own.push * pace * dt
        if (push > most) {
            pushX *= most / push
            pushY *= most / push
        }
        dx += pushX
        dy += pushY
        rink.keep(mallet.x + dx * dt, mallet.y + dy * dt, HockeySide.FAR, found)
        mallet.move(found.atX, found.atY, dt)
    }

    companion object {
        private val own = HockeyNumbers.own.mind
    }
}
