// The names that an event can say, in the one form they are kept in. A prop's are not here: they are the show's own.

package crossy.stage

import crossy.boards.isSpace

internal object StageName {
    private val MANY = setOf("letters", "squares", "cells")
    private val ONE = setOf("letter", "square", "cell")

    fun prop(n: Int): String = "prop $n"

    /** Null for what names nobody on any board. */
    fun of(said: String): String? {
        val words = words(said)
        val first = words.firstOrNull()
        val isName = when (words.size) {
            1 -> first in MANY || first == "board"
            3 -> {
                if ((first == "letters" || first == "cells") && words[1] == "of" && isAnswer(words[2])) return "$first of ${upper(words[2])}"
                first in ONE && isCount(words[1]) && isCount(words[2])
            }
            4 -> first in MANY && words[1] == "in" && (words[2] == "row" || words[2] == "column") && isCount(words[3])
            else -> false
        }
        return if (isName) words.joinToString(" ") else null
    }

    private fun words(said: String): List<String> =
        said.map { if (isSpace(it)) ' ' else it }.joinToString("").split(' ').filter { it.isNotEmpty() }

    private fun isCount(text: String): Boolean = text.length in 1..2 && text.all { it in '0'..'9' }

    private fun isAnswer(text: String): Boolean = text.length in 2..25 && text.all { it in 'A'..'Z' || it in 'a'..'z' }

    /** Of ASCII alone (INV-1). */
    private fun upper(text: String): String = text.map { if (it in 'a'..'z') it - 32 else it }.joinToString("")
}
