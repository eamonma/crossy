package crossy.studio.ui

import crossy.studio.account.PageState
import crossy.studio.account.PublishStop
import crossy.studio.account.Refusal
import crossy.studio.account.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What a maker should know of an open puzzle and their account. */
internal sealed interface AccountSays {
    /** Another device changed the same words or clues. */
    data object Clash : AccountSays

    /** The phone could not save this puzzle once, and has since. What could not be saved is a puzzle of its own. */
    data class KeptApart(val copyId: String) : AccountSays

    /** Something was pressed here, and was not done. */
    data class Failed(val why: ListTrouble) : AccountSays

    /** The press of Publish has been answered, and the maker was at another step. */
    data object Published : AccountSays
    data class NotPublished(val why: PublishStop) : AccountSays

    /** What goes on until somebody does something about that, or the network is back. */
    sealed interface Lasting : AccountSays
    data object Offline : Lasting

    /** It was never in the account, where this maker's others are. */
    data object OnlyHere : Lasting
    data object SignIn : Lasting
    data object Deleted : Lasting
    data object Gone : Lasting
    data object TooNew : Lasting
    data class Refused(val why: Refusal) : Lasting
}

/** Why the account does not have the puzzle as it is here. Null: it does, or is about to. */
internal val SyncStatus.trouble: AccountSays.Lasting?
    get() = when (this) {
        SyncStatus.Offline -> AccountSays.Offline
        SyncStatus.Here -> AccountSays.OnlyHere
        SyncStatus.NotSignedIn -> AccountSays.SignIn
        SyncStatus.Deleted -> AccountSays.Deleted
        SyncStatus.Gone -> AccountSays.Gone
        SyncStatus.TooNew -> AccountSays.TooNew
        is SyncStatus.Refused -> AccountSays.Refused(why)
        SyncStatus.Saved, SyncStatus.Saving -> null
    }

/** `inFull`: somebody asked for all of it, whatever that covers. */
internal data class AccountNotice(val says: AccountSays, val inFull: Boolean = false)

/**
 * Says each thing once, when it starts. It stands until somebody has had time to read it and then presses anything, or until it
 * is no longer so. What lasts has a sign on screen for as long (`AccountSign`), so two of these are not said at all unless
 * somebody asks: nothing can be done about a network, and a puzzle that is only here has been so since it was made.
 */
internal class AccountNews(private val now: () -> Long) {
    private val shown = MutableStateFlow<AccountNotice?>(null)
    val notice: StateFlow<AccountNotice?> = shown.asStateFlow()
    private var since = 0L
    private var clashes = 0
    private var copyId: String? = null
    private var trouble: AccountSays.Lasting? = null

    fun hear(page: PageState) {
        val before = trouble
        val next = page.account?.status?.trouble
        trouble = next
        if (next != before) {
            if (next != null && next !in UNSAID) say(next) else if (shown.value?.says == before) say(null)
        }
        val clashesNow = page.account?.clashes ?: clashes
        if (clashesNow > clashes) say(AccountSays.Clash)
        // A page that follows its account afresh counts from none again.
        clashes = clashesNow
        if (page.copyId != copyId) page.copyId?.let { say(AccountSays.KeptApart(it)) }
        copyId = page.copyId
    }

    fun say(says: AccountSays?, inFull: Boolean = false) {
        shown.value = says?.let { AccountNotice(it, inFull) }
        since = now()
    }

    fun isPressed() {
        if (now() - since >= TIME_TO_READ) putAway()
    }

    fun putAway() {
        shown.value = null
    }

    private companion object {
        const val TIME_TO_READ = 5_000L
        val UNSAID = setOf(AccountSays.Offline, AccountSays.OnlyHere)
    }
}
