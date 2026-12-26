// An invite's link was opened while the person was in a room or on a page over the tabs. The room is not
// taken from them: the invite waits, and this bar says it does, with the way to it. In a room the room
// draws it, over its own notices (RoomScreen).

package crossy.ui

import androidx.compose.runtime.Composable
import crossy.ui.copy.Copy
import crossy.ui.crews.SaidBar

@Composable
fun HeldInviteBar(onJoin: () -> Unit) = SaidBar(Copy.join.held, Copy.join.title, onJoin)
