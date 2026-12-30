// Air hockey at the table of a floor that is on the screen: when there is any, which finger has the mallet, what is
// said of the match and what is kept of it. The rink and the match are FloorWorld's. The twin of the air hockey in iOS
// FloorSurface.

package crossy.ui.floor

import crossy.floor.FloorWorld
import crossy.floor.HockeySide
import crossy.floor.HockeyStopped
import crossy.floor.V2
import crossy.floor.dragGlass
import crossy.floor.farMallet
import crossy.floor.holdHockey
import crossy.floor.hockeyPlayers
import crossy.floor.isHerdUp
import crossy.floor.leaveHockey
import crossy.floor.letGoGlass
import crossy.floor.openHockey
import crossy.floor.pointHockey
import crossy.floor.seatHockey
import crossy.floor.stopHockey
import crossy.floor.stoppedHockey
import crossy.floor.takeMallet
import crossy.floor.takesGlass
import kotlin.random.Random

/** Air hockey at one crew's table. [keeps]: what the phone keeps of it for whoever this is. [isAsked]: the rink is what they
 *  came for, and comes up by itself. */
class FloorHockeyWay(val keeps: CrewHockey, val crewId: String, val isAsked: Boolean = false)

internal class FloorRink(private val home: Home) {
    interface Home {
        val world: FloorWorld?
        val sight: FloorSight
        fun wake()

        /** The floor is to be drawn again so many seconds from now, if nothing has moved by then. */
        fun wakeIn(seconds: Double)
    }

    /** Null, and there is none at this table. */
    var way: FloorHockeyWay? = null
        set(value) {
            if (field === value) return
            field = value
            open()
        }

    /** The ice and all that goes with it can be drawn. There is no air hockey before that. */
    var canDraw = false
        set(value) {
            field = value
            open()
        }

    /** The table in front of the reader has been told of it, and whoever came for the rink has had it. */
    private var isSet = false
    private var hasAsked = false

    /** It was up when the crew's puzzles changed under it, and comes up again over the new ones. */
    private var isOwed = false

    /** The rink comes up by itself, at this time at the latest. */
    private var waitsUntil: Double? = null

    /** Another floor is about to be laid in place of this one. */
    fun moves() {
        keep()
        if (home.world?.hockey?.isLeaving == false) isOwed = true
        isSet = false
        grips.clear()
    }

    /** Whether there is any, for whoever this is on this phone. */
    fun open() {
        val world = home.world ?: return
        val way = way ?: return
        if (!canDraw || isSet) return
        isSet = true
        world.doors.seed = Random.nextInt()
        world.openHockey(isOn = way.keeps.isOn, isOut = way.keeps.hasFound)
        if (way.keeps.isOn && (isOwed || (way.isAsked && !hasAsked))) {
            hasAsked = true
            isOwed = false
            waitsUntil = Double.NaN
        }
        home.wake()
    }

    /** One frame has gone by, at this time. The rink comes up without a mallet being taken, for whoever came for that: once
     *  the animals stand, one of which is to play, and before that when they take too long. */
    fun step(world: FloorWorld, time: Double) {
        var until = waitsUntil ?: return
        if (until.isNaN()) {
            until = time + LONGEST
            waitsUntil = until
            home.wakeIn(LONGEST + 0.05)
        }
        if (time < until && !world.isHerdUp) return
        waitsUntil = null
        if (world.hockey == null) take(finger = null, id = null)
    }

    /** A mallet is taken. A finger that is still down has it from here on. */
    fun take(finger: V2?, id: Int?) {
        val world = home.world ?: return
        world.takeMallet(finger, way?.let { it.keeps.stopped(it.crewId) })
        grips.clear()
        if (id != null) grips += Grip(id, On.MALLET)
        world.holdHockey(id != null)
        home.wake()
    }

    /** The app may be closed from here on without another word. */
    private fun keep() {
        val way = way ?: return
        way.keeps.keep(home.world?.stoppedHockey ?: return, way.crewId)
    }

