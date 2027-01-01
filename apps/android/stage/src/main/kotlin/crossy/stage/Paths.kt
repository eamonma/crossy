// A path's words: `M`, `L`, `Q`, `C` and `Z`, absolute, each written out. packages/boards/src/paths.ts in Kotlin.

package crossy.stage

import kotlin.math.abs

object StagePath {
    /** One letter and its numbers. */
    data class Word(val letter: Char, val numbers: List<Double>)

    private val COUNT = mapOf('M' to 2, 'L' to 2, 'Q' to 4, 'C' to 6, 'Z' to 0)
    private const val FARTHEST = 100_000.0
    private val NUMBER = Regex("""-?[0-9]+(\.[0-9]+)?""")

    /** Null where anything in it is not understood. */
    fun words(path: String): List<Word>? {
        val said = path.trim(::isSpace)
        val words = ArrayList<Word>()
        var at = 0
        while (at < said.length) {
            val end = (at + 1 until said.length).firstOrNull { isLetter(said[it]) } ?: said.length
            words += word(said[at], said.substring(at + 1, end)) ?: return null
            at = end
        }
        return words.takeIf { it.firstOrNull()?.letter == 'M' }
    }

    private fun word(letter: Char, rest: String): Word? {
        val said = rest.map { if (isSpace(it) || it == ',') ' ' else it }.joinToString("").split(' ').filter { it.isNotEmpty() }
        if (said.size != COUNT[letter] || !said.all(NUMBER::matches)) return null
        return Word(letter, said.map { it.toDouble() }).takeIf { word -> word.numbers.all { abs(it) <= FARTHEST } }
    }

    internal fun text(words: List<Word>): String =
        words.joinToString(" ") { word -> word.letter + word.numbers.joinToString(" ", transform = ::written) }
}
