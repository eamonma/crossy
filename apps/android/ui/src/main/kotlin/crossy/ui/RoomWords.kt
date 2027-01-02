// The words that stand where the letters were, for somebody with none: that they are watching, or that the room has ended.
// The twin of iOS RoomWords. The room says where that is.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Says

/** The whole live room, to be read and not written in, and the one way into it (EXPERIENCE.md, Watching). The press asks for
 *  a seat (PROTOCOL.md section 12), and what became of it is said at the button. */
@Composable
internal fun WatchingWords(ground: GridGround, notices: RoomNoticeModel, onJoinIn: () -> Unit) {
    val tokens = ground.tokens
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(tokens.canvas.toColor())
            .padding(horizontal = 10.dp)
            .padding(top = 10.dp, bottom = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            Copy.room.spectator.status,
            color = tokens.number.toColor(),
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
        Says(notices.places, Place.JoinIn(notices.gameId), Modifier.fillMaxWidth()) { Surface(
            color = tokens.cell.toColor(),
            contentColor = tokens.ink.toColor(),
            shape = RoundedCornerShape(23.dp),
            modifier = Modifier
                .fillMaxWidth()
                .semantics(mergeDescendants = true) {
                    role = Role.Button
                    onClick { onJoinIn(); true }
                }
                .pointerInput(Unit) { detectTapGestures { onJoinIn() } },
        ) {
            Text(
                Copy.room.spectator.joinIn,
                color = tokens.ink.toColor(),
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(vertical = 13.dp),
            )
        } }
    }
}

/** A room that its host ended: its board stays to be looked at, and this is all that is said of it (EXPERIENCE.md). */
@Composable
internal fun EndedWords(ground: GridGround, modifier: Modifier = Modifier) {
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
