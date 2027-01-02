// What is drawn of being asked while the room is open (RoomAsking.kt): the line that says so, in the room's own bar, where
// a call's line goes before it (design/solve/ASKING.md A14). What is left of it once its reader goes on is small at the
// clue bar's end (AskLineSmall.kt).

package crossy.ui.asks

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.Dp
import crossy.ui.FlareClock
import crossy.ui.FlareWords
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.copy.Copy

/** [height]: the room bar's. */
@Composable
internal fun AskLayer(asking: RoomAsking, height: Dp, ground: GridGround, avatars: RosterAvatars, reduceMotion: Boolean, modifier: Modifier = Modifier) {
    val now = asking.line
    // Drawn until it has faded.
    val last = remember(asking) { arrayOfNulls<AskLine.Showing>(1) }
    now?.let { last[0] = it }
    AnimatedVisibility(
        now != null,
        // Read after the clue slot and before the keys, as a call's line is.
        modifier.semantics {
            isTraversalGroup = true
            traversalIndex = 1f
        },
        enter = fadeIn(tween((FlareClock.fadeIn(reduceMotion) * 1000).toInt())),
        exit = fadeOut(tween(120)),
    ) {
        val asked = now ?: last[0] ?: return@AnimatedVisibility
        val action = asking.lineAction
        AskLineView(
            asked, action, backTo = (action as? AskLine.Action.Back)?.let { FlareWords.back(asking.clueBy(it.to) ?: asked.clue) }, height, ground, avatars,
            onPress = asking::press, onDismiss = { asking.dismiss(asked.clue) },
        )
    }
}

/** The menu of the clue the reader is on, by name, for a screen reader: on the board and on the clue bar (A5). */
internal fun RoomAsking.namedActions(): List<CustomAccessibilityAction> {
    val clue = here?.takeIf { isOffered } ?: return emptyList()
    return listOf(CustomAccessibilityAction(Copy.asking.menu.ask(label = clue.label)) { openMenu(clue); true })
}
