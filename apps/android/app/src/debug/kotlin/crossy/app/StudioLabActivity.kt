// The Studio, debug builds only, with no server: the real screens over the phone's storage and the sandbox, with nobody signed
// in, or with an account that is made up and lives as long as the app. Not a product surface: the release build never carries it.
//
// On a phone, open the link crossy://studio-lab (paste it in a note and tap it). From a computer:
//   adb shell am start -n party.crossy.app/crossy.app.StudioLabActivity [--ez dark true] [--ez fresh true] [--es account on]
//     --ez fresh true   with no puzzles
//     --es account      on: somebody is signed in. Sent again while the lab is up, each says what the account does next:
//                       on | offline | signIn | full | slow, and deleted | changed, as another device does to every puzzle;
//                       ready | file: a finished puzzle comes from another device, and with file the name on it is somebody else's

package crossy.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.account.MemoryAccount
import crossy.studio.account.MemoryPublishing
import crossy.studio.account.NoAnswer
import crossy.studio.account.Refusal
import crossy.studio.openDocument
import crossy.studio.ui.StudioDoor
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.CopyRuntime
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

class StudioLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        if (savedInstanceState == null && intent.getBooleanExtra("fresh", false)) StudioLab.forget(this)
        val studio = StudioLab.studio(this)
        StudioLab.account(intent)
        setContent {
            val isDark = intent.getBooleanExtra("dark", isSystemInDarkTheme())
            SystemBarsFollow(isDark)
            val ground = if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO
            CrossyTheme(ground) { StudioHost(studio, ground, at = null, onLeave = ::finish, onSignIn = { StudioLab.signInAgain() }, onRoom = {}) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        StudioLab.account(intent)
    }
}

private object StudioLab {
    private const val MAKER = "maker"
    private val server = MemoryAccount(System::currentTimeMillis)
    private val online = MemoryPublishing(server)
    private var signedIn: String? = null
    private var unanswered: NoAnswer? = null
    private var isSlow = false
    private var studio: StudioInApp? = null

    fun studio(context: Context): StudioInApp = studio ?: make(context.applicationContext).also { studio = it }

    private fun make(context: Context): StudioInApp {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
        val ports = studioPorts(context, scope, folder(context), PrefsKeptWords(words(context)), account = { server.port(it, ::carry) }, publishing = { online.port(it, ::carry) })
        return StudioInApp(StudioDoor(ports) { signedIn })
    }

    private suspend fun carry(deliver: () -> Unit): NoAnswer? {
        delay(if (isSlow) 15_000 else 150)
        return unanswered ?: null.also { deliver() }
    }

    fun account(intent: Intent) {
        val does = intent.getStringExtra("account") ?: return
        if (signedIn == null) {
            signedIn = MAKER
            studio?.door?.account(MAKER, listOf("studio"), isGuest = false)
        }
        unanswered = when (does) {
            "offline" -> NoAnswer.Offline()
            "signIn" -> NoAnswer.NotSignedIn
            else -> null
        }
        isSlow = does == "slow"
        server.refusal = Refusal.TOO_MANY.takeIf { does == "full" }
        if (does == "ready" || does == "file") {
            val document = FixtureStudio.finished(byline = "Ada Vale".takeIf { does == "file" })
            server.puzzles[does] = MemoryAccount.Kept(MAKER, 1, document, System.currentTimeMillis(), System.currentTimeMillis())
            CoroutineScope(Dispatchers.Main).launch { studio?.door?.home?.refresh() }
        }
        for (id in server.puzzles.keys.toList()) when (does) {
            "deleted" -> server.change(id) { it.copy(deletedAt = System.currentTimeMillis()) }
            "changed" -> server.change(id) { it.copy(revision = it.revision + 1, document = it.document.withAnotherLetter(), savedAt = System.currentTimeMillis()) }
        }
        studio?.door?.home?.isInFront(true)
    }

    fun signInAgain() {
        unanswered = null
        studio?.door?.home?.isOnline()
    }

    /** As another device types in the first square. */
    private fun StudioDocument.withAnotherLetter(): StudioDocument {
        val grid = json["grid"] as JsonObject
        val squares = grid["squares"] as JsonArray
        val first = squares.indexOfFirst { (it as JsonObject)["kind"] == JsonPrimitive("open") }
        val typed = JsonObject(squares[first] as JsonObject + ("fill" to JsonPrimitive("Z")))
        val next = JsonObject(grid + ("squares" to JsonArray(squares.toMutableList().also { it[first] = typed })))
        return (openDocument(JsonObject(json + ("grid" to next))) as Opened.Document).document
    }

    fun forget(context: Context) {
        check(studio == null) { "stop the app first" }
        folder(context).deleteRecursively()
        words(context).edit().clear().commit()
    }

    private fun folder(context: Context) = File(context.noBackupFilesDir, "studio-lab")
    private fun words(context: Context) = context.getSharedPreferences("studio-lab", Context.MODE_PRIVATE)
}
