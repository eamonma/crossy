// The message that a clue was dismissed, with Undo beside it (design/solve/ASKING.md A26). There is one, the app's
// (AskDismissals), and it is drawn once: by the app over whatever page is up, or in the clue list while that is up, since
// the list is a window of its own over the app.

package crossy.ui.asks

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import crossy.ui.copy.Copy
import crossy.ui.crews.UndoBar

/** What the reader is done with, for as long as the app is open. Null in a preview or a test of something else. */
val LocalAskDismissals = staticCompositionLocalOf<AskDismissals?> { null }

/** The message, wherever the app has it. Nothing while a window over the app does. */
@Composable
fun AskUndoBar(dismissals: AskDismissals, modifier: Modifier = Modifier) {
    if (!dismissals.isInWindow) Bar(dismissals, modifier)
}

/** The message in a window over the app, for as long as that is up. */
@Composable
internal fun AskUndoBarInWindow(modifier: Modifier = Modifier) {
    val dismissals = LocalAskDismissals.current ?: return
    DisposableEffect(dismissals) {
        dismissals.isInWindow = true
        onDispose { dismissals.isInWindow = false }
    }
    Bar(dismissals, modifier)
}

@Composable
private fun Bar(dismissals: AskDismissals, modifier: Modifier) {
    val standing = dismissals.standing ?: return
    key(standing) {
        UndoBar(standing.line, Copy.asking.dismiss.undo, dismissals::hold, onAway = dismissals::send, modifier, onUndo = dismissals::undo)
    }
}
