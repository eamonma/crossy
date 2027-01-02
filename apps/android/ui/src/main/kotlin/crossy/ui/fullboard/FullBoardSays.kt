// A full board that is wrong, as somebody solving is told of it (design/check-vote/UX.md U12): one line in the clue bar with
// Check puzzle on it, until the first letter or move, and then small at the bar's end. FullBoard says when, and the bar
// how it makes way for the clue (inplace/ClueBarSays.kt). The twin of iOS FullBoardSays.

package crossy.ui.fullboard

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import crossy.protocol.Role
import crossy.store.GameStore
import crossy.store.RenderModel
import crossy.ui.GridGround
import crossy.ui.RoomNoticeModel
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.vote.CheckConfirmation
import crossy.ui.vote.RoomVote

@Stable
internal class FullBoardWords(private val notices: RoomNoticeModel) {
    /** Somebody alone is asked whether to check. */
    var isConfirming by mutableStateOf(false)
    private var now = FullBoard.QUIET
    private val place = Place.FullBoard(notices.gameId)

    /** The room is as it reads here. Null for whoever only watches, who is not told. [onCheck] is the press on the button,
     *  which takes the words with it: held where there is somebody to ask. */
    fun read(reading: FullBoardReading?, isAlone: Boolean = true, onCheck: () -> Unit = {}) {
        val was = now
        now = reading?.let(was::reading) ?: FullBoard.QUIET
        if ((now == FullBoard.SAYS) == (was == FullBoard.SAYS)) return notices.places.isHeld(place, !isAlone)
        if (now != FullBoard.SAYS) return notices.places.withdraw(place)
        notices.places.offer(Copy.check.full.notRight, way = Copy.check.action, at = place, isHeld = !isAlone, gone = { now = FullBoard.OVER }) {
            now = FullBoard.OVER
            onCheck()
        }
    }
}

/** The words, in the room that [vote] is asked in. [squares]: how many take a letter. */
@Composable
internal fun FullBoardSays(store: GameStore, squares: Int, notices: RoomNoticeModel, vote: RoomVote, ground: GridGround) {
    val words = remember(store, notices) { FullBoardWords(notices) }
    LaunchedEffect(words, squares, vote) {
        store.render.collect { room ->
            words.read(if (room.isWatching) null else FullBoardReading.of(room, squares), room.isSoloRoom) {
                if (store.render.value.isSoloRoom) words.isConfirming = true else vote.propose()
            }
        }
    }
    DisposableEffect(words) { onDispose { words.read(null) } }
    if (words.isConfirming) CheckConfirmation(ground, onDismiss = { words.isConfirming = false }, onCheck = vote::propose)
}

private val RenderModel.isWatching: Boolean get() = participants.any { it.userId == selfUserId && it.role == Role.SPECTATOR }
