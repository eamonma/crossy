// A finger on a message (apps/ios/DESIGN.md section 4): down stops its time and its motion, and up lets go at the
// finger's own speed. Thrown to a side it is put away, and what it could undo is done. It can be caught again at any
// moment, as it comes back and as it goes.

package crossy.ui.inplace

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.sign
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

/** How far a message is from where it stands, across the screen, in pixels. */
@Stable
internal class MessageGlide(private val scope: CoroutineScope) {
    private val at = Animatable(0f)
    val far: Float get() = at.value

    fun grab() {
        scope.launch(start = CoroutineStart.UNDISPATCHED) { at.stop() }
    }

    fun drag(by: Float) {
        scope.launch(start = CoroutineStart.UNDISPATCHED) { at.snapTo(at.value + by) }
    }

    /** Back to its place, or off to the side it was thrown to: [onGone] once it is away. */
    fun release(speed: Float, width: Float, isFar: Float, onGoing: (goes: Boolean) -> Unit, onGone: () -> Unit) {
        val goes = at.value + speed * THROW_SECONDS
        val leaves = abs(goes) > isFar
        onGoing(leaves)
        scope.launch {
            if (!leaves) {
                at.animateTo(0f, spring(1f, 438.6f), initialVelocity = speed)
            } else {
                at.animateTo(sign(goes) * width * 1.2f, spring(1f, 247f, visibilityThreshold = width * 0.15f), initialVelocity = speed)
                onGone()
            }
        }
    }

    companion object {
        /** Where a throw would come to rest. */
        private const val THROW_SECONDS = 0.16f

        /** Further than this a message is on its way out. */
        val FAR = 120.dp
    }
}

/** A message a finger can hold and put away. [onMoved]: how far from its place it is and is going, in pixels. [onPress]:
 *  a press on it that no button of its own took. */
@Composable
internal fun HeldMessage(
    places: Places, place: Place, said: PlaceMessage, modifier: Modifier = Modifier, onMoved: (Float) -> Unit = {}, onPress: () -> Unit = {}, content: @Composable BoxScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    val glide = remember(said.id) { MessageGlide(scope) }
    val moved by rememberUpdatedState(onMoved)
    val pressed by rememberUpdatedState(onPress)
    // Undo pressed on the way, or a newer message, has its own end.
    fun over() {
        if (places.said[place]?.id == said.id) places.finish(place)
    }
    DisposableEffect(place, said.id) { onDispose { places.hold(place, false, Places.Hold.FINGER) } }
    Box(
        Modifier
            .graphicsLayer {
                translationX = glide.far
                alpha = 1f - (abs(glide.far) / 300.dp.toPx()).coerceAtMost(0.8f)
            }
            .semantics { dismiss { over(); true } }
            .pointerInput(said.id) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    glide.grab()
                    places.hold(place, true, Places.Hold.FINGER)
                    val speed = VelocityTracker().apply { addPosition(down.uptimeMillis, down.position) }
                    val start = awaitHorizontalTouchSlopOrCancellation(down.id) { change, past ->
                        change.consume()
                        glide.drag(past)
                    }
                    var isLifted = start == null
                    if (start != null) {
                        isLifted = horizontalDrag(start.id) { change ->
                            speed.addPosition(change.uptimeMillis, change.position)
                            glide.drag(change.positionChange().x)
                            moved(glide.far)
                            change.consume()
                        }
                    } else {
                        // A press, or somebody else's drag: the time stands until every finger has gone.
                        while (currentEvent.changes.any { it.pressed }) awaitPointerEvent(PointerEventPass.Final)
                        if (currentEvent.changes.none { it.isConsumed }) pressed()
                    }
                    glide.release(
                        if (start != null && isLifted) speed.calculateVelocity().x else 0f, size.width.toFloat(), MessageGlide.FAR.toPx(),
                        onGoing = { leaves ->
                            if (!leaves) {
                                moved(0f)
                                places.hold(place, false, Places.Hold.FINGER)
                            } else {
                                moved(Float.MAX_VALUE)
                            }
                        },
                        onGone = ::over,
                    )
                }
            }
            .then(modifier),
        content = content,
    )
}
