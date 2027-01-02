// Where a room's people stand once its puzzle is solved, all of it but what is drawn (PROTOCOL.md section 12d, "At a
// finish"): the crews are told of the finish and of its titles, so that an invitation that follows it is asked for more
// often and kept for this screen, and once the titles have been given the page has rows to offer. Who is offered what is
// FinishOfferModel's, and the rows are FinishOffer.kt's. RoomScreen makes one, for an account with crews, and gives its
// [rows] to the finished page.

package crossy.ui.crews

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import crossy.protocol.ClientPuzzle
import crossy.protocol.Participant
import crossy.ui.EndgameAfterRow

@Stable
internal class FinishStand(
    crews: CrewsModel,
    private val finish: () -> CrewFinishRoom,
    /** The finished room, once it is over and everybody in it has a name. */
    private val room: () -> FinishedRoom?,
    /** The titles play, or are still to come. */
    private val isPlaying: () -> Boolean,
) {
    private val model = FinishOfferModel(crews)

    /** The titles have been given here. Watching them again takes nothing back. */
    private var isGiven by mutableStateOf(false)

    /** What the page ends on: the puzzle that was solved, and the next one. */
    val rows: List<EndgameAfterRow> by derivedStateOf {
        val room = room()
        if (!isGiven || room == null) return@derivedStateOf emptyList()
        listOfNotNull(
            model.puzzleOffer(room)?.let { EndgameAfterRow(EndgameAfterRow.Kind.PUZZLE, model.puzzleAnswers) { FinishPuzzleRow(room, model, it) } },
            model.offer(room)?.let { EndgameAfterRow(EndgameAfterRow.Kind.NEXT, model.nextAnswers) { FinishNextRow(room, finish(), model, it) } },
        )
    }

    /** Something of the finish has changed: who was there, the titles, or the crews there are. */
    fun tell() {
        val room = room() ?: return
        if (!isPlaying()) isGiven = true
        model.crews.finish(CrewsFinish(room.gameId, model.crewId(room), room.completedAt, playing = !isGiven))
    }

    /** What the server knows of the room that the room does not. */
    suspend fun learn() {
        room()?.let { model.learn(it) }
    }

    fun enter() {
        model.hasLeft = false
    }

    /** What a press comes to from now on is said where the reader is. */
    fun leave() {
        model.hasLeft = true
    }
}

/** The finish of a room that [finish] knows of, once it [isOver], for as long as the room is on the screen. None for an
 *  account without crews. */
@Composable
internal fun rememberFinishStand(
    finish: CrewFinishRoom?, puzzle: ClientPuzzle, isOver: Boolean, completedAt: String?, people: List<Participant>, isPlaying: Boolean,
): FinishStand? {
    if (finish == null) return null
    val finished = remember(isOver, finish, completedAt, people) { if (isOver) finish.finished(completedAt, people, puzzle) else null }
    val how by rememberUpdatedState(finish)
    val room by rememberUpdatedState(finished)
    val playing by rememberUpdatedState(isPlaying)
    val stand = remember(puzzle, finish.crews) { FinishStand(finish.crews, finish = { how }, room = { room }, isPlaying = { playing }) }
    LaunchedEffect(stand, finished) { stand.learn() }
    LaunchedEffect(stand, finished, isPlaying, finish.crews.crews) { stand.tell() }
    DisposableEffect(stand) {
        stand.enter()
        onDispose(stand::leave)
    }
    return stand
}
