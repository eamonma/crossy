package crossy.studio.ui

import androidx.activity.compose.BackHandler
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.TextUnit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import crossy.ui.GridGround

/** Where the Studio leads in the app. */
class StudioWays(
    val onLeave: () -> Unit,
    /** The account does not take this phone's sign-in. */
    val onSignIn: () -> Unit,
    /** To a room on what was published, and back here after. */
    val onRoom: (gameId: String) -> Unit,
    /** The system's share sheet, with the link this code is the end of. */
    val onShare: (code: String) -> Unit,
    /** The puzzle that is on screen now, to come back to. Null: the list is. */
    val onPuzzle: (id: String?) -> Unit = {},
)

/** The Studio: the list of puzzles, and the one that is open over it. `home` outlives this screen. `at`: the puzzle to begin on. */
@Composable
fun StudioScreen(home: StudioHome, ground: GridGround, ways: StudioWays, at: String? = null) {
    val paint = remember(ground) { StudioPaint(ground) }
    var open by rememberSaveable { mutableStateOf(at) }
    LifecycleEventEffect(Lifecycle.Event.ON_START) { home.isInFront(true) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { home.isInFront(false) }
    var isInDeleted by rememberSaveable { mutableStateOf(false) }
    fun back() {
        if (isInDeleted) isInDeleted = false
        else if (open == null) ways.onLeave()
        else {
            open = null
            home.close()
        }
    }
    BackHandler(onBack = ::back)
    val id = open
    LaunchedEffect(id) { ways.onPuzzle(id) }
    // Each size of text here has its own line, and not the one of Material's body text.
    val words = LocalTextStyle.current.copy(lineHeight = TextUnit.Unspecified, letterSpacing = TextUnit.Unspecified)
    CompositionLocalProvider(LocalTextStyle provides words) {
        when {
            id != null -> PuzzlePage(home, id, paint, onPuzzle = { open = it }, ways.onSignIn, RoomWays({ ways.onRoom(it.gameId) }, { ways.onShare(it.code) }), ::back)
            isInDeleted -> RecentlyDeleted(home, paint, ::back)
            else -> PuzzleList(home, paint, { open = it }, { isInDeleted = true }, ways.onSignIn, ::back)
        }
    }
}
