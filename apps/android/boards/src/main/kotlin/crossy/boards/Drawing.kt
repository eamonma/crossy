// What a drawing is written down as: paths, and the marks that are made of them. Types alone, the twin of
// packages/protocol/src/boards.ts. Reading.kt reads them and Shapes.kt says what they paint.
package crossy.boards

/** One value, or several that a mark passes through, evenly spaced. */
sealed interface Track {
    val first: Double

    data class One(val value: Double) : Track {
        override val first get() = value
    }

    data class Through(val values: List<Double>) : Track {
        override val first get() = values.first()
    }
}

/** From when to when, in parts of the whole. */
data class Part(val from: Double, val to: Double) {
    /** How far along this part [at] is. One with no length has happened from its moment on. */
    internal fun along(at: Double): Double =
        if (to <= from) (if (at >= from) 1.0 else 0.0) else ((at - from) / (to - from)).coerceIn(0.0, 1.0)

    companion object {
        val WHOLE = Part(0.0, 1.0)
    }
}

/** Where a mark is drawn: `[x, y, turn, size, late]`, as many of them as were [said], two at the least. */
data class Place(val said: List<Double>) {
    val x get() = said[0]
    val y get() = said[1]
    val turn get() = said.getOrElse(2) { 0.0 }
    val size get() = said.getOrElse(3) { 1.0 }

    /** Moves the mark's part of the way. */
    val late get() = said.getOrElse(4) { 0.0 }
}

/** What a mark is made of. */
sealed interface Ink {
    /** One of the drawing's paths, by number: filled, or drawn along where the mark has a line. */
    data class Path(val path: Int) : Ink

    /** Soft light this far out. */
    data class Glow(val far: Double) : Ink

    data class Group(val marks: List<Mark>) : Ink
}

data class Mark(
    val ink: Ink,
    /** Counts into the thing's colours. */
    val color: Track? = null,
    val line: Track? = null,
    /** The ends of its line are cut off square. */
    val isCut: Boolean = false,
    val see: Track? = null,
    /** Every place it is drawn at. One, where its own numbers say, when there are none. */
    val at: List<Place>? = null,
    /** The path it is seen inside of. */
    val inside: Int? = null,
    val x: Track? = null,
    val y: Track? = null,
    val turn: Track? = null,
    val size: Track? = null,
    /** The part of the drawing's way it moves in. */
    val moves: Part? = null,
    val ease: Ease? = null,
)

data class Box(val x: Double, val y: Double, val w: Double, val h: Double)

/** [box] is what is laid on a frame: nothing outside it is drawn. */
data class Drawing(val box: Box, val paths: List<BoardPath>, val marks: List<Mark>)

/** By day and by night, `0xRRGGBB`, as many of one as of the other. */
data class BoardColors(val day: List<Int>, val night: List<Int>)
