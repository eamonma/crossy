// Which finger has hold of what on the floor, and what each does there: the crystal, the table's rim, a puzzle in the
// hand, or the floor itself. It is told points of the screen and the time, and knows of no view. The twin of the
// fingers in iOS FloorSurface.

package crossy.ui.floor

import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.animal
import crossy.floor.hop
import crossy.floor.isFalling
import crossy.floor.isRim
import crossy.floor.letGoHand
import crossy.floor.letGoPinch
import crossy.floor.letGoTable
import crossy.floor.pinchHand
import crossy.floor.pressBell
import crossy.floor.pressHand
import crossy.floor.pressMallet
import crossy.floor.putBack
import crossy.floor.raiseTable
import crossy.floor.slab
import crossy.floor.takeTable
import crossy.floor.takesBell
import crossy.floor.takesMallet
import crossy.floor.turnForward
import crossy.floor.turnHand
import crossy.floor.turnTable
import kotlin.math.max

internal class FloorFingers(private val home: Home) {
    interface Home {
        val world: FloorWorld?
        val sight: FloorSight

        /** The puzzle this animal stands for, at the time the table is turned to. */
        fun homeOf(kind: String): Int?
        fun takeUp(index: Int)
        fun setSound(on: Boolean)

        /** Somebody has turned the table, and need not be shown that it turns. */
        fun onTurned()

        /** Three fingers, tapped: a debug build's read-out. */
        fun onThree()

        /** Air hockey, which has every finger while its rink is there. */
        val rink: FloorRink

        /** A mallet gives under a finger. */
        fun onMallet()
        fun later(seconds: Double, body: () -> Unit)
    }

    /** What a finger has hold of. SPENT is for one that has done what it came for. */
    private enum class On { CRYSTAL, RIM, MALLET, BELL, FLOOR, HAND, OFF, FALLING, SPENT }

    private class Grip(val id: Int, val from: V2, val since: Double) {
        var at = from
        var on = On.SPENT
        var hasMoved = false

        /** How far off the crystal's middle it has that. */
        var off = V2.ZERO

        /** Where it has been a moment ago, for how fast it goes when it lets go. */
        val trail = ArrayDeque<Pair<V2, Double>>().apply { addLast(from to since) }
    }
    private class Pinch(val apart: Float, val scale: Float, val held: V2, val isHand: Boolean)

    private val grips = ArrayList<Grip>()
    private var pinch: Pinch? = null
    private var hadThree = false

    /** What was being looked at when the finger came down. */
    private var lookedAt: FloorSight.Looking? = null

    /** The table was up already when the crystal on it was pressed. */
    private var wasRaised = false

    val isDown: Boolean get() = grips.isNotEmpty()

    fun down(id: Int, at: V2, time: Double) {
        val world = home.world ?: return
        world.doors.elapse(time)
        if (world.hockey != null) return home.rink.down(id, at, time)
        // Another finger beside one that has the crystal does nothing.
        if (grips.any { it.on == On.CRYSTAL && it.hasMoved }) return
        val grip = Grip(id, at, time)
        if (grips.isEmpty()) comes(grip, world) else world.touch()
        grips += grip
        if (grips.size == 3) hadThree = true
        if (grips.size == 2) startPinch(world)
    }

