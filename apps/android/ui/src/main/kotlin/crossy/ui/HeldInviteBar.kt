// An invite's link was opened while the person was in a room or on a page over the tabs. The room is not
// taken from them: the invite waits, and this bar says it does, with the way to it.

package crossy.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Snackbar
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import crossy.ui.copy.Copy

@Composable
fun HeldInviteBar(onJoin: () -> Unit, modifier: Modifier = Modifier) {
    val tokens = currentGround().tokens
    Snackbar(
        modifier = modifier.padding(horizontal = 12.dp).semantics { liveRegion = LiveRegionMode.Polite },
        containerColor = tokens.ink.toColor(),
        contentColor = tokens.canvas.toColor(),
        action = {
            TextButton(onJoin, colors = ButtonDefaults.textButtonColors(contentColor = tokens.canvas.toColor())) {
                Text(Copy.join.title, fontWeight = FontWeight.SemiBold)
            }
        },
    ) { Text(Copy.room.share.clipboardLabel) }
}
