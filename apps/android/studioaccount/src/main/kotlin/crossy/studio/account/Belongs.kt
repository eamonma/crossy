// Which puzzles a maker sees, and what a puzzle's row on the phone says is left to do for it. Pure, and the twin of
// apps/web/src/studio/account/belongs.ts.
package crossy.studio.account

internal enum class AccountWork { SAVE, REMOVE, RESTORE }

/** What the copy here does when the account's trash has the puzzle, or no longer does: as another device did. */
internal sealed interface Follow {
    data class Deleted(val at: Long) : Follow
    data object Kept : Follow
}

internal fun DevicePuzzle.isOf(maker: String?): Boolean = maker != null && account?.owner == maker

/** Whether whoever is here may see it at all: it is theirs, or nobody's. */
internal fun DevicePuzzle.isShownTo(who: MakerSession): Boolean = account == null || isOf(who.account)

/** What the account has to be told about a puzzle that is not open. */
internal fun DevicePuzzle.workFor(who: MakerSession): AccountWork? {
    val account = account?.takeIf { !it.isGone && isOf(who.account) } ?: return null
    return when {
        deletedAt != null -> if (account.isDeleted) null else AccountWork.REMOVE
        account.isDeleted -> AccountWork.RESTORE
        account.saved == revision -> null
        else -> if (account.revision != null || who.mayStart) AccountWork.SAVE else null
    }
}

/**
 * Another device deleted this puzzle or brought it back, so the copy here goes the same way. Null: no news, or the maker has
 * done something here since that the account has not heard yet, and that comes first.
 */
internal fun DevicePuzzle.trashNews(kept: List<ListedPuzzle>, deleted: List<ListedPuzzle>): Follow? {
    val account = account?.takeIf { it.isDeleted == (deletedAt != null) } ?: return null
    if (account.isDeleted) return if (kept.any { it.id == id }) Follow.Kept else null
    val at = deleted.firstOrNull { it.id == id }?.deletedAt
    return if (at != null && account.saved == revision) Follow.Deleted(at) else null
}

private fun shown(listed: ListedPuzzle) = ShownPuzzle(
    listed.id, listed.summary, listed.createdAt, listed.savedAt, listed.deletedAt, isPublished = listed.isPublished,
)

private fun shown(row: DevicePuzzle, listed: ListedPuzzle?, who: MakerSession): ShownPuzzle {
    val puzzle = ShownPuzzle(
        row.id, row.summary, row.createdAt, row.savedAt, row.deletedAt, isPublished = row.account?.isPublished == true,
    )
    val account = row.account
    return when {
        account == null || account.isGone ->
            puzzle.copy(canSaveToAccount = who.keepsIn != null, isGoneFromAccount = account != null)
        // Until the account has listed it, what this phone last heard.
        listed == null -> puzzle
        // Another device has saved it since, and nothing here is waiting to be sent.
        account.saved == row.revision && listed.revision > (account.revision ?: 0) -> shown(listed)
        else -> puzzle.copy(isPublished = listed.isPublished)
    }
}

/** One shelf of what one maker sees: what is here and theirs or nobody's, and what is only there. The latest comes first. */
internal fun shelfOf(
    shelf: Shelf, here: List<DevicePuzzle>, there: List<ListedPuzzle>, who: MakerSession,
): List<ShownPuzzle> {
    val listed = there.associateBy { it.id }
    val known = here.map { it.id }.toSet()
    val shownHere = here.filter { (it.deletedAt != null) == (shelf == Shelf.DELETED) && it.isShownTo(who) }
        .map { shown(it, listed[it.id], who) }
    val onlyThere = there.filter { it.id !in known }.map(::shown)
    return (shownHere + onlyThere).sortedWith(compareByDescending<ShownPuzzle> { it.deletedAt ?: it.savedAt }.thenBy { it.id })
}
