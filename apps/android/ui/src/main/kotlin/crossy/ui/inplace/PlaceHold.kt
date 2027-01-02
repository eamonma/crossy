// The button beside a message that asks other people: held, with the room's facts' own fill and time (design/check-vote/
// UX.md U3), and Hold small under its words, so that a short press is not met with nothing. The twin of iOS
// HoldToProposeButton in a line of words.

package crossy.ui.inplace

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.PointerEventTimeoutCancellationException
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import crossy.ui.AnalysisPalette
import crossy.ui.GridGround
import crossy.ui.SLOT_CORNER_RADIUS
import crossy.ui.copy.Copy
import crossy.ui.toColor
import crossy.ui.vote.CHECK_HOLD_MS
import crossy.ui.vote.checkHoldFraction

@Composable
internal fun PlaceHold(places: Places, place: Place, said: PlaceMessage, style: TextStyle, cue: TextStyle, ground: GridGround, modifier: Modifier = Modifier) {
    val way = said.way ?: return
    val press by rememberUpdatedState { places.press(place) }
    var isDown by remember { mutableStateOf(false) }
    var fill by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(isDown) {
        fill = 0f
        if (!isDown) return@LaunchedEffect
        val from = withFrameMillis { it }
        while (true) withFrameMillis { fill = checkHoldFraction(it - from) }
    }
    val ink = ground.tokens.ink.toColor()
    val gold = AnalysisPalette.gold(ground).toColor()
    val shape = RoundedCornerShape(SLOT_CORNER_RADIUS.dp - 5.dp)
    Column(
        modifier.fillMaxHeight().clip(shape)
            .background(ink.copy(alpha = 0.08f))
            .drawBehind { drawRect(gold.copy(alpha = 0.28f), size = Size(size.width * fill, size.height)) }
            .border(1.5.dp, gold.copy(alpha = if (isDown) 0.9f else 0.35f), shape)
            .standsWhileFocused(places, place)
            .pointerInput(said.id) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    isDown = true
                    try {
                        // A finger that goes on to move the message lets the button go. The lift is this button's, and not
                        // a press on the words.
                        withTimeout(CHECK_HOLD_MS) { waitForUpOrCancellation() }?.consume()
                    } catch (_: PointerEventTimeoutCancellationException) {
                        press()
                    } finally {
                        isDown = false
                    }
                }
            }
            // TalkBack cannot hold for a time, so its one press asks.
            .clearAndSetSemantics {
                role = Role.Button
                contentDescription = way
                onClick(label = Copy.check.propose) { press(); true }
            }
            .padding(horizontal = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Text(way, color = ink, style = style, maxLines = 1, softWrap = false)
        Text(Copy.check.hold.cue, color = ink.copy(alpha = 0.65f), style = cue, maxLines = 1, softWrap = false)
    }
}
