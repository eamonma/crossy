package crossy.studio.account

/** Who is signed in, as far as the Studio cares. */
data class MakerSession(
    /** Null: nobody, or a guest. */
    val account: String?,
    /** May put a new puzzle in the account. Reading and saving the ones there never asks this. */
    val mayStart: Boolean,
    /** Nothing may be sent for this account: it is being deleted. Its puzzles still show here. */
    val isPaused: Boolean = false,
) {
    /** The account a new puzzle goes to by itself, if there is one. */
    internal val keepsIn: String? get() = account.takeIf { mayStart }

    companion object {
        val NOBODY = MakerSession(account = null, mayStart = false)
    }
}

interface SessionSource {
    val now: MakerSession

    /** Told when any of it changes. */
    val changed: Listeners
}

/** A good moment to ask the account again. */
enum class Moment {
    /** Now and then while the Studio is on screen. */
    TICK,

    /** The app came back to the front, or someone asked. */
    LOOK,

    /** A call that failed may work now. */
    ONLINE,
}

/** A few words kept on the phone, by name. */
interface KeptWords {
    fun read(): Map<String, String>

    /** Null takes it out. */
    fun keep(name: String, word: String?)
}

/**
 * Whether the Studio keeps puzzles in an account, decided here and nowhere else: from who is signed in, the features
 * `GET /me` names for them, and whether that account is being deleted on this phone. The server decides again on every call.
 * The twin of apps/web/src/studio/account/session.ts and apps/web/src/identity/deletingAccount.ts.
 *
 * `account` is who is signed in at this moment. `profile` is null when it could not be asked.
 */
class StudioSession(
    private val account: () -> String?,
    private val profile: suspend () -> Profile?,
    private val kept: KeptWords,
    private val time: StudioTime,
) : SessionSource {
    /** What `GET /me` said, and of whom. `mayStart`: the account has the Studio's feature, and is a full one. */
    data class Profile(val account: String, val mayStart: Boolean)

    override val changed = Listeners()

    /**
     * What `/me` has said since the app started. What it said last time stands until then, so an app that starts offline
     * still knows.
     */
    private val heard = mutableMapOf<String, Boolean>()
    private var asking: String? = null
    private var told = MakerSession.NOBODY

    init {
        see()
        told = now
        ask()
    }

    override val now: MakerSession
        get() {
            val account = account() ?: return MakerSession.NOBODY
            val words = kept.read()
            return MakerSession(
                account = account,
                mayStart = heard[account] ?: (MAY_START + account in words),
                isPaused = DELETING + account in words,
            )
        }

    /** Someone may have signed in or out. */
    fun look() {
        see()
        tell()
        ask()
    }

    /** A moment when a question that got no answer may get one. */
    fun moment(moment: Moment) {
        if (moment != Moment.TICK) ask()
    }

    private fun tell() {
        val now = now
        if (now == told) return
        told = now
        changed.tell()
    }

    private fun ask() {
        val account = account()
        if (account == null || account in heard || asking == account) return
        asking = account
        time.launch {
            val profile = profile()
            asking = null
            // Asked again when it may work.
            if (profile == null) return@launch
            heard[profile.account] = profile.mayStart
            kept.keep(MAY_START + profile.account, "yes".takeIf { profile.mayStart })
            tell()
        }
    }

    // MARK: An account being deleted on this phone

    /**
     * Before the request goes, so nothing of the account's is sent beside it. It stands when the request fails, since a
     * deletion that failed may have partly happened.
     */
    fun isDeleting(account: String) = mark(account, SIGNED_IN)

    /** The answer said the request was never accepted. */
    fun isNotDeleting(account: String) = mark(account, null)

    private fun mark(account: String, word: String?) {
        kept.keep(DELETING + account, word)
        tell()
    }

    /** A fresh sign-in ends it: the account is there. */
    private fun see() {
        val here = account()
        for ((name, word) in kept.read()) {
            if (!name.startsWith(DELETING)) continue
            val account = name.removePrefix(DELETING)
            if (account != here) {
                if (word != SIGNED_OUT) mark(account, SIGNED_OUT)
            } else if (word == SIGNED_OUT) {
                mark(account, null)
            }
        }
    }

    private companion object {
        const val MAY_START = "mayStart/"
        const val DELETING = "deleting/"

        // Whether the account being deleted has been signed out here since. If so, a session of its own is a fresh one.
        const val SIGNED_IN = "signedIn"
        const val SIGNED_OUT = "signedOut"
    }
}
