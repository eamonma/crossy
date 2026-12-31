// The floor's sound, as numbers: glazed clay on clay, made from sums and no recordings, the twin of
// apps/web/src/crews/floor/sound.ts. Every slab is one struck plate, a few tones that are not in tune with each
// other and gone in a tenth of a second, on the scale the party TV rings on (C D E G A). A run of slabs is thinned,
// so it is heard as a run and not as something breaking. Off until asked for. Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.sin

class FloorSounds(var isOn: Boolean) {
    /** Which of its kind's notes, and how loud. */
    data class Note(val kind: Kind, val note: Int, val loud: Float)

    /** A tone of a struck plate: how many times the note, how loud, and seconds to fade. */
    private class Tone(val times: Double, val loud: Double, val fade: Double)

    enum class Kind(
        private val times: Double, private val seconds: Double, private val knock: Double, private val dull: Double,
        private vararg val tones: Tone,
    ) {
        SLAB(1.0, 0.3, 0.24, 1500.0, Tone(1.0, 1.0, 0.075), Tone(1.73, 0.5, 0.05), Tone(2.41, 0.3, 0.032), Tone(3.6, 0.14, 0.018)),
        HEAVY(0.5, 0.5, 0.5, 700.0, Tone(1.0, 1.0, 0.11), Tone(1.52, 0.55, 0.075), Tone(2.35, 0.26, 0.04), Tone(0.5, 0.5, 0.06)),
        TICK(1.5, 0.07, 0.1, 2200.0, Tone(1.0, 1.0, 0.014), Tone(2.1, 0.25, 0.008)),

        /** An animal, which is small and hollow. */
        SMALL(2.0, 0.16, 0.2, 2600.0, Tone(1.0, 1.0, 0.035), Tone(1.61, 0.4, 0.02), Tone(2.7, 0.16, 0.012)),
        /** A mallet on the glass is the lowest thing here, and a post the brightest but for the bell. */
        PUCK(0.63, 0.3, 0.5, 1100.0, Tone(1.0, 1.0, 0.06), Tone(1.52, 0.55, 0.045), Tone(2.35, 0.26, 0.03)),
        BRASS(3.0, 0.5, 0.1, 3200.0, Tone(1.0, 1.0, 0.14), Tone(2.74, 0.34, 0.07)),
        BELL(3.0, 0.95, 0.12, 3200.0, Tone(1.0, 1.0, 0.24), Tone(1.004, 0.6, 0.2), Tone(2.74, 0.34, 0.1), Tone(5.2, 0.12, 0.04)),
        ;

        /** The bell has one note, and so have a mallet and a post. */
        val notes: Int get() = if (own == null) SCALE.size else 1
        private val own: Int? get() = when (this) {
            BELL, BRASS -> 3
            PUCK -> 0
            else -> null
        }

        /** One struck piece of clay: its tones, and the knock of the thing that struck it. */
        fun wave(note: Int, rate: Double): FloatArray {
            val pitch = SCALE[own ?: (note % SCALE.size)] * times
            val count = (seconds * rate).toInt()
            val open = 1 - exp(-RADIANS * dull / rate)
            var low = 0.0
            var dice = (note + 1).toULong() * 0x9E3779B97F4A7C15uL
            return FloatArray(count) { i ->
                val t = i / rate
                val v = tones.sumOf { it.loud * exp(-t / it.fade) * sin(RADIANS * pitch * it.times * t) }
                dice = dice * 6_364_136_223_846_793_005uL + 1_442_695_040_888_963_407uL
                val hiss = (dice shr 32).toDouble() / UInt.MAX_VALUE.toDouble() * 2 - 1
                low += open * (hiss * exp(-t / 0.006) - low)
                val edge = min(1.0, t / 0.0012) * min(1.0, (count - 1 - i) / 400.0)
                ((v * 0.42 + low * knock * 2) * edge).toFloat()
            }
        }
    }

    private var last = -1.0

    /** What is heard for what happened. [note] is a number of its own for whatever it happened to. */
    fun hear(told: FloorTold, note: Int, at: Double): Note? = when (told) {
        is FloorTold.Joint -> play(Kind.SLAB, note, 0.16f + 0.35f * told.force, at)
        FloorTold.Lifts, FloorTold.Turns -> play(Kind.SLAB, note, 0.3f, at)
        FloorTold.Night -> play(Kind.SLAB, note, 0.22f, at)
        is FloorTold.Lands -> play(Kind.HEAVY, note, 0.35f + 0.9f * told.force, at, apart = 0.0)
        is FloorTold.Table -> play(Kind.HEAVY, 0, 0.6f * told.force, at, apart = 0.0)
        is FloorTold.Edge -> play(Kind.HEAVY, 0, 0.6f * told.force, at, apart = 0.05)
        FloorTold.Gives -> play(Kind.HEAVY, 0, 0.9f, at, apart = 0.05)
        FloorTold.Stuck -> play(Kind.HEAVY, 0, 0.5f, at, apart = 0.05)
        FloorTold.Climbs -> play(Kind.SMALL, note, 0.25f, at, apart = 0.02)
        is FloorTold.Bump -> play(Kind.SMALL, note, 0.1f + 0.25f * told.force, at, apart = 0.02)
        is FloorTold.Foot -> play(Kind.SMALL, note, 0.1f + 0.25f * told.force, at, apart = 0.02)
        FloorTold.Plays -> play(Kind.TICK, note, 0.16f, at, apart = 0.045)
        is FloorTold.Puck -> play(Kind.PUCK, 0, 0.12f + 0.6f * told.force, at, apart = 0.02)
        // Each side of the rink has a note of its own.
        is FloorTold.Rink -> play(Kind.SLAB, told.side + 1, 0.08f + 0.42f * told.force, at)
        is FloorTold.Post -> play(Kind.BRASS, 0, 0.2f + 0.4f * told.force, at, apart = 0.0)
        is FloorTold.Goal -> play(Kind.BELL, 0, 0.6f, at, apart = 0.0)
        // The bell itself is what is heard of its button, and a month is only light, and a tick in the hand.
        FloorTold.Button, FloorTold.Stands, FloorTold.Month -> null
    }

    /** One square goes in. Each person in a puzzle has a note of their own. */
    fun square(person: Int, at: Double): Note? = play(Kind.TICK, person, 0.16f, at, apart = 0.045)

    /** The bell gets up and rings. */
    fun ring(at: Double): Note? = play(Kind.BELL, 0, 0.5f, at, apart = 0.0)

    private fun play(kind: Kind, note: Int, loud: Float, at: Double, apart: Double = APART): Note? {
        if (!isOn || at - last < apart) return null
        last = at
        return Note(kind, abs(note) % kind.notes, loud)
    }

    private companion object {
        /** The least time between two, in seconds. */
        const val APART = 0.028
        const val RADIANS = 2 * PI
        val SCALE = doubleArrayOf(523.25, 587.33, 659.26, 783.99, 880.0)
    }
}
