// Which word a clear tap on the endgame's board opens (design/post-game/ENDGAME-SURFACE.md section
// 2.7). Pure: the square, the words a tap can open, the row under the line and the open word in, a
// word out. The play and the list both read it. Twin of apps/web/src/endgame/wordPick.ts but for
// rule 4.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.store.endgame.LogRow
import crossy.store.endgame.RowWord
import crossy.store.endgame.wordKey

/**
 * The word a clear tap on `cell` opens, by the first rule that applies:
 *
 * 1. the same square again (`tapped`) while the word it opened (`open`) is open: the crossing word;
 * 2. a square in the word under the line (`line`): that word; a pick on the line whose lit squares
 *    hold the square opens the first word its sentences name through it;
 * 3. a word open: the square's word in the same direction;
 * 4. a first touch: across, else the one word there (Android keeps across first; section 2.7, open
 *    question 2).
 *
 * `words` are the words a tap can open. `line` is null while a word is open. `tapped` is the square
 * that opened `open`, and goes when the word closes.
 */
internal fun boardWord(cell: Int, words: List<RowWord>, line: LogRow?, open: ClueRef?, tapped: Int?): RowWord? {
    val through = words.filter { cell in it.cells }
    if (through.isEmpty()) return null
    fun named(clue: ClueRef): RowWord? = through.firstOrNull { wordKey(it.clue) == wordKey(clue) }

    if (open != null && tapped == cell) {
        named(open)?.let { current -> return through.firstOrNull { it.clue.direction != open.direction } ?: current }
    }
    when (line) {
        is LogRow.Word -> line.words.firstNotNullOfOrNull { named(it.clue) }?.let { return it }
        is LogRow.Pick -> if (cell in line.pick.pick.cells) line.pick.clues.firstNotNullOfOrNull(::named)?.let { return it }
        else -> Unit
    }
    if (open != null) through.firstOrNull { it.clue.direction == open.direction }?.let { return it }
    return through.firstOrNull { it.clue.direction == Direction.ACROSS } ?: through.first()
}
