// Lists inside a sentence (docs/design/copy-catalog.md §8): the joins are common.list's messages, so
// a translated list reorders and rewords without a code change. A locale-aware list formatter (ICU4J's
// ListFormatter) is a later decision, taken with translations.

package crossy.ui

import crossy.ui.copy.Copy

internal object CopyLists {
    /** [parts] folded right to left with common.list.series: "a, b, c". Empty reads "". */
    fun series(parts: List<String>): String =
        if (parts.isEmpty()) "" else parts.dropLast(1).foldRight(parts.last()) { part, rest -> Copy.common.list.series(first = part, rest = rest) }

    /** A list of names: one stands alone, two join with common.list.two, more fold all but the last
     *  with common.list.series and close with common.list.last ("Ana, Ben, and Cleo"). Empty reads "". */
    fun names(names: List<String>): String = when (names.size) {
        0 -> ""
        1 -> names[0]
        2 -> Copy.common.list.two(first = names[0], second = names[1])
        else -> Copy.common.list.last(rest = series(names.dropLast(1)), last = names.last())
    }
}
