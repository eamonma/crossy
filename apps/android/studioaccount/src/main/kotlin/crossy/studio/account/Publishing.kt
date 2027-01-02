// Publishing a puzzle and starting rooms on it (design/studio/ARCHITECTURE.md, section 5), in the Studio's own terms: no
// route, status code or header. The twin of apps/web/src/studio/contracts/publishing.ts and publishing/view.ts.
package crossy.studio.account

import crossy.studio.Problem
import crossy.studio.StudioDocument
import java.util.UUID

/** One published copy. It never changes but to be withdrawn. */
data class PublishedEdition(
    /** 1, 2, 3 in one puzzle. The highest is the one new rooms play, unless it is withdrawn. */
    val number: Int,
    /** What a room is started on. Two editions with the same content share one. */
    val puzzleId: String,
    /** The account's revision that was published. */
    val revision: Int,
    val publishedAt: Long,
    val withdrawnAt: Long?,
)

data class Room(
    val gameId: String,
    /** Lets another person in, on the end of the room's link. */
    val code: String,
)

sealed interface PublishAnswer {
    /** The latest edition may have been this puzzle already, and none was added then. */
    data class Published(val edition: PublishedEdition) : PublishAnswer

    /** The account holds a later revision. Nothing was published. */
    data object MovedOn : PublishAnswer

    /** The account found errors in what it holds. */
    data object NotReady : PublishAnswer

    /** Too many in the last hour. Nothing was published. */
    data object TooOften : PublishAnswer

    /** The maker may not publish a first edition. */
    data object NotAllowed : PublishAnswer
    data object TooNew : PublishAnswer

    /** The puzzle is in the account's trash. */
    data object Deleted : PublishAnswer

    /** The account no longer has it. */
    data object Gone : PublishAnswer
}

/** What the account has to say of a puzzle it may no longer have. */
sealed interface Found<out T> {
    data class There<T>(val value: T) : Found<T>

    /** The puzzle is in the account's trash. */
    data object Deleted : Found<Nothing>

    /** The account no longer has it. */
    data object Gone : Found<Nothing>
}

/** Null for any other answer, and for none. */
internal fun <T : Any> Reply<Found<T>>.found(): T? = ((this as? Reply.Said)?.answer as? Found.There)?.value

/** For one maker. Every call answers, in a bounded time, and never throws. */
interface PublishingPort {
    /**
     * Publish what the account holds at `revision`. `key` stands for one press of the button: the same key again answers with
     * the edition it made, so a press whose answer was lost is asked again.
     */
    suspend fun publish(id: String, revision: Int, key: UUID): Reply<PublishAnswer>

    /** Latest first, withdrawn ones too. */
    suspend fun editions(id: String): Reply<Found<List<PublishedEdition>>>

    /** The edition, withdrawn. Can be asked again: it stays withdrawn. */
    suspend fun withdraw(id: String, number: Int): Reply<Found<PublishedEdition>>

    /** The puzzle as it was when `revision` was published. Null: it was not kept. */
    suspend fun published(id: String, revision: Int): Reply<StudioDocument?>

    /**
     * Null: none can be started, since the edition was withdrawn or replaced. Not to be asked again after a lost answer: that
     * could make two. Look with `room` first.
     */
    suspend fun startRoom(puzzleId: String): Reply<Room?>

    /** The newest room the maker has going on this edition's puzzle. */
    suspend fun room(puzzleId: String): Reply<Room?>
}

/** Take back what people can start a room on, before the puzzle is deleted. False: the account could not be asked. */
suspend fun PublishingPort.withdrawLatest(id: String): Boolean {
    val editions = when (val found = (editions(id) as? Reply.Said)?.answer) {
        null, Found.Deleted -> return false
        Found.Gone -> return true
        is Found.There -> found.value
    }
    val latest = editions.firstOrNull()?.takeIf { it.withdrawnAt == null } ?: return true
    val withdrawn = (withdraw(id, latest.number) as? Reply.Said)?.answer
    return withdrawn is Found.There || withdrawn == Found.Gone
}

/** Why this puzzle cannot be published from here, whoever presses. */
enum class Hurdle {
    SIGNED_OUT,

    /** Signed in, without the Studio's feature. */
    NOT_ALLOWED,

    /** Not in the account, or not any more. Its maker can save it there. */
    HERE,

    /** In the account's trash. Its maker can restore it. */
    DELETED,
    OFFLINE,
    SIGN_IN_AGAIN,

    /** A newer app is needed. */
    NEWER,
    REFUSED,
}

/** Why the last thing asked for did not happen. */
sealed interface PublishStop {
    data class Met(val hurdle: Hurdle) : PublishStop

    /** Another device's changes met this phone's. The maker looks before they publish. */
    data object Clash : PublishStop

    /** The puzzle changed before the account had it. */
    data object MovedOn : PublishStop
    data object NotReady : PublishStop
    data object TooOften : PublishStop

    /** No room was started. */
    data object NoRoom : PublishStop
}

enum class PublishStep {
    SAVING,

    /** Asked, and not answered. */
    SENT,
}

sealed interface RoomState {
    /** Nobody has asked yet, or the asking is under way. */
    data object Looking : RoomState
    data object None : RoomState
    data object Starting : RoomState
    data class Open(val room: Room) : RoomState
}

/** What Publish has to say. */
sealed interface PublishView {
    data object Unknown : PublishView
    data class NotReady(val problems: List<Problem>) : PublishView
    data class Cannot(val hurdle: Hurdle) : PublishView
    data object Ready : PublishView
    data class Busy(val step: PublishStep) : PublishView
    data class Published(val edition: PublishedEdition) : PublishView

    /** Published, and not what is here now. The problems stop the changes being published. */
    data class Changed(val edition: PublishedEdition, val problems: List<Problem>) : PublishView
    data class Withdrawn(val edition: PublishedEdition, val problems: List<Problem>) : PublishView
}

/** Where an open puzzle's publishing stands. */
data class PublishingState(
    /** Latest first. Null: not known yet. */
    val editions: List<PublishedEdition>? = null,
    val publishing: PublishStep? = null,
    val isWithdrawing: Boolean = false,
    /** Of the latest edition, unless it is withdrawn. */
    val room: RoomState = RoomState.Looking,
    val stop: PublishStop? = null,
    /** Something is waiting for an answer, and why it has none. */
    val trouble: NoAnswer? = null,
    /** Why the puzzle cannot be published from here. Null: nothing about who is here, or where it is. */
    val hurdle: Hurdle? = null,
    /** `printOf` what people solve now. Null: not known. */
    internal val print: String? = null,
) {
    /** What Publish has to say of a puzzle with these errors, whose `printOf` is `here`. */
    fun view(errors: List<Problem>, here: String?): PublishView {
        val latest = editions?.firstOrNull()
        return when {
            publishing != null -> PublishView.Busy(publishing)
            latest?.withdrawnAt != null -> PublishView.Withdrawn(latest, errors)
            latest != null ->
                if (print == null || print == here) PublishView.Published(latest) else PublishView.Changed(latest, errors)
            errors.isNotEmpty() -> PublishView.NotReady(errors)
            hurdle != null -> PublishView.Cannot(hurdle)
            else -> if (editions == null) PublishView.Unknown else PublishView.Ready
        }
    }
}
