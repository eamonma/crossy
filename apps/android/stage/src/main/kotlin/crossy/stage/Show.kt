// A show as it is once it has been read (vectors/stage/README.md has every rule). The twin of
// packages/protocol/src/stage.ts. A show is an answer, and only a completed game tells one (INV-6).

package crossy.stage

import crossy.boards.BoardPath

/** In squares from the grid's top left corner, both from 0. */
data class StagePlace(val x: Double, val y: Double)

enum class StageEase(internal val word: String) {
    EVEN("even"), GLIDE("glide"), SETTLE("settle"), PAST("past"), FALL("fall"), RUSH("rush")
}

enum class StageSound(val word: String) {
    STEP("step"), PLUCK("pluck"), POP("pop"), BELL("bell"), HONK("honk"), SQUEAK("squeak"), TICK("tick"), TOCK("tock"),
    THUD("thud"), PAPER("paper"), CREAK("creak"), WHOOSH("whoosh"), SPLASH("splash"), DRONE("drone")
}

/** Something that is not on the board until it is seen. Its own 0 0 stands at [at]. */
data class StageProp(val id: String, val at: StagePlace, val shapes: List<Shape>) {
    /** A filled path, or one that is drawn along with a [line] this wide. Both in squares. */
    data class Shape(val path: BoardPath, val color: String, val line: Double?)
}

sealed interface StageTarget {
    data class Place(val at: StagePlace) : StageTarget
    data class Actor(val name: String) : StageTarget
}

/** A round hole in the dark, [wide] squares from its middle to its edge. */
data class StageTorch(val at: StagePlace, val wide: Double)

/** One thing that happens, from a time and for a time, in seconds. What it changes holds until it is said anew. */
data class StageEvent(
    val at: Double,
    val takes: Double = 0.0,
    val who: List<String> = emptyList(),
    val to: StagePlace? = null,
    val row: Double? = null,
    val by: StagePlace? = null,
    val hop: Double? = null,
    val turn: Double? = null,
    val swing: Double? = null,
    val pivot: StageTarget? = null,
    val size: Double? = null,
    val see: Double? = null,
    val shake: Double? = null,
    val glow: Double? = null,
    val color: String? = null,
    val eyes: Double? = null,
    val look: StageTarget? = null,
    val paper: Double? = null,
    val each: Double? = null,
    val ease: StageEase? = null,
    val dark: Double? = null,
    val torch: StageTorch? = null,
    val sound: StageSound? = null,
    val note: Int? = null,
)

/**
 * @property home when everything starts to go back to its place, in seconds
 * @property still the one moment that stands for the whole, for whoever asks for less motion, in seconds
 */
data class StageShow(val props: List<StageProp>, val events: List<StageEvent>, val home: Double, val still: Double) {
    /** The whole of it. From then on the board is the finished board. */
    val lengthMs: Long get() = inMs(home + StageLimit.AFTER)
    val stillMs: Long get() = inMs(still)

    /** What is heard and when, in the order of time. */
    val heard: List<Heard>
        get() = events.mapNotNull { event -> event.sound?.let { Heard(inMs(event.at), it, event.note) } } + Heard(lengthMs, sound = null, note = null)

    /**
     * @property sound null is the quiet chord at the end, when everybody's colors return
     * @property note as midi has it
     */
    data class Heard(val atMs: Long, val sound: StageSound?, val note: Int?)

    private fun inMs(seconds: Double): Long = Math.round(seconds * 1000)
}
