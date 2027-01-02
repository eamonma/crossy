// What is too much. An ending of this size comes with the answer that says there is one, and nobody waits for it after
// the last letter.
package crossy.boards

enum class StripLimit(internal val most: Double) {
    BOARDS(6.0),

    /** Everybody waits for an ending, `hold` and all. */
    MS(15_000.0),
    THINGS(20.0),

    /** In all things together: each is drawn again at every frame. */
    SHAPES(1_200.0),

    /** Of the strip's JSON. */
    BYTES(96.0 * 1024),
}

/** What no one drawing may pass, so that it can be read in no time. */
internal object DrawingLimit {
    const val COLORS = 64
    const val VALUES = 256
    const val DEEP = 4
}

private const val FEWEST_BOARDS = 2

/** Which limits it passes. Whoever makes one asks before it is kept, and whoever reads one asks again. */
val Strip.over: List<StripLimit>
    get() = StripLimit.entries.filter { limit ->
        val much = when (limit) {
            StripLimit.BOARDS -> boards.size.toDouble()
            StripLimit.MS -> length
            StripLimit.THINGS -> things.size.toDouble()
            StripLimit.SHAPES -> things.sumOf { it.drawing?.count ?: 0 }.toDouble()
            StripLimit.BYTES -> bytes(toJson()).toDouble()
        }
        much > limit.most || (limit == StripLimit.BOARDS && much < FEWEST_BOARDS)
    }

/** A layer of `art` has the last two limits by itself. */
internal val Drawing.fits: Boolean
    get() = count <= StripLimit.SHAPES.most && bytes(toJson()) <= StripLimit.BYTES.most
