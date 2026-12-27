package crossy.ui

import android.view.accessibility.AccessibilityManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext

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