    /** The first finger down. */
    private fun comes(grip: Grip, world: FloorWorld) {
        // The bell is beside all of this, and stops none of it.
        if (world.takesBell(grip.at)) {
            grip.on = On.BELL
            return world.pressBell(true)
        }
        // A mallet is there to be taken, whatever plays. The glass is taken first where it stands on that.
        if (world.takesMallet(grip.at) && (world.fence != null || !world.takesCrystal(grip.at))) {
            grip.on = On.MALLET
            world.pressMallet(true)
            home.onMallet()
            // Kept down on it, a finger has taken it too.
            return home.later(HOLD) { if (grip in grips && grip.on == On.MALLET) takes(grip) }
        }
        val sight = home.sight
        lookedAt = sight.looking
        if (sight.looking is FloorSight.Looking.Animal) sight.looking = null
        // What plays stops for a hand, which has then done what it came for.
        val stops = world.playing?.isStopped == false
        val held = world.held
        if (held != null) {
            world.touch()
            grip.on = when {
                held.isReleased -> if (world.isFalling(grip.at)) On.FALLING else On.SPENT
                held.through > 0 -> On.SPENT
                world.pressHand(grip.at) -> On.HAND
                else -> On.OFF
            }
            return
        }
        val takesCrystal = world.takesCrystal(grip.at)
        if (stops && !takesCrystal) {
            world.touch()
            grip.hasMoved = true
            return
        }
        if (takesCrystal) {
            grip.on = On.CRYSTAL
            val isHome = world.crystal.isOnTable
            grip.off = world.crystal.at - world.onFloor(grip.at)
            world.press()
            if (isHome && !stops) {
                // Pressed in its place, the table under it answers at once.
                wasRaised = world.isRaised
                world.raiseTable(true)
                sight.look(FloorSight.Looking.Table(world.shown))
            }
        } else if (world.isRim(grip.at)) {
            grip.on = On.RIM
            world.takeTable(grip.at)
            sight.look(FloorSight.Looking.Table(world.shown))
        } else {
            grip.on = On.FLOOR
            world.touch()
            world.raiseTable(false)
        }
        if (stops) grip.hasMoved = true
    }

    /** The rink comes up under it. */
    private fun takes(grip: Grip) {
        forget()
        home.rink.take(grip.at, grip.id)
    }

    /** Nothing has hold of anything here any more. */
    fun forget() {
        grips.clear()
        pinch = null
        hadThree = false
    }

    private fun startPinch(world: FloorWorld) {
        val isHand = world.held != null
        for (grip in grips) {
            when (grip.on) {
                On.CRYSTAL -> world.letGo(V2.ZERO)
                On.RIM -> world.turnForward()
                On.BELL -> world.pressBell(false)
                On.HAND -> world.letGoHand(V2.ZERO, wasTap = false)
                On.MALLET -> world.pressMallet(false)
                else -> Unit
            }
            grip.on = On.SPENT
        }
        world.raiseTable(false)
        val (a, b) = grips
        pinch = Pinch(max(20f, a.at.far(b.at)), world.camera.scale, world.onFloor((a.at + b.at) / 2f), isHand)
    }

    fun move(id: Int, at: V2, time: Double) {
        val world = home.world ?: return
        world.doors.elapse(time)
        if (world.hockey != null) return home.rink.move(id, at, time)
        val grip = grips.firstOrNull { it.id == id } ?: return
        val was = grip.at
        grip.at = at
        grip.trail.addLast(at to time)
        while (grip.trail.size > 1 && time - grip.trail.first().second > MOMENT) grip.trail.removeFirst()
        if (at.far(grip.from) > SLOP) grip.hasMoved = true
        val pinch = pinch
        if (pinch == null) {
            if (!grip.hasMoved) return
            when (grip.on) {
                On.CRYSTAL -> world.drag(world.onFloor(at) + grip.off)
                On.RIM -> {
                    world.turnTable(at)
                    home.sight.look(FloorSight.Looking.Table(world.shown))
                }
                // The button comes up under a finger that slides off, as any button does.
                On.BELL -> world.pressBell(world.takesBell(at))
                On.HAND -> world.turnHand(at - grip.from)
                On.MALLET -> takes(grip)
                On.FLOOR -> if (world.isNear && grips.size == 1) world.look(world.camera.scale, world.onFloor(was), at)
                On.OFF, On.FALLING, On.SPENT -> Unit
            }
        } else if (grips.size >= 2) {
            val (a, b) = grips
            val by = a.at.far(b.at) / pinch.apart
            if (pinch.isHand) world.pinchHand(by) else world.look(pinch.scale * by, pinch.held, (a.at + b.at) / 2f)
        }
    }

