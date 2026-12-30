// The keyboard on its way from the letters to two keys and back (VoteLayer.kt). The twin of iOS KeysTurning.

package crossy.ui.vote

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.util.lerp
import crossy.ui.DeckKey
import crossy.ui.DeckLayout
import crossy.ui.GridGround
import crossy.ui.SolveLayout
import crossy.ui.fixedSp
import crossy.ui.keySurface
import crossy.ui.spanning
import crossy.ui.toColor
import kotlin.math.PI
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How far the keyboard has turned, and whether anybody is typing on it. */
@Stable
internal class KeyTurn(private val scope: CoroutineScope) {
    private val walk = Animatable(0f, visibilityThreshold = 0.001f)

    /** 0 letters, 1 two keys. Walked, so that a key typed in the middle turns it back from where it is. */
    val turned: Float get() = walk.value.coerceIn(0f, 1f)

    /** Past half way a finger is on the new keys and not on the letters. */
    val lettersTakeTouches by derivedStateOf { turned < 0.5f }

    /** Anything of the two keys is to be drawn, and they take a finger. */
    val isAway by derivedStateOf { turned > 0.001f }
    val isLive by derivedStateOf { turned > 0.92f }

    /** Nobody is typing, so the keyboard may turn. */
    var isRested by mutableStateOf(true)
        private set
    private var resting: Job? = null

    /** A letter's key, or one on a hardware keyboard. */
    fun press() {
        if (!lettersTakeTouches) return
        isRested = false
        resting?.cancel()
        resting = scope.launch {
            delay(REST_MS)
            isRested = true
        }
    }

    fun go(toKeys: Boolean, reduceMotion: Boolean) {
        val response = if (reduceMotion) 0.2 else if (toKeys) 0.5 else 0.4
        val stiffness = (2 * PI / response).let { it * it }.toFloat()
        scope.launch { walk.animateTo(if (toKeys) 1f else 0f, spring(1f, stiffness, 0.001f)) }
    }

    companion object {
        /** How long without a key is a rest. */
        const val REST_MS = 800L
    }
}

/** One of the letters' keys, and its piece of the key on its side, both in the deck's own dp. */
private class Piece(val from: Rect, val to: Rect, val letter: String?) {
    // A little over its own size at the end, so that no seam is left between two of them.
    fun at(go: Float): Rect {
        val left = lerp(from.left, to.left, go)
        val top = lerp(from.top, to.top, go)
        val over = go * go * 1.2f
        return Rect(left, top, left + lerp(from.width, to.width, go) + over, top + lerp(from.height, to.height, go) + over)
    }
}

private fun pieces(layout: SolveLayout, two: VoteKeysLayout): List<Pair<Rect, List<Piece>>> {
    val deck = layout.deck
    val rows = DeckLayout.LETTER_ROWS.indices.map { row ->
        var x = if (row == 1) (deck.width - DeckLayout.rowWidth(1, deck.width)) / 2 else 0f
        val y = layout.letterRows[row].top - deck.top
        DeckLayout.keys(row).map { key ->
            val width = if (key is DeckKey.Letter) DeckLayout.keyWidth(deck.width) else DeckLayout.specialKeyWidth(deck.width)
            (Rect(x, y, x + width, y + layout.metrics.keyHeight) to (key as? DeckKey.Letter)?.character?.toString()).also { x += width + DeckLayout.KEY_SPACING }
        }
    }
    val bar = layout.directionBar
    val halves = listOf(bar.copy(right = bar.center.x), bar.copy(left = bar.center.x))
    val verbs = (listOf(layout.reactionKey, layout.previousKey) + halves + listOf(layout.nextKey, layout.pencilKey)).map { it.translate(-deck.left, -deck.top) to null }
    return listOf(two.keep to true, two.check to false).map { (key, isLeft) ->
        key to (rows + listOf(verbs)).flatMapIndexed { row, keys ->
            val mine = keys.filter { (it.first.center.x < deck.width / 2 - 0.5f) == isLeft }
            val width = key.width / maxOf(1, mine.size)
            mine.mapIndexed { i, (from, letter) ->
                val left = key.left + i * width
                val top = key.top + row * key.height / 4
                Piece(from, Rect(left, top, left + width, top + key.height / 4), letter)
            }
        }
    }
}

/** The letters' keys on their way to being two: each goes to its own piece of the key on its side, where the pieces meet
 *  and are one. Drawn in one pass, for whatever frame the walk is at. */
@Composable
internal fun KeysTurning(turn: KeyTurn, layout: SolveLayout, two: VoteKeysLayout, ground: GridGround) {
    val sides = remember(layout, two.keep, two.check) { pieces(layout, two) }
    val measurer = rememberTextMeasurer(cacheSize = 30)
    val style = TextStyle(fontSize = fixedSp(21f), fontWeight = FontWeight(ground.glyphWeight))
    val letters = remember(sides, style) { sides.flatMap { it.second }.mapNotNull { it.letter }.associateWith { measurer.measure(it, style) } }
    val fill = keySurface(ground)
    val ink = ground.tokens.ink.toColor()
    Canvas(
        Modifier.fillMaxSize().graphicsLayer {
            val p = turn.turned
            // Whole until the two keys are there to take their place.
            alpha = if (p <= 0.001f || p >= 0.999f) 0f else minOf(1f, p / 0.04f) * minOf(1f, (1 - p) / 0.06f)
        },
    ) {
        val p = turn.turned
        if (p <= 0.001f || p >= 0.999f) return@Canvas
        val go = p * p * (3 - 2 * p)
        fun DrawScope.side(pieces: List<Piece>) {
            for (one in pieces) {
                val at = one.at(go).px(density)
                drawRoundRect(fill, at.topLeft, at.size, CornerRadius(DeckLayout.KEY_CORNER_RADIUS * (1 - go) * density))
                val letter = one.letter?.takeIf { p < 0.45f }?.let(letters::getValue) ?: continue
                drawText(letter, ink.copy(alpha = 1 - p / 0.45f), at.center - Offset(letter.size.width / 2f, letter.size.height / 2f))
            }
        }
        for ((key, pieces) in sides) {
            if (go <= 0.5f) {
                side(pieces)
                continue
            }
            // They become one thing with the key's own corners, and the socket opens in it.
            val near = (go - 0.5f) * 2
            val outline = if (near > 0.96f) key else pieces.map { it.at(go) }.reduce(Rect::spanning)
            val hole = two.socket.deflated(two.socket.width / 2 * (1 - near), two.socket.height / 2 * (1 - near))
            clipPath(voteKeyPath(outline.px(density), hole.px(density), (10 + (VoteKeysLayout.CORNER - 10) * near) * density)) { side(pieces) }
        }
    }
}

internal fun Rect.px(density: Float) = Rect(left * density, top * density, right * density, bottom * density)

private fun Rect.deflated(dx: Float, dy: Float) = Rect(left + dx, top + dy, right - dx, bottom - dy)

/** The real keys, as the turn has them: they go once the drawn ones are over them, so that nothing dims between. Until
 *  half way they are there to be hit, and a letter hit then turns the keyboard back. */
internal fun Modifier.lettersAway(turn: KeyTurn, reduceMotion: Boolean): Modifier = this
    .graphicsLayer {
        val p = turn.turned
        alpha = if (!turn.lettersTakeTouches) 0f else if (reduceMotion) 1 - p else 1 - ((p - 0.04f) / 0.08f).coerceIn(0f, 1f)
    }
    .then(if (turn.lettersTakeTouches) Modifier else Modifier.clearAndSetSemantics {})
