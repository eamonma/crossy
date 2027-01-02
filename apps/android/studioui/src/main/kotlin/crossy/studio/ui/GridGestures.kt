package crossy.studio.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerInputScope

/** A grid's place under the fingers: which square is at a point, and how two fingers move it. */
internal interface GridPlace {
    /** Null beside the grid. */
    fun square(at: Offset): Int?

    /** For a finger that slid off the edge. */
    fun nearest(at: Offset): Int
    fun moved(zoom: Float, from: Offset, to: Offset)
}

/** One finger is the maker's hand where there is something for a hand to do, and moves the grid where not. Two always move it. */
internal suspend fun PointerInputScope.gridGestures(place: GridPlace, hands: GridHands, onHold: () -> Unit) = awaitEachGesture {
    val down = awaitFirstDown()
    val slop = viewConfiguration.touchSlop
    val holdsAt = down.uptimeMillis + viewConfiguration.longPressTimeoutMillis
    var finger = Finger.STILL
    var latest = down.uptimeMillis
    while (true) {
        val event = if (finger != Finger.STILL) awaitPointerEvent() else withTimeoutOrNull((holdsAt - latest).coerceAtLeast(1)) { awaitPointerEvent() }
        if (event == null) {
            val isHeld = place.square(down.position)?.let(hands::hold) == true
            if (isHeld) onHold()
            finger = if (isHeld) Finger.HAND else Finger.WAITING
            continue
        }
        val changes = event.changes
        latest = changes.maxOf { it.uptimeMillis }
        val pressed = changes.filter { it.pressed }
        if (pressed.size > 1 && finger != Finger.PINCH) {
            if (finger == Finger.HAND) hands.cancel()
            finger = Finger.PINCH
        }
        val at = (pressed.firstOrNull() ?: changes.first()).position
        if ((finger == Finger.STILL || finger == Finger.WAITING) && (at - down.position).getDistance() > slop) {
            finger = if (hands.begin(place.nearest(down.position))) Finger.HAND else Finger.PAN
        }
        when (finger) {
            Finger.HAND -> hands.move(place.nearest(at))
            Finger.PAN, Finger.PINCH -> move(place, event)
            Finger.STILL, Finger.WAITING -> Unit
        }
        changes.forEach { it.consume() }
        if (pressed.isNotEmpty()) continue
        if (finger == Finger.HAND) hands.end()
        else if (finger == Finger.STILL || finger == Finger.WAITING) place.square(down.position)?.let(hands::tap)
        return@awaitEachGesture
    }
}

private enum class Finger {
    STILL,

    /** Still, for longer than a hold, and nothing came of it. */
    WAITING,
    HAND, PAN, PINCH,
}

private fun move(place: GridPlace, event: PointerEvent) {
    val middle = event.calculateCentroid(useCurrent = false)
    if (middle != Offset.Unspecified) place.moved(event.calculateZoom(), middle, middle + event.calculatePan())
}
