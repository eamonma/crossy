package crossy.studio.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.studio.desk.DeskAt
import crossy.studio.desk.DeskPlace
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskState
import crossy.studio.matching
import kotlin.math.abs
import kotlin.math.max

/** Black squares being drawn, or taken out. They are the puzzle's once the finger lifts, as one step. */
internal data class BlackStroke(
    val adding: Boolean,
    /** Those the finger went over. */
    val squares: List<Int>,
    /** And those that match them, which turn with them. */
    val shown: Set<Int>,
)

/**
 * What one finger on the grid does, by what the maker is at:
 *
 * - **Typing:** a press goes to the square. A finger held still on a square selects an area from there.
 * - **Black squares:** it draws them, or takes them out when it starts on one.
 * - **Selecting:** it draws an area.
 * - **A theme entry in hand:** it takes the entry along, from wherever it is pressed.
 *
 * Anything else a finger does moves the grid, and two fingers always do.
 */
internal class GridHands(private val state: () -> DeskState, private val press: (DeskPress) -> Unit) {
    var stroke by mutableStateOf<BlackStroke?>(null)
        private set

    private sealed interface Hold {
        data object Drawing : Hold
        data class Area(val anchor: Int) : Hold
        data class Entry(val from: DeskAt, val taken: Int) : Hold
    }
    private var hold: Hold? = null
    private var last = 0
    private val cols: Int get() = state().puzzle?.cols ?: 1
    private val isBlack: (Int) -> Boolean get() = { it in state().puzzle?.blocks.orEmpty() }
    private val draws: Boolean get() = state().place?.tool == DeskPlace.Tool.BLACK_SQUARES

    /** A finger that moves is the hand's from the first. */
    val isDrawing: Boolean get() = draws || state().hand != null || state().place?.selecting == true

    fun tap(square: Int) =
        if (draws) press(DeskPress.draw(!isBlack(square), listOf(square))) else if (state().hand == null) press(DeskPress.square(square)) else Unit

    /** Held still. False: nothing comes of that here. */
    fun hold(square: Int): Boolean {
        val now = state()
        if (now.hand != null || draws || now.place == null) return false
        hold = Hold.Area(square)
        last = square
        press(DeskPress.area(square, square))
        return true
    }

    /** The finger goes from this square. False: it moves the grid. */
    fun begin(square: Int): Boolean {
        val now = state()
        last = square
        hold = now.hand?.let { Hold.Entry(it.to, square) }
            ?: Hold.Drawing.takeIf { draws }?.also { stroke = BlackStroke(!isBlack(square), listOf(square), turning(listOf(square))) }
            ?: Hold.Area(square).takeIf { now.place?.selecting == true }
        return hold != null
    }

    fun move(square: Int) {
        if (square == last) return
        when (val hold = hold) {
            Hold.Drawing -> stroke = stroke?.run {
                val new = between(last, square)
                copy(squares = (squares + new).distinct(), shown = shown + turning(new))
            }
            is Hold.Area -> press(DeskPress.area(hold.anchor, square))
            is Hold.Entry -> press(
                DeskPress.hold(hold.from.row + square / cols - hold.taken / cols, hold.from.col + square % cols - hold.taken % cols),
            )
            null -> return
        }
        last = square
    }

    fun end() {
        stroke?.let { press(DeskPress.draw(it.adding, it.squares)) }
        letGo()
    }

    /** It was the first finger of a pinch. */
    fun cancel() {
        (hold as? Hold.Entry)?.let { press(DeskPress.hold(it.from.row, it.from.col)) }
        letGo()
    }

    private fun letGo() {
        stroke = null
        hold = null
    }

    private fun turning(squares: List<Int>): Set<Int> {
        val puzzle = state().puzzle ?: return squares.toSet()
        return squares.flatMap { matching(it, puzzle.rows, puzzle.cols, puzzle.rules.symmetry) + it }.toSet()
    }

    /** The squares from one to another, for a finger that is quicker than what is heard of it. */
    private fun between(from: Int, to: Int): List<Int> {
        val (row, col) = from / cols to from % cols
        val (down, right) = to / cols - row to to % cols - col
        val steps = max(abs(down), abs(right))
        return (1..steps).map { (row + down * it / steps) * cols + col + right * it / steps }
    }
}
