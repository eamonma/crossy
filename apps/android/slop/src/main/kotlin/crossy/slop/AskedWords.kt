// What a person may type (PROTOCOL.md section 12e, "Words"), pinned by the `asked` cases of
// vectors/slop/words.json; the twin of `askedWords` in packages/protocol/src/slop/words.ts.

package crossy.slop

import java.text.Normalizer

public sealed interface AskedWords {
    /** In the one form they are kept in. */
    public data class Taken(val words: String) : AskedWords {
        override fun toString(): String = "Taken"
    }
    public data class Not(val no: No) : AskedWords

    public enum class No(public val key: String) { SHORT("short"), LONG("long"), CHARACTERS("characters") }

    public companion object {
        /** In code points, which is what the database counts. */
        public const val FEWEST: Int = 3
        public const val MOST: Int = 140

        public fun read(typed: String): AskedWords {
            val kept = tidied(typed).let { if (it.lastOrNull() == SPACE) it.dropLast(1) else it }
            return when {
                kept.any(::isDisallowed) -> Not(No.CHARACTERS)
                kept.count { !isZeroWidth(it) } < FEWEST -> Not(No.SHORT)
                kept.size > MOST -> Not(No.LONG)
                else -> Taken(buildString { kept.forEach(::appendCodePoint) })
            }
        }

        /** How long they are, as they would be sent. */
        public fun count(typed: String): Int = tidied(typed).let { if (it.lastOrNull() == SPACE) it.size - 1 else it.size }

        /** Too few words for much of a puzzle. */
        public fun isVague(typed: String): Boolean = (read(typed) as? Taken)?.words?.split(' ')?.let { it.size < 3 } ?: false

        private const val SPACE = 0x20

        /** Code points, composed. Space, tab and line breaks: none at the start, one inside, and one left at
         *  the end. */
        private fun tidied(typed: String): List<Int> {
            val kept = ArrayList<Int>()
            for (point in Normalizer.normalize(typed, Normalizer.Form.NFC).codePoints()) {
                if (!isSpace(point)) kept += point else if (kept.isNotEmpty() && kept.last() != SPACE) kept += SPACE
            }
            return kept
        }

        /** Tab, the two line breaks and `COLLAPSIBLE_WHITESPACE` in packages/protocol/src/display-name.ts. */
        private fun isSpace(point: Int): Boolean = when (point) {
            0x09, 0x0A, 0x0D, 0x20, 0xA0, 0x1680, in 0x2000..0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000 -> true
            else -> false
        }

        /** A control, or a character that turns text round to read as something else. */
        private fun isDisallowed(point: Int): Boolean =
            point in 0x00..0x1F || point in 0x7F..0x9F || point in 0x202A..0x202E || point in 0x2066..0x2069
        private fun isZeroWidth(point: Int): Boolean = point in 0x200B..0x200D || point == 0x2060 || point == 0xFEFF
    }
}
