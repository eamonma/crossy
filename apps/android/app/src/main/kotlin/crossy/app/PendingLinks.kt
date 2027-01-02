// Where the non-auth deep links cross from the intent world into compose, the twin of
// OAuthRedirects (which owns the crossy://auth/callback OAuth lane). MainActivity's router delivers
// each recognized link here (onNewIntent on a warm return, the launch intent on a cold start); the
// signed-in shell observes each slot and honors it exactly once. Intent and URI concerns stay in
// :app (AAD-2); :ui never sees a URI.
//
// Three slots, distinct because they are honored at different times and by different flows (the iOS
// PendingInvite / PendingMagicLink / PendingPlay split): an invite waits for signed-in + arrival
// then opens the join flow prefilled, a magic link completes against the session and lands sign-in,
// a play link hands a puzzle to the Puzzles tab. Each carries its own consume-once id, the same
// discipline OAuthRedirects uses to keep two intents distinct even when they carry the same link.

package crossy.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.CrewToken
import crossy.protocol.SlopToken

/** A held invite code (crossy://game/<id>?code=, or any recognized invite shape). */
data class PendingInvite(val id: Int, val code: String)

/** What becomes of a held invite where the person is. It opens on the tabs, and never takes somebody out of
 *  a room or off a page. */
internal enum class InvitePlace {
    /** On the tabs: Join a room opens with the code. */
    OPENS,

    /** Over the tabs: the invite waits, and is said to. */
    SAID,

    /** A gate that leads to the tabs by itself. */
    WAITS,

    /** The room it invites to: the person is in it. */
    HERE;

    companion object {
        fun of(code: String, screen: Screen): InvitePlace = when (screen) {
            Screen.Shell -> OPENS
            Screen.SignIn, Screen.Arrival, is Screen.Onboarding -> WAITS
            is Screen.Room -> if (screen.inviteCode == code) HERE else SAID
            is Screen.Crew, is Screen.CrewFloor, is Screen.Settings, Screen.Create, is Screen.SlopAsk, is Screen.SlopWait,
            is Screen.Studio -> SAID
        }
    }
}

/** Where a puzzle file from another app leaves the person. It is added on Puzzles, or on New game where they are choosing
 *  a puzzle, and never takes somebody out of a room or off a page that leads to one. */
internal enum class FilePlace {
    /** The page they are on shows it. */
    HERE,

    /** They are taken to Puzzles. */
    PUZZLES,

    /** They stay where they are, and are told. */
    SAID,

    /** A gate that leads to the tabs by itself. */
    WAITS;

    companion object {
        fun of(screen: Screen, tab: ShellTab): FilePlace = when (screen) {
            Screen.Shell -> if (tab == ShellTab.PUZZLES) HERE else PUZZLES
            Screen.Create -> HERE
            is Screen.Crew, is Screen.CrewFloor, is Screen.Settings -> PUZZLES
            is Screen.Room, is Screen.SlopAsk, is Screen.SlopWait, is Screen.Studio -> SAID
            Screen.SignIn, Screen.Arrival, is Screen.Onboarding -> WAITS
        }
    }
}

/** A held magic link, ready for completeMagicLink (roadmap I3b). */
data class PendingMagicLink(val id: Int, val tokenHash: String, val type: String)

/** A held play hand-off (crossy://play/<puzzleId>), for the Puzzles tab to open. */
data class PendingPlay(val id: Int, val puzzleId: String)

class PendingLinks {
    /** The standing crew's link, observable compose state: its sheet is up for as long as it stands, or
     *  waits for somebody to sign in. */
    var crew: CrewToken? by mutableStateOf(null)
        private set

    /** The link of a Slop waiting room, which stands as a crew's does. */
    var slop: SlopToken? by mutableStateOf(null)
        private set

    /** The standing (unconsumed) invite, observable compose state. */
    var invite: PendingInvite? by mutableStateOf(null)
        private set

    /** The standing (unconsumed) magic link, observable compose state. */
    var magicLink: PendingMagicLink? by mutableStateOf(null)
        private set

    /** The standing (unconsumed) play hand-off, observable compose state. */
    var play: PendingPlay? by mutableStateOf(null)
        private set

    /** Files another app opened in Crossy are on their way, and nobody has been led to them. The files themselves are
     *  PuzzleFilesModel's. */
    var files: Boolean by mutableStateOf(false)
        private set

    private var nextId = 0

    /** A new invite. It supersedes an unconsumed older one: only the newest deep link matters. */
    fun deliverInvite(code: String) {
        invite = PendingInvite(nextId++, code)
    }

    /** A new magic link. Supersedes an unconsumed older one: only the newest link could complete. */
    fun deliverMagicLink(tokenHash: String, type: String) {
        magicLink = PendingMagicLink(nextId++, tokenHash, type)
    }

    /** A new play hand-off. Supersedes an unconsumed older one. */
    fun deliverPlay(puzzleId: String) {
        play = PendingPlay(nextId++, puzzleId)
    }

    fun deliverFiles() {
        files = true
    }

    fun consumeFiles() {
        files = false
    }

    /** A crew's link. Supersedes an unanswered older one. */
    fun deliverCrew(token: CrewToken) {
        crew = token
    }

    /** The crew's link was answered or put away. */
    fun closeCrew() {
        crew = null
    }

    /** A waiting room's link. Supersedes an unanswered older one. */
    fun deliverSlop(token: SlopToken) {
        slop = token
    }

    /** The waiting room's link was answered or put away. */
    fun closeSlop() {
        slop = null
    }

    /** Spend [pending]. Clears only when it is still the standing one, so a delivery that raced in
     *  behind it is never dropped (the OAuthRedirects consume discipline). */
    fun consumeInvite(pending: PendingInvite) {
        if (invite?.id == pending.id) invite = null
    }

    fun consumeMagicLink(pending: PendingMagicLink) {
        if (magicLink?.id == pending.id) magicLink = null
    }

    fun consumePlay(pending: PendingPlay) {
        if (play?.id == pending.id) play = null
    }

    /** Spend the standing play hand-off once the signed-in shell home is reached, and name its
     *  puzzle; null while away (a gate, a room, Join) or with none standing, and the link holds. The
     *  invite's gate: a link never yanks someone out of a room or a flow. */
    fun takePlay(atHome: Boolean): String? {
        val pending = play ?: return null
        if (!atHome) return null
        consumePlay(pending)
        return pending.puzzleId
    }
}
