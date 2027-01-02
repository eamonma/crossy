// Puzzles in a list, on this phone and in an account.
package crossy.studio.account

import crossy.studio.Square
import crossy.studio.StudioDocument
import crossy.studio.Unlogged
import kotlinx.serialization.Serializable

/**
 * The small picture of a grid and the title, worked out when a puzzle is saved so a list never reads whole documents.
 */
@Serializable
data class PuzzleSummary(
    /** Empty when the maker has not named it. */
    val title: String,
    val rows: Int,
    val cols: Int,
    /** Black squares. */
    val blocks: List<Int>,
    /** Squares with a letter, and how many could have one. */
    val filled: List<Int>,
    val openSquares: Int,
) : Unlogged() {
    companion object {
        fun of(document: StudioDocument): PuzzleSummary {
            fun indexes(test: (Square) -> Boolean) = document.squares.indices.filter { test(document.squares[it]) }
            val blocks = indexes { !it.isOpen }
            return PuzzleSummary(
                title = document.title.trim(),
                rows = document.rows,
                cols = document.cols,
                blocks = blocks,
                filled = indexes { it.fill != null },
                openSquares = document.squares.size - blocks.size,
            )
        }
    }
}

/** A puzzle as the account lists it. */
data class ListedPuzzle(
    val id: String,
    val summary: PuzzleSummary,
    val revision: Int,
    val createdAt: Long,
    val savedAt: Long,
    val deletedAt: Long? = null,
    /** Published, and a room can be started on it. */
    val isPublished: Boolean = false,
)

/** What the phone's list keeps beside each puzzle that belongs to an account. */
data class AccountMark(
    val owner: String,
    /** The account's revision, once it has one. */
    val revision: Int? = null,
    /** The phone's revision that the account has. Another number, or null, is work to send. */
    val saved: Int? = null,
    /** The account has it in the trash. */
    val isDeleted: Boolean = false,
    /** The account no longer has it. It is still its owner's, and only they see it here. */
    val isGone: Boolean = false,
    /** People could start a room on it, when this phone last heard. */
    val isPublished: Boolean = false,
)

/** A puzzle on this phone, whoever's it is. */
data class DevicePuzzle(
    val id: String,
    val summary: PuzzleSummary,
    /** The phone's own save counter. */
    val revision: Int,
    val createdAt: Long,
    val savedAt: Long,
    /** When it was deleted. It can be restored for 30 days after. */
    val deletedAt: Long? = null,
    /** Null: this puzzle is on this phone only. */
    val account: AccountMark? = null,
)

/** Why what is on this phone is not in the account of the maker it belongs to. */
enum class Waits {
    /** It is on its way. */
    SENDING,

    /** The account cannot be reached. It goes by itself. */
    OFFLINE,

    /** The account does not take this phone's sign-in. */
    SIGN_IN,
    TOO_LARGE,
    TOO_MANY,
    REFUSED,

    /** A newer app has changed it there. */
    TOO_NEW,

    /** Another device deleted it, and there is work here that the account never had. */
    DELETED,
}

/** A row of the maker's list, wherever the puzzle is. */
data class ShownPuzzle(
    val id: String,
    val summary: PuzzleSummary,
    val createdAt: Long,
    val savedAt: Long,
    val deletedAt: Long?,
    /** On this phone only, and the maker can save it to their account. */
    val canSaveToAccount: Boolean = false,
    /** As this phone last heard, from the account or from publishing it here. */
    val isPublished: Boolean = false,
    /** It was in this maker's account and is not any more. */
    val isGoneFromAccount: Boolean = false,
    /** Null: nothing here waits, or there is no account it goes to. */
    val waits: Waits? = null,
)
