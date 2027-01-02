package crossy.studio.ui

import crossy.studio.account.PageState
import crossy.studio.account.Refusal
import crossy.studio.account.SyncStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** What a maker should know of an open puzzle and their account. Nothing is said of one that is saved, or will be by itself. */
internal sealed interface AccountSays {
    /** Another device changed the same words or clues. */
    data object Clash : AccountSays

    /** The phone could not save this puzzle once, and has since. What could not be saved is a puzzle of its own. */
    data class KeptApart(val copyId: String) : AccountSays
    data object SignIn : AccountSays
    data object Deleted : AccountSays
    data object Gone : AccountSays
    data object TooNew : AccountSays
    data class Refused(val why: Refusal) : AccountSays

    /** Something was pressed here, and was not done. */
    data class Failed(val why: ListTrouble) : AccountSays
}

internal val SyncStatus.trouble: AccountSays?
    get() = when (this) {
        SyncStatus.NotSignedIn -> AccountSays.SignIn
        SyncStatus.Deleted -> AccountSays.Deleted
        SyncStatus.Gone -> AccountSays.Gone
        SyncStatus.TooNew -> AccountSays.TooNew
        is SyncStatus.Refused -> AccountSays.Refused(why)
        SyncStatus.Here, SyncStatus.Saved, SyncStatus.Saving, SyncStatus.Offline -> null
    }

/**
 * Says each thing once, when it starts. It stands until somebody has had time to read it and then presses anything, or until it
 * is no longer so.
 */
internal class AccountNews(private val now: () -> Long) {
    private val shown = MutableStateFlow<AccountSays?>(null)
    val says: StateFlow<AccountSays?> = shown.asStateFlow()
    private var since = 0L
    private var clashes = 0
    private var copyId: String? = null
    private var trouble: AccountSays? = null

    fun hear(page: PageState) {
        val before = trouble
        trouble = page.account?.status?.trouble
        if (trouble != before) {
            if (trouble != null) say(trouble) else if (shown.value == before) say(null)
        }
        val clashesNow = page.account?.clashes ?: clashes
        if (clashesNow > clashes) say(AccountSays.Clash)
        // A page that follows its account afresh counts from none again.
        clashes = clashesNow
        if (page.copyId != copyId) page.copyId?.let { say(AccountSays.KeptApart(it)) }
        copyId = page.copyId
    }

    fun say(next: AccountSays?) {
        shown.value = next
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
    }
}
