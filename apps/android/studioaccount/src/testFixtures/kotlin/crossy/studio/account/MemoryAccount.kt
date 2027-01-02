package crossy.studio.account

import crossy.studio.StudioDocument

/** How a call gets there and back. `deliver` may run late, twice, or never. Null: its answer came. */
typealias Carry = suspend (deliver: () -> Unit) -> NoAnswer?

val CARRIED: Carry = { deliver ->
    deliver()
    null
}

/**
 * The accounts of a server that is not there. It keeps the rules the real one keeps: a save names the revision it replaces,
 * the same document again is already saved, and a puzzle in the trash takes no save.
 */
class MemoryAccount(val now: () -> Long) {
    data class Kept(
        val owner: String,
        val revision: Int,
        val document: StudioDocument,
        val createdAt: Long,
        val savedAt: Long,
        val deletedAt: Long? = null,
        val isPublished: Boolean = false,
        /** Documents a clash replaced. */
        val versions: List<StudioDocument> = emptyList(),
    )

    val puzzles = mutableMapOf<String, Kept>()

    /** Why it takes no puzzle more. What is there can still be saved. */
    var refusal: Refusal? = null

    /** Every puzzle it was asked to take, in order. */
    val offered = mutableListOf<String>()

    fun change(id: String, to: (Kept) -> Kept) {
        puzzles[id] = to(puzzles.getValue(id))
    }

    fun port(owner: String, carry: Carry = CARRIED): AccountPort = Port(owner, carry)

    private inner class Port(private val owner: String, private val carry: Carry) : AccountPort {
        private suspend fun ask(answer: () -> AccountAnswer): AccountAnswer {
            var heard: AccountAnswer = AccountAnswer.None(NoAnswer.Offline())
            return carry { heard = answer() }?.let(AccountAnswer::None) ?: heard
        }

        /** To a puzzle of this maker's. */
        private suspend fun askOf(id: String, answer: (Kept) -> AccountAnswer): AccountAnswer =
            ask { puzzles[id]?.takeIf { it.owner == owner }?.let(answer) ?: AccountAnswer.Gone }

        override suspend fun list(shelf: Shelf): Reply<List<ListedPuzzle>> {
            var rows = emptyList<ListedPuzzle>()
            val why = carry {
                rows = puzzles.filterValues { it.owner == owner && (it.deletedAt != null) == (shelf == Shelf.DELETED) }
                    .map { (id, kept) ->
                        ListedPuzzle(
                            id, PuzzleSummary.of(kept.document), kept.revision, kept.createdAt, kept.savedAt, kept.deletedAt,
                            kept.isPublished,
                        )
                    }
            }
            return if (why != null) Reply.None(why) else Reply.Said(rows)
        }

        override suspend fun open(id: String, known: Int?) = askOf(id) { kept ->
            when {
                kept.deletedAt != null -> AccountAnswer.Deleted
                kept.revision == known -> AccountAnswer.Unchanged
                else -> AccountAnswer.Opened(Held(kept.revision, kept.document), kept.savedAt, kept.createdAt)
            }
        }

        override suspend fun create(id: String, document: StudioDocument) = ask {
            val kept = puzzles[id]
            if (kept == null) {
                offered += id
                refusal?.let { return@ask AccountAnswer.Refused(it) }
                puzzles[id] = Kept(owner, 1, document, now(), now())
                return@ask AccountAnswer.Saved(1)
            }
            when {
                kept.owner != owner -> AccountAnswer.Refused(Refusal.OTHER)
                kept.deletedAt != null -> AccountAnswer.Deleted
                kept.document == document -> AccountAnswer.Saved(kept.revision)
                else -> AccountAnswer.ChangedElsewhere
            }
        }

        override suspend fun save(id: String, document: StudioDocument, from: Int, keepPrevious: Boolean) = askOf(id) { kept ->
            when {
                kept.deletedAt != null -> AccountAnswer.Deleted
                kept.document == document -> AccountAnswer.Saved(kept.revision)
                kept.revision != from -> AccountAnswer.ChangedElsewhere
                else -> {
                    val versions = if (keepPrevious) kept.versions + kept.document else kept.versions
                    puzzles[id] = kept.copy(revision = from + 1, document = document, savedAt = now(), versions = versions)
                    AccountAnswer.Saved(from + 1)
                }
            }
        }

        override suspend fun remove(id: String) = askOf(id) { kept ->
            puzzles[id] = kept.copy(deletedAt = kept.deletedAt ?: now())
            AccountAnswer.Removed
        }

        override suspend fun restore(id: String) = askOf(id) { kept ->
            val refusal = refusal
            if (kept.deletedAt != null && refusal != null) return@askOf AccountAnswer.Refused(refusal)
            puzzles[id] = kept.copy(deletedAt = null)
            AccountAnswer.Restored
        }
    }
}
