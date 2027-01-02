// Share card in a finished room, from the press to the phone's share sheet. Making the card takes a moment, and a second
// press in that moment would bring a second sheet, so it does nothing and the button says what it is at. What goes
// wrong is the room's to say (RoomNotice). The twin of iOS ShareCardModel.

package crossy.ui

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** [share] asks for the card and hands it over, and returns when the sheet is up or the card could not be made. */
@Stable
class ShareCardAct(private val scope: CoroutineScope, private val share: suspend () -> Unit) {
    var isPreparing by mutableStateOf(false)
        private set

    fun press() {
        if (isPreparing) return
        isPreparing = true
        scope.launch {
            try {
                share()
            } finally {
                isPreparing = false
            }
        }
    }
}
