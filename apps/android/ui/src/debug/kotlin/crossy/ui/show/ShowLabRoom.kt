// The app's own room over a sample puzzle that ends with a show (debug builds only), with nothing behind it but a stand-in
// for the server: it says that the puzzle is solved once the last letter is right.

package crossy.ui.show

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.RoomScreen
import crossy.ui.currentGround
import crossy.ui.pictures.RoomDressing
import crossy.ui.toColor
import java.time.Instant
import kotlinx.coroutines.flow.first

enum class ShowLabRoomKind { ONE_LETTER_TO_GO, SOLVED_BEFORE }

@Composable
internal fun ShowLabRoom(sample: ShowSample, kind: ShowLabRoomKind, screens: Int) {
    // Where the cursor begins.
    val last = remember(sample) { sample.letters.keys.min() }
    val store = remember(sample, kind) { GameStore().apply { receive(welcome(sample, last.takeIf { kind == ShowLabRoomKind.ONE_LETTER_TO_GO }, screens)) } }
    LaunchedEffect(store) {
        if (kind == ShowLabRoomKind.SOLVED_BEFORE) return@LaunchedEffect
        val letter = sample.letters.getValue(last)
        val typed = store.render.first { it.renderValue(last) == letter }.overlay.last { it.cell == last }
        val now = Instant.now().toString()
        store.receive(ServerMessage.CellSet(CellSetMessage(2, last, letter, YOU, typed.commandId, now)))
        store.receive(ServerMessage.GameCompleted(GameCompletedMessage(3, now, Stats(754, sample.letters.size, 1, 0))))
    }
    val dressing = remember(sample) { RoomDressing(readPicture = { null }, askEnding = { sample.ending }) }
    Box(Modifier.fillMaxSize().background(currentGround().tokens.canvas.toColor()).safeDrawingPadding()) {
        RoomScreen(store = store, puzzle = sample.puzzle, roomName = sample.title, dressing = dressing)
    }
}

/** [open] is the one square with no letter yet, or null for a puzzle that was solved an hour ago. */
private fun welcome(sample: ShowSample, open: Int?, screens: Int): ServerMessage {
    val began = Instant.now().minusSeconds(3_600)
    val board = Board(
        seq = 1, status = if (open == null) GameStatus.COMPLETED else GameStatus.ONGOING, firstFillAt = began.toString(),
        completedAt = began.plusSeconds(754).toString().takeIf { open == null }, abandonedAt = null,
        cells = List(sample.puzzle.rows * sample.puzzle.cols) { i -> sample.letters[i]?.takeIf { i != open }?.let { Cell(it, YOU) } ?: Cell(null, null) },
        checkedWrongCells = emptyList(), checkCount = 0, participants = listOf(Participant(YOU, "You", "#6F66D4", Role.SOLVER, connected = true)),
        cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
    )
    return ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(YOU, Role.SOLVER), board))
}

private const val YOU = "you"
