// The floor lab, debug builds only: a crew's floor of made-up puzzles (FloorFixture) at every count, for review on a
// phone and for screenshots, without a backend. Not a product surface: the release build never carries it.
//
// On a phone, open the link crossy://debug?floor=25 (paste it in a note and tap it), and with &hard=1 or &hard=long the
// puzzles whose backs are the hard ones. From a computer:
//   adb shell am start -n party.crossy.app/crossy.app.FloorLabActivity --ei count 25 [--ez dark true] [--ez calm true]
//     --es hard 1|long     the hard backs, and with everybody's name a long one
//     --ei pick 3          which puzzle --es do is about
//     --ez times true     how long frames take, which three fingers on the floor show too
//     --ez spoken true    as a screen reader has it
//     --ez hockey true    air hockey from the start; --ez forget true for a phone that has never had any
//     --es do             take | over | table | back | play | slide | far: done by itself, for a picture

package crossy.app

import android.content.Context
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
import crossy.ui.floor.CrewHockey
import crossy.ui.floor.FloorLabScreen

class FloorLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val count = intent.data?.getQueryParameter("floor")?.toIntOrNull() ?: intent.getIntExtra("count", 25)
        val hockey = CrewHockey(PrefsHockeyShelf(getSharedPreferences(HOCKEY_PREFS, Context.MODE_PRIVATE)))
        if (savedInstanceState == null && intent.getBooleanExtra("forget", false)) hockey.forget("lab")
        setContent {
            var isDark by remember { mutableStateOf(intent.getBooleanExtra("dark", true)) }
            SystemBarsFollow(isDark)
            CrossyTheme(if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO) {
                FloorLabScreen(
                    startsAt = count.coerceIn(1, 400), isCalmAtFirst = intent.getBooleanExtra("calm", false), showsTimesAtFirst = intent.getBooleanExtra("times", false),
                    isSpoken = intent.getBooleanExtra("spoken", false), does = intent.getStringExtra("do"),
                    hard = intent.data?.getQueryParameter("hard") ?: intent.getStringExtra("hard"), pick = intent.getIntExtra("pick", 0).takeIf { it > 0 }, hockey = hockey, asksHockey = intent.getBooleanExtra("hockey", false),
                    setDark = { isDark = it }, onDone = ::finish,
                )
            }
        }
    }
}
