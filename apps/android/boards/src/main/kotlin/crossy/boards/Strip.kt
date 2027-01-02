// What is laid on a board, and a strip of boards. Types alone, the twins of packages/protocol/src/art.ts and boards.ts.
package crossy.boards

import kotlin.math.abs

/** Where something lies, in squares from the grid's top left corner. It may pass the grid's edge. */
data class ArtFrame(val x: Double, val y: Double, val w: Double, val h: Double) {
    val isSound: Boolean
        get() = abs(x) <= FARTHEST && abs(y) <= FARTHEST && w > 0 && w <= LONGEST && h > 0 && h <= LONGEST

    private companion object {
        const val FARTHEST = 25.0
        const val LONGEST = 75.0
    }
}

/** Which squares something keeps to. Without it, it is drawn wherever it lies. */
enum class SquaresKept { BLACK, OPEN }

/** A layer of `ClientPuzzle.art`, which everybody is sent. Nothing in it moves: it says nothing of how a board will
 *  end (INV-6). */
sealed interface ArtLayer {
    val frame: ArtFrame

    /** The maker's words for whoever cannot see it, or null where there are none. */
    val alt: String?
    val on: SquaresKept?

    /** How solid it is, where that is not whole. */
    val strength: Double?

    /** A maker's own picture, by the SHA-256 of its bytes. */
    data class Picture(
        val hash: String,
        override val alt: String?,
        override val frame: ArtFrame,
        override val on: SquaresKept? = null,
        override val strength: Double? = null,
    ) : ArtLayer

    data class Drawn(
        val drawing: Drawing,
        val colors: BoardColors,
        override val alt: String?,
        override val frame: ArtFrame,
        override val on: SquaresKept? = null,
        override val strength: Double? = null,
    ) : ArtLayer
}

/** How something comes or goes. Anything but [ONCE] is over the squares, one after another. */
enum class Way { ONCE, TOP, FOOT, LEFT, RIGHT, CENTRE, SCATTER }

/** A thing on the boards of a strip. */
data class Thing(
    val id: String,
    val body: Body,
    val on: SquaresKept? = null,
    val over: Over? = null,
    /** How long its own way takes, for working out what a maker has not said. It is never sent. */
    val ms: Double? = null,
) {
    sealed interface Body {
        data class Drawn(val drawing: Drawing) : Body

        /** A maker's own picture. */
        data class Picture(val hash: String) : Body
    }

    /** What it lies over. Without it, it is under both. */
    enum class Over { DARK, LETTERS }

    val drawing: Drawing? get() = (body as? Body.Drawn)?.drawing
    val picture: String? get() = (body as? Body.Picture)?.hash
}

/** What a board says of a thing. What it does not say is as on the board before. */
data class ThingChange(
    val shown: Double? = null,
    val way: Way? = null,
    val state: Double? = null,
    val strength: Double? = null,
    val colors: BoardColors? = null,
    val frame: ArtFrame? = null,
    val alt: String? = null,
    /** When all of it but [state] changes, on this board alone. */
    val changes: Part? = null,
    /** When [state] does. */
    val moves: Part? = null,
)

data class SquaresChange(
    val cells: List<Int>,
    /** One after another as they are listed, where it is not said. */
    val way: Way? = null,
    val changes: Part? = null,
    /** What the letters that shine spell. */
    val line: String? = null,
)

/** How far the lights are down. */
data class DarkChange(val to: Double, val changes: Part? = null)

data class StripBoard(
    /** How long it takes to come from the board before, and how long it then stays. */
    val ms: Double? = null,
    val hold: Double? = null,
    val things: Map<String, ThingChange> = emptyMap(),
    val dark: DarkChange? = null,
    /** The squares whose letters have left, and those whose letters shine. */
    val gone: SquaresChange? = null,
    val lit: SquaresChange? = null,
)

/** Two boards or more: people solve on the first, and the puzzle ends on the last. A whole strip is an answer, and only
 *  a completed game tells it (INV-6). */
data class Strip(val things: List<Thing>, val boards: List<StripBoard>)
