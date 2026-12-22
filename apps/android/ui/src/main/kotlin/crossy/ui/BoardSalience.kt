// The board's salience kept on the clock (Salience.kt; design/solve/SALIENCE.md Y2, Y12 to Y16). The
// caller gives the board as it stands; this returns what the board paints. It asks for nothing but the
// facts, so a small made-up board can run on it with no room behind it.

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import kotlinx.coroutines.delay
import kotlin.math.max
import kotlin.math.roundToLong

/**
 * What the board paints: the squares that stay forward, null at rest, and how far back the board is.
 * Read [level] inside draw and layer blocks only, so a leg redraws the board and never recomposes it.
 */
@Stable
class BoardSalience(val forward: Salience?, private val levelNow: () -> Float) {
    val level: Float get() = if (forward == null) 0f else levelNow()

    /** The sticker layer's strength: it steps back as one (Y6). */
    val stickers: Float get() = forward?.layerStrength(level) ?: 1f

    companion object {
        /** A board that makes room for nothing. */
        val REST = BoardSalience(null) { 0f }
    }
}

@Composable
fun rememberBoardSalience(
    facts: SalienceFacts,
    reduceMotion: Boolean,
    /** A clock in seconds; a test passes its own. */
    clock: () -> Double = ::reactionNow,
): BoardSalience {
    val clockNow by rememberUpdatedState(clock)
    var told by remember { mutableStateOf(SalienceClock()) }
    var stage by remember { mutableStateOf(SalienceStage.FORWARD) }
    val level = remember { mutableFloatStateOf(0f) }
    // Told only when the answer changes, so a cursor move inside a clue, or between two that name
    // nothing, costs the board what it always did.
    LaunchedEffect(facts.applies, facts.wants, reduceMotion) {
        fun now(): Long = (clockNow() * 1000).roundToLong()
        fun sample(at: Long) {
            told = told.settled(at)
            stage = told.stage(at, reduceMotion)
            level.floatValue = told.level(at, reduceMotion)
        }
        told = told.told(facts.applies, facts.wants, now())
        while (true) {
            val at = now()
            sample(at)
            val next = told.nextChange(at, reduceMotion) ?: break
            if (stage == SalienceStage.STEPPING || stage == SalienceStage.RETURNING) withFrameNanos { sample(now()) }
            else delay(max(1, next - at))
        }
    }
    // The entries last linked, which stay forward while the board waits (Y14).
    val last = remember { LastLinked() }
    SideEffect { if (facts.linked.isNotEmpty()) last.squares = facts.linked }

    if (stage == SalienceStage.FORWARD) return BoardSalience.REST
    return remember(facts) { facts.decide(leaving = if (facts.wants) null else last.squares) }
        .let { forward -> remember(forward) { if (forward == null) BoardSalience.REST else BoardSalience(forward) { level.floatValue } } }
}

/** Not state: read only by the composition after the one that wrote it. */
private class LastLinked {
    var squares: Set<Int> = emptySet()
}
