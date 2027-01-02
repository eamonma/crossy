// The Studio, debug builds only, until there is a button for it: the real screens over the phone's storage and the sandbox,
// with nobody signed in. Not a product surface: the release build never carries it.
//
// On a phone, open the link crossy://studio-lab (paste it in a note and tap it). From a computer:
//   adb shell am start -n party.crossy.app/crossy.app.StudioLabActivity [--ez dark true] [--ez fresh true]
//     --ez fresh true     with no puzzles

package crossy.app

import android.content.Context
import android.content.SharedPreferences
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.account.KeptWords
import crossy.studio.account.MakerPuzzles
import crossy.studio.account.PuzzleDatabase
import crossy.studio.account.StudioSession
import crossy.studio.account.StudioTime
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.SandboxHost
import crossy.studio.desk.StudioFiles
import crossy.studio.ui.StudioHome
import crossy.studio.ui.StudioPorts
import crossy.studio.ui.StudioScreen
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.CopyRuntime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File
import java.util.UUID

class StudioLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        if (savedInstanceState == null && intent.getBooleanExtra("fresh", false)) StudioLab.forget(this)
        val home = StudioLab.home(this)
        setContent {
            val isDark = intent.getBooleanExtra("dark", isSystemInDarkTheme())
            SystemBarsFollow(isDark)
            val ground = if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO
            CrossyTheme(ground) { StudioScreen(home, ground, onLeave = ::finish) }
        }
    }
}

/** One for the process, as the app's own will be: turning the phone makes another activity and closes no puzzle. */
private object StudioLab {
    private var home: StudioHome? = null

    fun home(context: Context): StudioHome = home ?: make(context.applicationContext).also { home = it }

    fun forget(context: Context) {
        check(home == null) { "stop the app first" }
        folder(context).deleteRecursively()
        words(context).edit().clear().commit()
    }

    private fun folder(context: Context) = File(context.noBackupFilesDir, "studio-lab")
    private fun words(context: Context) = context.getSharedPreferences("studio-lab", Context.MODE_PRIVATE)

    private fun make(context: Context): StudioHome {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
        val time = StudioTime(scope, System::currentTimeMillis)
        val words = SharedKeptWords(words(context))
        val session = StudioSession(account = { null }, profile = { null }, words, time)
        val database = PuzzleDatabase(folder(context), BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() }
        val puzzles = MakerPuzzles(database, Dispatchers.IO.limitedParallelism(1), session, { error("nobody is signed in") }, time)
        val typing = NavigationSettingsStore(SharedPrefsNavigationBackend(context.getSharedPreferences(ReactionSettingsStore.PREFS_NAME, Context.MODE_PRIVATE)))
        return StudioHome(
            StudioPorts(scope, puzzles, session, SandboxHost(context), StudioFiles.inAssets(context), words, { typing.forStudio() }, { error("the Studio's program failed") }),
        )
    }
}

private class SharedKeptWords(private val prefs: SharedPreferences) : KeptWords {
    override fun read(): Map<String, String> = prefs.all.mapNotNull { (name, word) -> (word as? String)?.let { name to it } }.toMap()
    override fun keep(name: String, word: String?) = prefs.edit().putString(name, word).apply()
}

/** The cursor moves as it does in a room, by the choices in Settings. */
private fun NavigationSettingsStore.forStudio() = DeskTyping(
    skipFilledInWord, if (endOfWordIsNextClue) DeskTyping.EndOfWord.NEXT_CLUE else DeskTyping.EndOfWord.FIRST_BLANK, backspaceIntoPreviousWord,
    if (spaceSwitchesDirection) DeskTyping.Space.SWITCH_DIRECTION else DeskTyping.Space.CLEAR_AND_ADVANCE, skipFinishedClues,
)
