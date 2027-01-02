// The app's end of the Studio (design/studio/PHONE.md, PROTOCOL.md section 12c): a maker's account over the real routes, what
// this phone keeps, whether somebody is inside, and where they were when they had to sign in again.

package crossy.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.api.CrossyApiError
import crossy.api.StudioAccountHttp
import crossy.protocol.MeResponse
import crossy.studio.account.AccountPort
import crossy.studio.account.KeptWords
import crossy.studio.account.PublishingPort
import crossy.studio.account.PuzzleDatabase
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.SandboxHost
import crossy.studio.desk.StudioFiles
import crossy.studio.ui.StudioDoor
import crossy.studio.ui.StudioHome
import crossy.studio.ui.StudioPorts
import crossy.studio.ui.StudioScreen
import crossy.studio.ui.StudioWays
import crossy.ui.GridGround
import crossy.ui.ShareInvite
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** One for the process: turning the phone, or a screen that is made again, closes no puzzle. On the main thread. */
class StudioInApp(val door: StudioDoor) {
    /** Screens of it that are up. A screen on its way out is still up when somebody comes straight back. */
    private var screens = 0

    /** Whose puzzle somebody left to sign in again, and which. */
    private class Left(val userId: String, val puzzleId: String?)
    private var left: Left? = null

    /** The puzzle on screen. */
    internal var puzzleId: String? = null

    internal fun comesIn(): StudioHome {
        screens += 1
        return door.enter()
    }

    internal fun goesOut() {
        screens -= 1
        if (screens == 0) door.leave()
    }

    /** Whose it is now, or nobody's. */
    internal fun isOf(whose: MeResponse?) {
        if (whose == null) door.forget() else door.account(whose.userId, whose.features, whose.isAnonymous)
    }

    /** They were in the Studio when the sign-in ended. Their work is on the phone, under their name. */
    internal fun waitsFor(userId: String) {
        left = Left(userId, puzzleId)
    }

    /** Somebody has signed in: back to where they were, if they are who left. */
    internal fun comesBack(userId: String): Screen.Studio? {
        val left = left.also { left = null } ?: return null
        return if (left.userId == userId && door.isShown.value) Screen.Studio(left.puzzleId) else null
    }

    /**
     * Nothing of the account's is sent beside the request that deletes it. It goes on only when the server never accepted that,
     * since a deletion that failed may have partly happened.
     */
    internal suspend fun <T> whileDeleting(userId: String?, delete: suspend () -> T): T {
        if (userId == null) return delete()
        door.isDeleting(userId)
        try {
            return delete()
        } catch (e: CrossyApiError) {
            if (e is CrossyApiError.TokenUnavailable || e is CrossyApiError.Api && e.status == 401) door.isNotDeleting(userId)
            throw e
        }
    }
}

internal const val STUDIO_PREFS = "crossy.studio"

/** The Studio over this phone. `account`: one maker's puzzles in their account. */
internal fun studioPorts(
    context: Context, scope: CoroutineScope, folder: File, words: KeptWords, account: (String) -> AccountPort, publishing: (String) -> PublishingPort,
): StudioPorts {
    val choices = SharedPrefsNavigationBackend(context.getSharedPreferences(ReactionSettingsStore.PREFS_NAME, Context.MODE_PRIVATE))
    return StudioPorts(
        scope, account, publishing, { PuzzleDatabase(folder, BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() } },
        SandboxHost(context), StudioFiles.inAssets(context), words,
        // Read again for each puzzle: Settings may have been since.
        typing = { NavigationSettingsStore(choices).forStudio() },
        // What it says can hold a maker's letters (INV-S11).
        onFault = { Log.w("CrossyStudio", "the Studio's program failed") },
    )
}

/** With the session of the app, for as long as the process lives. */
internal fun studioOf(context: Context, session: AppSession): StudioInApp {
    // Work in it starts after what is running has ended, so this is not the immediate dispatcher.
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    val signedIn = { session.user.value }
    // The file is in the phone's backups: a puzzle that is in no account is nowhere else.
    val http = { account: String -> StudioAccountHttp(account, session.urls.apiBaseUrl, session.tokens, signedIn, session.httpClient) }
    val words = PrefsKeptWords(context.getSharedPreferences(STUDIO_PREFS, Context.MODE_PRIVATE))
    val ports = studioPorts(context, scope, File(context.filesDir, "studio"), words, account = http, publishing = http)
    return StudioInApp(StudioDoor(ports, signedIn)).also { studio ->
        scope.launch { session.user.collect { user -> if (user == null) studio.door.forget() else studio.door.expect(user) } }
    }
}

internal class PrefsKeptWords(private val prefs: SharedPreferences) : KeptWords {
    override fun read(): Map<String, String> = prefs.all.mapNotNull { (name, word) -> (word as? String)?.let { name to it } }.toMap()
    override fun keep(name: String, word: String?) = prefs.edit().putString(name, word).apply()
}

/** The cursor moves as it does in a room, by the choices in Settings. */
private fun NavigationSettingsStore.forStudio() = DeskTyping(
    skipFilledInWord, if (endOfWordIsNextClue) DeskTyping.EndOfWord.NEXT_CLUE else DeskTyping.EndOfWord.FIRST_BLANK, backspaceIntoPreviousWord,
    if (spaceSwitchesDirection) DeskTyping.Space.SWITCH_DIRECTION else DeskTyping.Space.CLEAR_AND_ADVANCE, skipFinishedClues,
)

/** `at`: the puzzle to begin on. */
@Composable
internal fun StudioHost(studio: StudioInApp, ground: GridGround, at: String?, onLeave: () -> Unit, onSignIn: () -> Unit, onRoom: (gameId: String) -> Unit) {
    val home = remember(studio) { studio.comesIn() }
    val screen = LocalContext.current
    val context = screen.applicationContext
    DisposableEffect(home) {
        val network = context.getSystemService(ConnectivityManager::class.java)
        val handler = Handler(context.mainLooper)
        val back = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(at: Network) = home.isOnline()
        }
        network?.registerDefaultNetworkCallback(back, handler)
        onDispose {
            network?.unregisterNetworkCallback(back)
            studio.goesOut()
        }
    }
    StudioScreen(home, ground, StudioWays(onLeave, onSignIn, onRoom, onShare = { screen.shareInvite(it) }, onPuzzle = { studio.puzzleId = it }), at)
}

/** The room's link, on the system's share sheet. */
private fun Context.shareInvite(code: String) {
    val link = ShareInvite.url(AppConfig.inviteHost(), code) ?: return
    startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link), null))
}
