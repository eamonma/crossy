// What waits for the reader in this room (design/solve/ASKING.md A11 to A15): who asked about which clue, kept
// by the read after every `welcome` and by the notices between. The marks are worked out from the app's own live
// board each time, so one goes the instant its clue is filled in and is back if a square is cleared. One about a
// clue that was filled in already stays until the reader has been on it (A13). Pure: the reads and the clock are
// the model's.

package crossy.ui.asks

import crossy.protocol.AskedNotice
import crossy.protocol.Asker
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.WireTime
import crossy.ui.RosterMember

data class AskBook(
    /** Newest first, and one for each person and clue. */
    val asks: List<ClueAsk> = emptyList(),
) {
    /** The read's answer takes the place of everything (A15). [since] are the notices that landed while the read
     *  was out, which it may not have. */
    fun replaced(list: List<ClueAsk>, since: List<ClueAsk> = emptyList()): AskBook =
        (list.reversed() + since).fold(AskBook()) { book, ask -> book.added(ask) }

    /** Asking the same again moves to the front and adds nothing (A12). */
    fun added(ask: ClueAsk): AskBook {
        val had = asks.firstOrNull { it.clue == ask.clue && it.by.userId == ask.by.userId }
        if (had != null && ask.time < had.time) return this
        val rest = if (had == null) asks else asks - had
        val at = rest.indexOfFirst { it.time <= ask.time }.takeIf { it >= 0 } ?: rest.size
        return AskBook(rest.take(at) + ask + rest.drop(at))
    }

    /** The reader has been on a clue and left it. What was asked about it while it was filled in goes, and the time
     *  of the latest is what the server is told. Null when there was none. */
    fun visited(clue: ClueName): Pair<AskBook, String>? {
        val over = asks.filter { it.clue == clue && it.wasFilled }
        return over.firstOrNull()?.let { AskBook(asks - over.toSet()) to it.askedAt }
    }

    /** Without whatever [isOver] says is. */
    fun without(isOver: (ClueAsk) -> Boolean): AskBook = if (asks.none(isOver)) this else AskBook(asks.filterNot(isOver))

    /** Whether somebody asked about a clue as it stood filled in. */
    fun waitsFilled(clue: ClueName): Boolean = asks.any { it.clue == clue && it.wasFilled }

    /** The marks. An ask about a clue the puzzle does not have marks nothing. */
    fun marks(clues: AskClues, filled: Set<Int>, roster: List<RosterMember>): Map<ClueName, AskMark> {
        val people = LinkedHashMap<ClueName, MutableList<RosterMember>>()
        for (ask in asks) {
            val clue = clues.of(ask.clue) ?: continue
            if (!ask.wasFilled && clue.isFilledIn(filled)) continue
            people.getOrPut(ask.clue) { mutableListOf() } += ask.by.askFace(roster)
        }
        return people.mapValues { AskMark(it.value) }
    }
}

private val ClueAsk.time: Long get() = WireTime.milliseconds(askedAt) ?: 0

/** As the room knows whoever asked. A name nobody knows is `common.someone`. */
internal fun AskedNotice.ask(roster: List<RosterMember>): ClueAsk {
    val known = roster.firstOrNull { it.userId == by }
    return ClueAsk(clue, text = "", Asker(by, known?.displayName, known?.avatarUrl, slot = null), askedAt, wasFilled)
}

/** One clue's mark: everybody who asked about it, the latest first. */
data class AskMark(val people: List<RosterMember>) {
    /** Three at most, and then a number (A12). */
    val shown: List<RosterMember> get() = people.take(FACES)
    val more: Int get() = people.size - shown.size
    val names: String get() = AskWords.names(people)

    companion object {
        const val FACES = 3
    }
}
