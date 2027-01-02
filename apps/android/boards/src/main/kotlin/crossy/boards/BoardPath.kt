// A path's words: `M`, `L`, `Q`, `C` and `Z`, absolute, each written out.
package crossy.boards

import kotlin.math.abs

/** A path that could not be read has no words, and keeps its number in its drawing. */
data class BoardPath(val words: List<Word>) {
    /** One letter and its numbers, two to a point. */
    data class Word(val letter: Char, val numbers: List<Double>)

    override fun toString(): String =
        words.joinToString(" ") { word -> word.letter + word.numbers.joinToString(" ") { written(it).toString() } }

    companion object {
        private val NUMBERS = mapOf('M' to 2, 'L' to 2, 'Q' to 4, 'C' to 6, 'Z' to 0)
        private const val FARTHEST = 100_000.0

        /** Digits, and no more than one point with digits on both sides of it. */
        private val NUMBER = Regex("""-?[0-9]+(\.[0-9]+)?""")
        private val LETTER = Regex("[A-Za-z]")

        /** What a drawing's numbers are kept to: a tenth of a unit, which is a thousandth of a square, a fifth of a
         *  pixel at the closest zoom there is. */
        private const val TENTHS = 10

        /** Null where anything in it is not understood. Its numbers are kept to one part in [places]. */
        fun of(text: String, places: Int = TENTHS): BoardPath? {
            val letters = LETTER.findAll(text).toList()
            if (letters.firstOrNull()?.value != "M" || !text.take(letters.first().range.first).all(::isSpace)) return null
            val words = letters.mapIndexed { i, letter ->
                val end = letters.getOrNull(i + 1)?.range?.first ?: text.length
                word(letter.value.single(), text.substring(letter.range.last + 1, end), places) ?: return null
            }
            return BoardPath(words)
        }

        private fun word(letter: Char, rest: String, places: Int): Word? {
            val numbers = rest.split { isSpace(it) || it == ',' }.map { number(it) ?: return null }
            return if (numbers.size == NUMBERS[letter]) Word(letter, numbers.map { rounded(it, places) }) else null
        }

        private fun number(text: String): Double? =
            text.takeIf(NUMBER::matches)?.toDouble()?.takeIf { abs(it) <= FARTHEST }

        private fun String.split(isBetween: (Char) -> Boolean): List<String> =
            map { if (isBetween(it)) ' ' else it }.joinToString("").split(' ').filter(String::isNotEmpty)
    }
}

/** What a browser takes off the ends of a text. */
fun isSpace(char: Char): Boolean = (char.isWhitespace() && char !in '\u001C'..'\u001F') || char == '﻿'
