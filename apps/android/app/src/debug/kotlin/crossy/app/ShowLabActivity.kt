// The show lab, debug builds only: what a solved board puts on, on a bench to hold at any moment, and from there in a
// room with one letter to go (DressedLabActivity). Not a product surface: the release build never carries it.
//
// On a phone, open the link crossy://debug-show (paste it in a note and tap it). From a computer:
//   adb shell am start -n party.crossy.app/crossy.app.ShowLabActivity --es show goose [--ez dark true]
//     --ei ms 4900         how far in, and it is held there
//     --ez play true       it plays from there
//     --ez bare true       the board and nothing else, for a picture or for the frame times

package crossy.app

import android.content.Intent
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
import crossy.ui.show.ShowLabScreen

class ShowLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            var isDark by remember { mutableStateOf(intent.getBooleanExtra("dark", false)) }
            SystemBarsFollow(isDark)
            CrossyTheme(if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO) {
                ShowLabScreen(
                    name = intent.getStringExtra("show"), startsAt = intent.getIntExtra("ms", 0).toDouble(), plays = intent.getBooleanExtra("play", false),
                    isBare = intent.getBooleanExtra("bare", false), onRoom = ::openRoom, setDark = { isDark = it },
                )
            }
        }
    }

    private fun openRoom(show: String) = startActivity(Intent(this, DressedLabActivity::class.java).putExtra("show", show))
}
