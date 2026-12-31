// What is felt for what happens on the floor, as numbers for whatever plays them. All of it is quiet: the drag of
// glass on porcelain under everything, and one thing at a time over that. The iPhone's numbers, approved in the
// hand (FloorFeelTests).

package crossy.floor

import kotlin.math.max

/** What the hand feels. `force` is 0 to 1. */
sealed interface FloorTold {
    /** Over a joint, on to the next puzzle. */
    data class Joint(val force: Float) : FloorTold

    /** Against the floor's edge, or the table's foot. */
    data class Edge(val force: Float) : FloorTold

    /** Down on the table. */
    data class Table(val force: Float) : FloorTold

    /** An animal has got up on it. */
    data object Climbs : FloorTold

    /** It has shoved an animal, or two animals have met. */
    data class Bump(val force: Float) : FloorTold

    /** A puzzle comes up into the crystal, turns over in it, and lands where it was. */
    data object Lifts : FloorTold
    data object Turns : FloorTold
    data class Lands(val force: Float) : FloorTold

    /** It gives under a press, or it does not. */
    data object Gives : FloorTold
    data object Stuck : FloorTold

    /** The table has gone past a puzzle: one more is there, or one fewer. */
    data object Night : FloorTold

    /** Another month has the light. */
    data object Month : FloorTold

    /** Another puzzle begins to play. */
    data object Plays : FloorTold

    /** The table has been still for a moment, and there are fewer puzzles or more than when it last was: who stands where
     *  is to be asked again. */
    data object Stands : FloorTold

    /** The bell's button goes down. */
    data object Button : FloorTold

    /** An animal comes down on its feet. */
    data class Foot(val force: Float) : FloorTold

    // Air hockey

    /** A mallet has hit the glass, the reader's or the other. */
    data class Puck(val force: Float, val isMine: Boolean) : FloorTold

    /** The glass has met the wall: -1 the left one, 1 the right one and 0 an end. */
    data class Rink(val force: Float, val side: Int) : FloorTold

    /** It has come off a post, and it is in a goal. */
    data class Post(val force: Float) : FloorTold
    data class Goal(val isMine: Boolean) : FloorTold
}

object FloorFeel {
    /** [after] is seconds after the first, and [long] how long it goes on. Nothing is a knock. */
    data class Tap(val intensity: Float, val sharpness: Float, val after: Float = 0f, val long: Float = 0f)

    data class Drag(val intensity: Float, val sharpness: Float)

    /** The drag, for a crystal going at so many points a second. In a joint there is less under it. */
    fun drag(speed: Float, isOnGlaze: Boolean): Drag {
        if (speed <= 6) return Drag(0f, 0.3f)
        val k = 1 - 1 / (1 + speed / 420)
        return Drag((0.06f + 0.3f * k) * (if (isOnGlaze) 1f else 0.45f), 0.28f + 0.34f * k)
    }

    fun taps(told: FloorTold): List<Tap> = when (told) {
        is FloorTold.Joint -> listOf(Tap(0.22f + 0.33f * told.force, 0.85f))
        is FloorTold.Edge -> listOf(Tap(0.3f + 0.5f * told.force, 0.45f))
        // Heavy glass into its seat: the knock, and the table under it.
        is FloorTold.Table -> listOf(Tap(0.5f + 0.4f * told.force, 0.3f), Tap(0.3f * told.force, 0.12f, after = 0.012f, long = 0.09f))
        FloorTold.Climbs -> listOf(Tap(0.28f, 0.6f), Tap(0.22f, 0.7f, after = 0.07f), Tap(0.42f, 0.35f, after = 0.19f))
        is FloorTold.Bump -> listOf(Tap(0.2f + 0.35f * told.force, 0.75f))
        FloorTold.Lifts -> listOf(Tap(0.3f, 0.4f))
        FloorTold.Turns -> listOf(Tap(0.3f, 0.7f))
        is FloorTold.Lands -> listOf(Tap(0.4f + 0.3f * told.force, 0.4f), Tap(0.2f * told.force, 0.15f, after = 0.012f, long = 0.05f))
        FloorTold.Gives -> listOf(Tap(0.6f, 0.35f))
        FloorTold.Stuck -> listOf(Tap(0.45f, 0.2f))
        FloorTold.Night -> listOf(Tap(0.32f, 0.8f))
        // Low and soft, a moment after the joint or the tick it comes with, so that it is told from both.
        FloorTold.Month -> listOf(Tap(0.52f, 0.12f, after = 0.028f))
        FloorTold.Button -> listOf(Tap(0.42f, 0.5f))
        // The hardest thing to feel in play is one's own hit. The other's is felt less, and a wall is duller.
        is FloorTold.Puck -> listOf(Tap((0.34f + 0.62f * told.force) * if (told.isMine) 1f else 0.55f, 0.55f))
        is FloorTold.Rink -> listOf(Tap(0.12f + 0.36f * told.force, 0.22f))
        is FloorTold.Post -> listOf(Tap(0.4f + 0.4f * told.force, 1f))
        is FloorTold.Goal -> listOf(Tap(0.8f, 0.35f), Tap(0.62f, 0.3f, after = 0.13f))
        // Heard, where there is sound, and not felt.
        FloorTold.Plays, is FloorTold.Foot, FloorTold.Stands -> emptyList()
    }
}

/** The drag in single ticks, for a motor that has no long note to follow the crystal with (every Android phone's
 *  before the newest). It is one for so many points gone, and never so many a second that it is a buzz. */
class FloorGrain {
    /** The small shapes an Android motor makes, from the sharpest to the dullest. */
    enum class Beat { TICK, CLICK, THUD, LOW }

    private var gone = 0f
    private var since = 9.0
    private var busyUntil = 0.0

    /** The next tick, by how strong it is, for a crystal going at so many points a second. Null for none yet. */
    fun drag(speed: Float, isOnGlaze: Boolean, dt: Double, at: Double): Float? {
        val feel = FloorFeel.drag(speed, isOnGlaze)
        if (feel.intensity <= 0) {
            gone = 0f
            return null
        }
        gone += speed * dt.toFloat()
        since += dt
        if (gone < EVERY || since < LEAST || at < busyUntil) return null
        gone = 0f
        since = 0.0
        return feel.intensity
    }

    private var lastNight = -9.0

    /** Whether this one is felt. The table turned fast goes past more puzzles than a hand can count, and they are
     *  thinned; and wall after wall is felt as a run and not as a buzz. Nothing else is. */
    fun mayKnock(told: FloorTold, at: Double): Boolean {
        if (told != FloorTold.Night && told !is FloorTold.Rink) return true
        if (at - lastNight < NIGHTS) return false
        lastNight = at
        return true
    }

    /** A knock has the motor to itself: what is asked for next would cut it off. */
    fun knock(taps: List<FloorFeel.Tap>, at: Double) {
        if (taps.isEmpty()) return
        busyUntil = max(busyUntil, at + taps.maxOf { it.after + it.long } + KNOCK)
        gone = 0f
    }

    companion object {
        /** Points between two, and the least seconds. */
        private const val EVERY = 9f
        private const val LEAST = 0.03
        private const val KNOCK = 0.045
        private const val NIGHTS = 0.045

        fun beat(tap: FloorFeel.Tap): Beat = when {
            tap.long > 0 || tap.sharpness < 0.15f -> Beat.LOW
            tap.sharpness >= 0.55f -> Beat.TICK
            tap.sharpness >= 0.38f -> Beat.CLICK
            else -> Beat.THUD
        }
    }
}
