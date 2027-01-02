// What a handwritten square was read as. A press on one says it: the letter in the board's type, over the square or
// under it where there is no room, for a few seconds or until the same press again. It is the sighted person's alone:
// the board already tells TalkBack the letter of the square the cursor is on.

package crossy.ui.hands

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.RebusLensPlacement
import crossy.ui.toColor
import kotlin.math.roundToInt

/** The square somebody asked about, and the hand that was in it then. */
internal data class HandAsked(val cell: Int, val text: String) {
    /** What to say: nothing once the square holds something else. */
    fun reading(hands: Map<Int, BoardHand>, values: Map<Int, String>): String? = values[cell].takeIf { hands[cell]?.text == text }

    companion object {
        const val STANDS_MS = 4_000L

        /** After a press on [cell]. Pressed again it goes, and so it does for a square with no hand in it. */
        fun after(asked: HandAsked?, cell: Int, hands: Map<Int, BoardHand>): HandAsked? =
            hands[cell]?.let { HandAsked(cell, it.text) }.takeIf { it != asked }
    }
}

/** A letter to say, beside its square. */
internal data class HandReading(val cell: Int, val letter: String)

/** Over the board, sized to its canvas. [camera] is the board's, null at rest. */
@Composable
internal fun HandReadingLayer(reading: HandReading?, geometry: GridGeometry, camera: GridCamera?, ground: GridGround, modifier: Modifier = Modifier) {
    AnimatedContent(
        reading, modifier,
        transitionSpec = { fadeIn(tween(FADE_MS)) togetherWith fadeOut(tween(FADE_MS)) },
        label = "",
    ) { shown ->
        BoxWithConstraints(Modifier.fillMaxSize()) {
            if (shown == null) return@BoxWithConstraints
            val (w, h) = maxWidth.value to maxHeight.value
            val cam = (camera ?: GridCamera.initial(w, h, geometry.rows, geometry.cols)).clamped(w, h, geometry.rows, geometry.cols)
            Layout({ ReadLetter(shown.letter, ground) }, Modifier.fillMaxSize()) { (letter), constraints ->
                val card = letter.measure(Constraints())
                val side = GridModule.UNIT * cam.scale
                // Over or under its square whichever way the word goes, as on an iPhone.
                val at = RebusLensPlacement.place(
                    squareLeft = (cam.offsetX + shown.cell % geometry.cols * side) * density,
                    squareTop = (cam.offsetY + shown.cell / geometry.cols * side) * density,
                    squareSize = side * density, lensWidth = card.width.toFloat(), lensHeight = card.height.toFloat(),
                    viewWidth = constraints.maxWidth.toFloat(), viewHeight = constraints.maxHeight.toFloat(),
                    isAcross = true, gap = GAP_DP * density,
                )
                layout(constraints.maxWidth, constraints.maxHeight) { card.place(at.x.roundToInt(), at.y.roundToInt()) }
            }
        }
    }
}

@Composable
private fun ReadLetter(letter: String, ground: GridGround) {
    val shape = RoundedCornerShape(14.dp)
    Box(
        Modifier.clearAndSetSemantics { testTag = HAND_READING_TAG }.shadow(6.dp, shape).background(ground.board.cell.toColor(), shape).padding(4.dp)
            .background(ground.tokens.ink.toColor(), RoundedCornerShape(10.dp)).sizeIn(minWidth = 44.dp, minHeight = 44.dp).padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(letter, color = ground.board.cell.toColor(), fontSize = 22.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

internal const val HAND_READING_TAG = "handReading"

private const val FADE_MS = 140
private const val GAP_DP = 8f
