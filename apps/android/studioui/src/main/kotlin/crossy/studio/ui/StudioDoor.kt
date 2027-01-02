package crossy.studio.ui

import crossy.studio.account.AccountPort
import crossy.studio.account.KeptWords
import crossy.studio.account.PublishingPort
import crossy.studio.account.PuzzleDatabase
import crossy.studio.account.StudioSession
import crossy.studio.account.StudioTime
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.ScriptHost
import crossy.studio.desk.StudioFiles
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What the app gives the Studio. `scope` has the main dispatcher, and lives as long as the app. */
class StudioPorts(
    val scope: CoroutineScope,
    /** One maker's puzzles in their account. */
    val account: (account: String) -> AccountPort,
    /** Publishing them, and the rooms on what was published. */
    val publishing: (account: String) -> PublishingPort,
    /** Where this phone keeps puzzles. Asked for when somebody comes in, and not before. */
    val database: () -> PuzzleDatabase,
    val host: ScriptHost,
    val files: StudioFiles,
    /** What a maker chose, where each puzzle was left, and what was last said of each account. */
    val words: KeptWords,
    /** How the cursor moves, by the choices in Settings. */
    val typing: () -> DeskTyping,
    /** The Studio's program failed. The text can hold what is in the puzzle, so it is never logged or sent. */
    val onFault: (String) -> Unit = {},
    val now: () -> Long = System::currentTimeMillis,
) {
    internal val time = StudioTime(scope, now)
}

/**
 * The way into the Studio for the account that is signed in: whether it is shown, and what there is of it while somebody is
 * inside. It is the only part that is there before the Studio is opened, and it reads and asks for nothing by itself.
 *
 * Who sees it is who the website links to it: a full account with the `studio` feature (ANALYTICS.md, "The Studio"). Made and
 * used on the thread `ports.scope` has. The twin of apps/ios StudioDoor.
 */
class StudioDoor(private val ports: StudioPorts, private val signedIn: () -> String?) {
    /** What `GET /me` last said, and of whom. */
    private var heard: StudioSession.Profile? = null

    /**
     * Who puzzles are kept for. It is there with the Studio closed as well: an account being deleted is marked before the
     * request goes, and only a fresh sign-in takes the mark away.
     */
    private var session = session()
    private val shown = MutableStateFlow(false)

    /** Whoever is signed in may make puzzles, so there is a way in to draw. */
    val isShown: StateFlow<Boolean> = shown.asStateFlow()

    /** While somebody is in the Studio, and after that until what they left is sent, or cannot be for now. */
    var home: StudioHome? = null
        private set

    private fun session() = StudioSession(signedIn, { heard }, ports.words, ports.time)

    /** A session hears of an account once, so what is new about one takes a new session. */
    private fun hearAgain() {
        if (home == null) session = session() else session.look()
    }

    // MARK: Who is here

    /** `GET /me` has answered. The same rule as the server's: the feature, and never a guest. */
    fun account(userId: String, features: List<String>, isGuest: Boolean) {
        val mayStart = FEATURE in features && !isGuest
        heard = StudioSession.Profile(userId, mayStart)
        hearAgain()
        shown.value = mayStart
    }

    /** Signed in, and `GET /me` has not answered. What it said the last time stands until it does. */
    fun expect(userId: String) {
        if (heard != null) return
        session.look()
        shown.value = session.now.let { it.account == userId && it.mayStart }
    }

    /** Signed out. What was open is on the phone, under its maker's name. */
    fun forget() {
        heard = null
        shown.value = false
        leave()
        home?.forget()
        session.look()
    }

    /** Before the request that deletes the account goes, so nothing of the account's goes beside it. */
    fun isDeleting(userId: String) = session.isDeleting(userId)

    /** The server never accepted that request. */
    fun isNotDeleting(userId: String) = session.isNotDeleting(userId)

    // MARK: In and out

    /** Somebody comes in. Whoever comes back while the last of a visit is being sent is in the same one. */
    fun enter(): StudioHome {
        val here = home ?: StudioHome(ports, session).also { home = it }
        here.comeIn()
        return here
    }

    fun leave() {
        val left = home ?: return
        left.leave {
            home = null
            // What was said of the account during the visit.
            hearAgain()
        }
    }

    private companion object {
        const val FEATURE = "studio"
    }
}