    fun up(id: Int, time: Double) = end(id, time, isCancelled = false)

    /** The phone has taken every finger for something of its own. */
    fun cancel(time: Double) {
        if (home.world?.hockey != null) return home.rink.cancel()
        for (id in grips.map { it.id }) end(id, time, isCancelled = true)
    }

    private fun end(id: Int, time: Double, isCancelled: Boolean) {
        val world = home.world ?: return
        world.doors.elapse(time)
        if (world.hockey != null) return home.rink.up(id)
        val grip = grips.firstOrNull { it.id == id } ?: return
        grips -= grip
        if (pinch == null) {
            val isTap = !grip.hasMoved && !isCancelled && time - grip.since < TAP
            goes(grip, world, isTap, isCancelled, if (isCancelled || !grip.hasMoved) V2.ZERO else speed(grip, time))
        } else {
            world.letGoPinch()
        }
        if (grips.isEmpty()) {
            if (hadThree && !isCancelled) home.onThree()
            pinch = null
            hadThree = false
        }
    }

    private fun goes(grip: Grip, world: FloorWorld, isTap: Boolean, isCancelled: Boolean, speed: V2) {
        when (grip.on) {
            On.CRYSTAL -> {
                val isHome = world.crystal.isOnTable
                world.letGo(speed)
                if (isHome) {
                    // It never left: the table under it is up, or was and goes down again.
                    if (wasRaised) world.raiseTable(false)
                } else if (isTap) {
                    world.plan.closest(world.crystal.at)?.let(home::takeUp)
                }
            }
            On.RIM -> {
                world.letGoTable(grip.at, speed)
                if (isTap) world.raiseTable(!world.isRaised) else if (grip.hasMoved) home.onTurned()
            }
            On.MALLET -> {
                world.pressMallet(false)
                if (!isCancelled) {
                    forget()
                    home.rink.take(finger = null, id = null)
                }
            }
            On.BELL -> {
                world.pressBell(false)
                if (!isCancelled && world.takesBell(grip.at)) home.setSound(!home.sight.hasSound)
            }
            On.HAND -> world.letGoHand(speed, isTap)
            On.OFF -> if (isTap) world.putBack()
            // Caught on its way down, or just as it was down.
            On.FALLING -> if (isTap) world.plan.closest(world.crystal.at)?.let(home::takeUp)
            On.FLOOR -> if (isTap) presses(grip.at, world)
            On.SPENT -> Unit
        }
    }

    /** Near to, an animal says what it stands for first, and a second press is for its puzzle. */
    private fun presses(p: V2, world: FloorWorld) {
        val index = if (world.camera.scale > 46) world.animal(p) else null
        val puzzle = index?.let { home.homeOf(world.herd[it].kind) }
        if (puzzle != null && lookedAt != FloorSight.Looking.Animal(puzzle)) {
            world.hop(index)
            return home.sight.look(FloorSight.Looking.Animal(puzzle))
        }
        world.slab(world.onFloor(p))?.let(home::takeUp)
    }

    /** Points a second over the last moment, and none for a finger that had stopped. */
    private fun speed(grip: Grip, now: Double): V2 {
        val (from, since) = grip.trail.first()
        val (to, until) = grip.trail.last()
        if (now - until > 0.05 || until - since < 0.008) return V2.ZERO
        return (to - from) / (until - since).toFloat()
    }

    private companion object {
        /** How far a finger goes before it is a drag and not a press, in points. */
        const val SLOP = 6f

        /** Seconds a tap is no longer than, and seconds a finger's speed is taken over. */
        const val TAP = 0.4

        /** Seconds a finger is down on a mallet before it has taken that. */
        const val HOLD = 0.32
        const val MOMENT = 0.06
    }
}
