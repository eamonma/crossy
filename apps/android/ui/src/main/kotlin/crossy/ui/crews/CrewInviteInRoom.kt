// Inviting a crew, in the room it is done from: who has a seat and whether the puzzle is over come from the room's store,
// and a press that waits for its Undo is sent as the app goes out of sight or the room is left.

package crossy.ui.crews

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.compose.LifecycleStartEffect
import crossy.protocol.ClientPuzzle
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.store.GameStore
import crossy.store.SyncState
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/** What the share sheet invites a crew by, for as long as the room is open, so a press goes on with the sheet closed.
 *  Null for a room with no game behind it. [isOut]: the reader was removed. [say] is the room's one line, for what came of
 *  a press once the sheet has gone. */
@Composable
fun rememberCrewInvite(finish: CrewFinishRoom?, store: GameStore, puzzle: ClientPuzzle, isOut: () -> Boolean, say: (String) -> Unit): CrewInviteModel? {
    if (finish == null) return null
    val scope = rememberCoroutineScope()
    val out by rememberUpdatedState(isOut)
    val line by rememberUpdatedState(say)
    // Nobody until the room has said who is in it, when no crew is offered. A narrow flow, so a letter redraws nothing.
    val seats by remember(store) {
        store.render.map { if (it.sync == SyncState.CONNECTING) emptyList() else it.participants }.distinctUntilChanged()
    }.collectAsState(initial = emptyList<Participant>())
    val isOver by remember(store) { store.render.map { it.status != GameStatus.ONGOING }.distinctUntilChanged() }.collectAsState(initial = false)
    val model = remember(finish, store) {
        // The store is asked itself as well, since a solve can land before this is drawn again.
        finish.inviting(puzzle, scope, { seats }, isOver = { isOver || store.render.value.status != GameStatus.ONGOING || out() }) { line(it) }
    }
    LaunchedEffect(model, isOver) { if (isOver) model.over() }
    LifecycleStartEffect(model) {
        model.inFront(true)
        onStopOrDispose { model.inFront(false) }
    }
    // After the one above, so that this goes first and the page that follows says what came of it.
    DisposableEffect(model) { onDispose { model.left() } }
    return model
}
