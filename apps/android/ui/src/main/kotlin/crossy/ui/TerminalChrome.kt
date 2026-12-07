// The kicked terminal (apps/ios/Sources/CrossyUI/TerminalChrome.swift; EXPERIENCE.md §5): when the
// host removes you, the room exits outright with one honest sentence and a way back to Rooms. There
// is no board left to browse, so this replaces the room rather than dimming it (the composition root
// raises it from GameStore.onKicked, PROTOCOL.md §6). The sentences are the catalog's
// (common.removedByHost, room.removed.back, room.ended), so the three clients say the same one. The
// chip glass is a later chrome track; this is the behavior: the notice, and the plain way home.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy

/** The completion lexicon (EXPERIENCE.md §5, verbatim from apps/ios RoomTerminal), left for later in
 *  the copy catalog with the completion moment. The removed and ended lines read the catalog. */
object RoomTerminal {
    /** The completion notice, the one lexicon sentence (EXPERIENCE.md §5, verbatim from apps/ios
     *  RoomTerminal.completedNotice): the solved room reads "Solved together" once the moment
     *  settles (SolvedNotice), and any other surface that says it (the facts headline, analysis)
     *  reads verbatim. Verbatim contract, so the three clients say the same one sentence. */
    const val completedNotice: String = "Solved together"
}

/** The solved room's quiet notice (apps/ios RoomTerminal.completedNotice): once the completion moment
 *  settles the room reads "Solved together" where the retired key deck stood, the lexicon sentence in
 *  the ground's ink. A pure function of the ground; the room decides WHEN to show it (after the mosaic
 *  bloom settles on a live finish, at once on a reconnect into a room already solved). Its own region
 *  here so the sibling that owns the abandoned notice can add its line beside it without a conflict. */
@Composable
fun SolvedNotice(ground: GridGround, modifier: Modifier = Modifier) {
    Text(
        RoomTerminal.completedNotice,
        color = ground.tokens.ink.toColor(),
        fontSize = 16.sp,
        fontWeight = FontWeight.SemiBold,
        textAlign = TextAlign.Center,
        modifier = modifier,
    )
}

/** Replaces the room after a kick (apps/ios KickedExit): the honest sentence, then the plain way back
 *  to Rooms. A pure function of the ground and the exit intent; the composition root flips to this on
 *  GameStore.onKicked and cancels the driver, so no silent redial runs behind it. */
@Composable
fun KickedExit(ground: GridGround, onExit: () -> Unit, modifier: Modifier = Modifier) {
    val tokens = ground.tokens
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(tokens.canvas.toColor())
            .padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
    ) {
        Text(
            Copy.common.removedByHost,
            color = tokens.ink.toColor(),
            fontSize = 17.sp,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
        )
        Surface(
            color = tokens.cell.toColor(),
            contentColor = tokens.ink.toColor(),
            shape = RoundedCornerShape(23.dp),
            modifier = Modifier.pointerInput(Unit) { detectTapGestures { onExit() } },
        ) {
            Text(
                Copy.room.removed.back,
                color = tokens.ink.toColor(),
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 28.dp, vertical = 12.dp),
            )
        }
    }
}

/** The abandoned room's one-line notice (iOS SolveScreen `abandonedZone`): a host-ended room freezes
 *  the board with this single quiet sentence where the deck was, terminal and quiet (EXPERIENCE.md).
 *  Unlike the kicked exit, there is still a board to browse, so this replaces only the deck, not the
 *  room. The completed room prints no notice here (the deck just leaves; the time pill's seal is the
 *  record), so this is the abandoned case alone. */
@Composable
fun AbandonedNotice(ground: GridGround, modifier: Modifier = Modifier) {
    val tokens = ground.tokens
    Text(
        Copy.room.ended,
        color = tokens.number.toColor(),
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
        textAlign = TextAlign.Center,
        modifier = modifier
            .fillMaxWidth()
            .background(tokens.canvas.toColor())
            .padding(top = 16.dp, bottom = 18.dp),
    )
}
