// A long press on a puzzle in the library: who to play it with, on the spot, and one press starts the game with no
// sheet. The same choices as New game's. For TalkBack the card has the long press by name. The twin of iOS
// PlayWithMenu.

package crossy.ui.crews

import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.PuzzleSummary
import crossy.ui.copy.Copy
import crossy.ui.currentGround

/** Who the account can start a puzzle with from its card, and how. */
class PlayWith(private val crews: CrewsModel, private val next: NextGame?, val onStart: (PuzzleSummary, NewGameModel.Whom) -> Unit) {
    /** There is somebody to choose besides anyone with the link. */
    internal val isOffered: Boolean get() = crews.hasChoice(next)

    internal fun choices(puzzle: PuzzleSummary): List<NewGameModel.Choice> = NewGameModel(puzzle.puzzleId, crews, next).choices
}

/** [card] is the puzzle's, and takes the press. */
@Composable
internal fun PlayWithMenu(puzzle: PuzzleSummary, play: PlayWith?, isStarting: Boolean, card: @Composable (Modifier) -> Unit) {
    if (play == null || !play.isOffered || isStarting) return card(Modifier)
    var isOpen by remember { mutableStateOf(false) }
    val haptics = LocalHapticFeedback.current
    fun open() {
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        isOpen = true
    }
    fun start(whom: NewGameModel.Whom) {
        isOpen = false
        play.onStart(puzzle, whom)
    }
    Box {
        card(
            Modifier.pointerInput(puzzle.puzzleId) { detectTapGestures(onLongPress = { open() }) }
                .semantics(mergeDescendants = true) { onLongClick(Copy.crews.newGame.with) { open(); true } },
        )
        DropdownMenu(isOpen, onDismissRequest = { isOpen = false }) {
            val quiet = CrewColors.quiet(currentGround())
            Text(
                Copy.crews.newGame.with, fontSize = 13.sp, lineHeight = 17.sp, color = quiet,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp).semantics { heading() },
            )
            for (choice in play.choices(puzzle)) DropdownMenuItem(
                text = {
                    Column(Modifier.padding(vertical = 6.dp)) {
                        Text(choice.title)
                        choice.note?.let { Text(it, fontSize = 13.sp, lineHeight = 17.sp, color = quiet) }
                    }
                },
                onClick = { start(choice.whom) },
            )
            DropdownMenuItem(text = { Text(Copy.crews.newGame.anyone) }, onClick = { start(NewGameModel.Whom.Anyone) })
        }
    }
}