    /** A call, or another app: a match waits for a hand. */
    fun stop() {
        grips.clear()
        home.world?.let {
            it.holdHockey(false)
            it.stopHockey()
        }
        keep()
    }
    fun leave() {
        grips.clear()
        home.world?.leaveHockey()
        way?.let { it.keeps.keep(null, it.crewId) }
        home.wake()
    }

    /** This animal has the far end from here, and the match before it is over. */
    fun seat(kind: String) {
        if (home.world?.seatHockey(kind) != true) return
        way?.let { it.keeps.keep(null, it.crewId) }
        home.wake()
    }

    /** Everyone the crew has, by the way each plays. */
    fun players(): List<FloorHockeyWords.Way> = home.world?.let { FloorHockeyWords.players(it.hockeyPlayers) }.orEmpty()

    /** What there is to be said of it. False when it is not on. */
    fun tell(world: FloorWorld): Boolean {
        val sight = home.sight
        val way = way
        if (world.doors.isOut) way?.keeps?.find()
        val far = if (grips.isEmpty()) world.farMallet else null
        if (sight.chooses != far) sight.chooses = far
        val rink = world.hockey?.takeIf { !it.isLeaving }
        if (rink == null) {
            sight.hockey = null
            return false
        }
        val was = sight.hockey
        if (was == null) sight.looking = null
        val match = rink.match
        val hasWon = match.winner?.let { it == HockeySide.NEAR }
        // Made anew only when something of it is.
        if (was != null && was.kind == rink.kind && was.score == match.score && was.hasWon == hasWon) return true
        if (was != null && hasWon != null && was.hasWon == null && way != null) {
            way.keeps.ended(match.score, rink.kind, way.crewId)
            way.keeps.keep(null, way.crewId)
        }
        sight.hockey = FloorSight.Hockey(rink.kind, match.score, hasWon)
        return true
    }

    // Under the fingers

    private enum class On { MALLET, GLASS, SPENT }
    private class Grip(val id: Int, val on: On)
    private val grips = ArrayList<Grip>()

    /** A finger is on the reader's mallet, or on its way with that. */
    val isHeld: Boolean get() = grips.any { it.on == On.MALLET }

    /** The first finger has the mallet, or the glass where that lies still. Another, or a palm, has nothing. */
    fun down(id: Int, at: V2, time: Double) {
        val world = home.world ?: return
        val on = if (world.takesGlass(at)) On.GLASS else if (grips.none { it.on != On.SPENT }) On.MALLET else On.SPENT
        val grip = Grip(id, on)
        grips += grip
        go(grip, at, time, isFirst = true)
        world.holdHockey(true)
    }
    fun move(id: Int, at: V2, time: Double) {
        val world = home.world ?: return
        for (i in grips.indices) if (grips[i].id == id) return go(grips[i], at, time, isFirst = false)
        // It was down already when the wall came up.
        if (world.hockey?.isUp == true && !isHeld) down(id, at, time)
    }
    private fun go(grip: Grip, at: V2, time: Double, isFirst: Boolean) {
        val world = home.world ?: return
        when (grip.on) {
            On.MALLET -> world.pointHockey(at, isFirst, time)
            On.GLASS -> if (!isFirst) world.dragGlass(at)
            On.SPENT -> Unit
        }
    }
    fun up(id: Int) {
        val world = home.world ?: return
        val grip = grips.firstOrNull { it.id == id } ?: return
        grips -= grip
        if (grip.on == On.GLASS) {
            world.letGoGlass()
            if (world.hockey?.isLeaving == true) return leave()
        }
        if (grips.isEmpty()) world.holdHockey(false)
    }

    /** The phone has taken every finger for something of its own. */
    fun cancel() {
        while (grips.isNotEmpty()) up(grips.last().id)
    }

    private companion object {
        /** Seconds the animals are waited for. */
        const val LONGEST = 2.0
    }
}
