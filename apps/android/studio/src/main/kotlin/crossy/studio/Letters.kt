// Letters and the limits of a document (design/studio/ARCHITECTURE.md, section 8). ASCII only, character by character
// (INV-1). Lengths are in UTF-16 units, as every reader of a document counts them.
package crossy.studio

/** The most a document holds (check D10). Generous: they stop a runaway file, not a maker. */
internal object Limits {
    /** Rows and columns. */
    const val SIDE = 50
    /** An entry of 50 rebus squares. */
    const val LETTERS = 500
    const val LINE = 200
    const val CLUE = 1_000
    const val PARAGRAPH = 5_000
    const val NOTES = 50_000
    const val CLUES = 100
    const val ANSWERS = 5_000
    const val EXCLUDED = 20_000
    const val WORD_LISTS = 20
    const val ID = 64
    /** What is kept of a file, written out as JSON, and how deep it goes. */
    const val KEPT = 200_000
    const val KEPT_DEPTH = 12
    /** Letters in one square. */
    const val FILL = 10
}

private fun isLetter(c: Char) = c in 'A'..'Z' || c in '0'..'9'

/** The letters a written answer spells: "ice cream" is ICECREAM. ASCII only (INV-1). */
internal fun lettersOf(written: String): String =
    written.map { if (it in 'a'..'z') it - 0x20 else it }.filter(::isLetter).joinToString("")

/** One square's letters: PROTOCOL.md section 4's values. */
internal fun isFill(text: String): Boolean = text.length in 1..Limits.FILL && text.all(::isLetter)

/** What an answer record is kept under, and what an excluded word is. */
internal fun isLetters(text: String): Boolean = text.length in 2..Limits.LETTERS && text.all(::isLetter)

/** Cut to a length, never through the middle of a character's pair. */
internal fun cut(text: String, length: Int): String {
    if (text.length <= length) return text
    return text.take(if (length > 0 && text[length - 1].isHighSurrogate()) length - 1 else length)
}

/** White space as JavaScript's `\s` and `trim` have it, which is what the other readers use. Kotlin's own differs. */
internal fun isSpace(c: Char): Boolean = when (c.code) {
    in 0x09..0x0D, 0x20, 0xA0, 0x1680, in 0x2000..0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true
    else -> false
}
internal fun trimmed(text: String): String = text.trim(::isSpace)
