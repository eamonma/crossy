package crossy.studio.ui

import androidx.activity.compose.BackHandler
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.TextUnit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import crossy.ui.GridGround

/** The Studio: the list of puzzles, and the one that is open over it. `home` outlives this screen. */
@Composable
fun StudioScreen(home: StudioHome, ground: GridGround, onLeave: () -> Unit) {
    val paint = remember(ground) { StudioPaint(ground) }
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    LifecycleEventEffect(Lifecycle.Event.ON_START) { home.isInFront(true) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { home.isInFront(false) }
    var isInDeleted by rememberSaveable { mutableStateOf(false) }
    fun back() {
        if (isInDeleted) isInDeleted = false
        else if (open == null) onLeave()
        else {
            open = null
            home.close()
        }
    }
    BackHandler(onBack = ::back)
    val id = open
    // Each size of text here has its own line, and not the one of Material's body text.
    val words = LocalTextStyle.current.copy(lineHeight = TextUnit.Unspecified, letterSpacing = TextUnit.Unspecified)
    CompositionLocalProvider(LocalTextStyle provides words) {
        when {
            id != null -> PuzzlePage(home, id, paint, ::back)
            isInDeleted -> RecentlyDeleted(home, paint, ::back)
            else -> PuzzleList(home, paint, { open = it }, { isInDeleted = true }, ::back)
        }
    }
}
