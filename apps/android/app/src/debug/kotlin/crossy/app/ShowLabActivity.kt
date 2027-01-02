// The show lab, debug builds only: what a solved board puts on, on a bench and in the real room, with no backend, for
// review on a phone and for screenshots. Not a product surface: the release build never carries it.
//
// On a phone, open the link crossy://debug-show (paste it in a note and tap it). From a computer:
//   adb shell am start -n party.crossy.app/crossy.app.ShowLabActivity --es show goose [--ez dark true]
//     --ei ms 4900         how far in, and it is held there
//     --ez play true       it plays from there
//     --ez bare true       the board and nothing else, for a picture or for the frame times
//     --es room last       in a room, with one letter to go on the cursor's square; or solved, before anybody came
//     --ei screens 1       and a TV in that room

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.CopyRuntime
import crossy.ui.show.ShowLabRoomKind
import crossy.ui.show.ShowLabScreen

class ShowLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val room = when (intent.getStringExtra("room")) {
            "last" -> ShowLabRoomKind.ONE_LETTER_TO_GO
            "solved" -> ShowLabRoomKind.SOLVED_BEFORE
            else -> null
        }
        setContent {
            var isDark by remember { mutableStateOf(intent.getBooleanExtra("dark", false)) }
            SystemBarsFollow(isDark)
            CrossyTheme(if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO) {
                ShowLabScreen(
                    name = intent.getStringExtra("show"), startsAt = intent.getIntExtra("ms", 0).toDouble(), plays = intent.getBooleanExtra("play", false),
                    isBare = intent.getBooleanExtra("bare", false), room = room, screens = intent.getIntExtra("screens", 0), setDark = { isDark = it },
                )
            }
        }
    }
}
