package crossy.ui

import android.graphics.Rect
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionOnScreen
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import kotlinx.coroutines.delay

/** Whether TalkBack or another screen reader that is touched is on. */
@Composable
internal fun rememberTouchExploration(): Boolean {
    val context = LocalContext.current
    val access = context.getSystemService(AccessibilityManager::class.java)
    val spoken by produceState(access?.isTouchExplorationEnabled == true, access) {
        if (access == null) return@produceState
        val listener = AccessibilityManager.TouchExplorationStateChangeListener { value = it }
        access.addTouchExplorationStateChangeListener(listener)
        awaitDispose { access.removeTouchExplorationStateChangeListener(listener) }
    }
    return spoken
}

/** Tells [onChange] whether a screen reader's own focus is in here, which Compose says nothing of: the window is asked,
 *  a few times a second and only while [asks] and a screen reader is on. */
@Composable
internal fun Modifier.readerWithin(asks: Boolean, onChange: (Boolean) -> Unit): Modifier {
    val view = LocalView.current
    val change by rememberUpdatedState(onChange)
    var place: LayoutCoordinates? by remember { mutableStateOf(null) }
    val isRead = rememberTouchExploration()
    LaunchedEffect(asks, isRead) {
        var was = false
        while (asks && isRead) {
            val focus = view.readerFocus()
            val now = focus != null && place?.takeIf { it.isAttached }?.let { focus in it } == true
            if (now != was) change(now)
            was = now
            delay(READER_ASKED_EVERY_MS)
        }
    }
    return onPlaced { place = it }
}

private const val READER_ASKED_EVERY_MS = 200L

/** The middle of what a screen reader is on in this window. */
private fun View.readerFocus(): Offset? {
    val on = accessibilityNodeProvider?.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY) ?: return null
    val bounds = Rect().also(on::getBoundsInScreen)
    return Offset(bounds.exactCenterX(), bounds.exactCenterY())
}

private operator fun LayoutCoordinates.contains(point: Offset): Boolean {
    val at = positionOnScreen()
    return point.x >= at.x && point.y >= at.y && point.x < at.x + size.width && point.y < at.y + size.height
}
