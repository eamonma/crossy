// The scratch card, as rules: what is under the foil, when it may change, and whose hand takes the foil off. A
// joke is under each sheet, and then the black squares moving as patterns are tried. Nobody has to scratch: he
// takes off what is left alone. Places are shares of the window, 0 to 1, and time comes in from whoever draws.

package crossy.ui.slop

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.lerp
import crossy.slop.SlopScene
import kotlin.math.hypot

/** What the foil is over: a joke and its picture, or the board while patterns are tried. */
internal sealed interface SlopUnder {
    data class Joke(val askId: String, val scene: SlopScene) : SlopUnder
    data class Board(val askId: String) : SlopUnder
}

/** Where the foil is drawn, for whoever draws it. */
internal interface SlopFoilMarks {
    /** A whole new sheet. The last one, with what was off it, is still under it. [wasOff]: there was none on. */
    fun lay(wasOff: Boolean)
    fun scratch(from: Offset, to: Offset, width: Float)
}

@Stable
internal class SlopCard(private val marks: SlopFoilMarks? = null) {
    /** The mascot on the foil, on his way through [points]. */
    class Hand(val points: List<Offset>, val width: Float, val long: Float) {
        var at by mutableStateOf(points[0])
            internal set
        internal var age = 0f
        val goesLeft: Boolean = points.last().x < points[0].x
    }

    /** What stands under the foil now. A picture comes in only under a whole sheet; until then the last stays. */
    var standing by mutableStateOf<SlopUnder?>(null)
        private set

    /** How far a new sheet has been laid, from the top down, and how far the last one has gone: 0 to 1. */
    var fresh by mutableFloatStateOf(1f)
        private set
    var gone by mutableFloatStateOf(1f)
        private set
    var hand by mutableStateOf<Hand?>(null)
        private set

    private val bare = BooleanArray(GRID * GRID)
    private var isLeaving = false
    private var laidFor: SlopUnder? = null

    /** How long nobody has touched the sheet, and how long there has been none. */
    private var idle = 0f
    private var bareFor: Float? = null
    private var tried: Int? = null
    private var from = SPOTS[4]

    /** How much has been scratched away, 0 to 1. */
    val share: Float get() = bare.count { it }.toFloat() / bare.size

    /** There is no foil on, or the last of it is going. */
    val isOff: Boolean get() = gone >= 1f || isLeaving

    private fun lay(next: SlopUnder) {
        val wasOff = isOff
        marks?.lay(wasOff)
        bare.fill(false)
        // The first sheet is there before anybody looks.
        fresh = if (standing == null) 1f else 0f
        laidFor = next
        if (fresh >= 1f) standing = next
        gone = 0f
        isLeaving = false
        hand = null
        bareFor = null
        idle = 0f
    }

    /** All of it goes: whatever is under it is wanted whole. */
    fun leave() {
        if (isOff) return
        isLeaving = true
        hand = null
    }

    /** With no foil wanted, [now] is what everybody sees. */
    fun bare(now: SlopUnder) {
        leave()
        laidFor = null
        standing = now
    }

    /** A stroke. False when there is no foil to take off. */
    fun scratch(from: Offset, to: Offset, width: Float): Boolean = off(from, to, width).also { if (it) idle = 0f }

    private fun off(from: Offset, to: Offset, width: Float): Boolean {
        if (isOff || fresh < 1f) return false
        marks?.scratch(from, to, width)
        val way = to - from
        val long = way.x * way.x + way.y * way.y
        for (i in bare.indices) {
            val at = Offset((i % GRID + 0.5f) / GRID, (i / GRID + 0.5f) / GRID) - from
            val along = if (long == 0f) 0f else ((at.x * way.x + at.y * way.y) / long).coerceIn(0f, 1f)
            if (hypot(at.x - way.x * along, at.y - way.y * along) <= width / 2) bare[i] = true
        }
        return true
    }

    /** The last of a sheet, going. */
    fun go(seconds: Float) {
        if (isLeaving && gone < 1f) gone = minOf(1f, gone + seconds / 0.5f)
    }

    /** Some time has gone by, with [next] wanted under the foil and [trying] the pattern on the board. True when
     *  it is time for another joke. */
    fun step(seconds: Float, next: SlopUnder, trying: Int?): Boolean {
        if (laidFor != next) lay(next)
        go(seconds)
        if (fresh < 1f) {
            fresh = minOf(1f, fresh + seconds / 0.42f)
            if (fresh >= 1f) standing = laidFor
            return false
        }
        move(seconds, stays = next is SlopUnder.Board)
        val waited = bareFor
        if (next is SlopUnder.Board) {
            // What he carries takes the foil off as he goes.
            if (trying != null && trying != tried) {
                val to = SPOTS[trying * 3 % SPOTS.size]
                hand = Hand(listOf(from, to), 0.24f, 0.7f)
                from = to
            }
            tried = trying
        } else if (waited != null) {
            bareFor = waited + seconds
            if (waited <= 2.1f && waited + seconds > 2.1f) return true
        } else {
            idle += seconds
            if (idle > 3.2f && hand == null) {
                hand = Hand(List(7) { Offset(if (it % 2 == 0) 0.12f else 0.88f, 0.14f + it * 0.12f) }, 0.24f, 1.5f)
                idle = 0f
            }
            if (share > 0.5f) {
                leave()
                bareFor = 0f
            }
        }
        return false
    }

    private fun move(seconds: Float, stays: Boolean) {
        val him = hand ?: return
        if (him.age >= him.long) return
        him.age += seconds
        val along = minOf(1f, him.age / him.long) * (him.points.size - 1)
        val leg = minOf(him.points.size - 2, along.toInt())
        val to = lerp(him.points[leg], him.points[leg + 1], along - leg)
        off(him.at, to, him.width)
        him.at = to
        if (!stays && him.age >= him.long) hand = null
    }

    private companion object {
        const val GRID = 32
        val SPOTS = listOf(
            Offset(0.2f, 0.24f), Offset(0.76f, 0.42f), Offset(0.36f, 0.7f), Offset(0.8f, 0.78f), Offset(0.2f, 0.5f), Offset(0.55f, 0.3f),
            Offset(0.72f, 0.6f), Offset(0.3f, 0.85f),
        )
    }
}
