// Puzzles kept in the maker's account as well as on the phone (design/studio/ARCHITECTURE.md, section 4.3), in the Studio's
// own terms: nothing in this file knows of a route or a status code. The twin of apps/web/src/studio/contracts/account.ts.
// Times are milliseconds since 1970.
package crossy.studio.account

import crossy.studio.StudioDocument

/** A document as the account has it, and the account's save counter for it. */
data class Held(val revision: Int, val document: StudioDocument)

/** Any call can meet these. */
sealed interface NoAnswer {
    /** Nothing was heard, so the call may have landed. The account can say how long to wait. */
    data class Offline(val retryAfter: Long? = null) : NoAnswer
    data object NotSignedIn : NoAnswer
}

/** What a call that is not about one puzzle's document comes back with. */
sealed interface Reply<out T> {
    data class Said<T>(val answer: T) : Reply<T>
    data class None(val why: NoAnswer) : Reply<Nothing>
}

/** Why the account will not take a document. Sending the same one again would not help. */
enum class Refusal {
    TOO_LARGE,

    /** The account holds as many puzzles as it can. */
    TOO_MANY,
    OTHER,
}

/** What the account says to a call about one puzzle. */
sealed interface AccountAnswer {
    /** Also for a document the account already holds, so any save can be sent again. */
    data class Saved(val revision: Int) : AccountAnswer

    /** Another save landed first. Nothing was written. */
    data object ChangedElsewhere : AccountAnswer
    data class Opened(val held: Held, val savedAt: Long, val createdAt: Long) : AccountAnswer

    /** Still at the revision the caller named. */
    data object Unchanged : AccountAnswer

    /** To the trash, or out of it. */
    data object Removed : AccountAnswer
    data object Restored : AccountAnswer

    /** In the account's trash. Nothing was written. */
    data object Deleted : AccountAnswer

    /** The account has no such puzzle, not even in its trash. */
    data object Gone : AccountAnswer

    /** This app and the account disagree about the format: a newer app is needed. */
    data object TooNew : AccountAnswer
    data class Refused(val why: Refusal) : AccountAnswer
    data class None(val why: NoAnswer) : AccountAnswer
}

enum class Shelf { KEPT, DELETED }

/**
 * One maker's puzzles in their account. Every call answers, in a bounded time, and never throws, and any of them can be
 * repeated.
 */
interface AccountPort {
    /** Every puzzle, or every one in the trash. */
    suspend fun list(shelf: Shelf): Reply<List<ListedPuzzle>>

    /** `known`: the revision the caller has, if any. */
    suspend fun open(id: String, known: Int?): AccountAnswer

    /** The id is the phone's, so a puzzle can start offline. */
    suspend fun create(id: String, document: StudioDocument): AccountAnswer

    /** `keepPrevious`: keep the document this one replaces as a version, in the same step. */
    suspend fun save(id: String, document: StudioDocument, from: Int, keepPrevious: Boolean): AccountAnswer
    suspend fun remove(id: String): AccountAnswer
    suspend fun restore(id: String): AccountAnswer
}

/** Two sets of changes to one document. Null, a clash, is when they touch the same entry (INV-S7). */
typealias Merge = (base: StudioDocument, mine: StudioDocument, theirs: StudioDocument) -> StudioDocument?

/** Where the open puzzle stands with the account. */
sealed interface SyncStatus {
    /** Never put in the account, though this maker's new puzzles go there. */
    data object Here : SyncStatus
    data object Saved : SyncStatus
    data object Saving : SyncStatus

    /** There are changes the account does not have. They are on the phone, and go by themselves. */
    data object Offline : SyncStatus
    data object NotSignedIn : SyncStatus

    /** Deleted in the account, from another device. This phone keeps its copy. */
    data object Deleted : SyncStatus

    /**
     * It was in the account and is not any more. This phone keeps its copy for the same maker, and never puts it back by
     * itself: they may have deleted the account.
     */
    data object Gone : SyncStatus
    data object TooNew : SyncStatus
    data class Refused(val why: Refusal) : SyncStatus
}

data class SyncNotice(
    val status: SyncStatus,
    /** Clashes since the puzzle was opened. The other copy of each is kept as a version. */
    val clashes: Int,
    /** The account has some copy of the puzzle, this one or an earlier one. */
    val isThere: Boolean,
    /** What the account holds, while that is everything there is here. */
    val held: Held?,
)
