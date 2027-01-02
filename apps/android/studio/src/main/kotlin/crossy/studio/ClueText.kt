// A clue's text: its one form, which of an answer's clues is shown, and how it reads with today's numbers. The twin of
// packages/studio/src/clue.ts.
package crossy.studio

/**
 * Clue text in its one form (check D8), PROTOCOL.md section 12's run laws 3 to 5: no empty run, styles in order, and
 * neighbours with the same styles joined. Spaces are left alone; publishing trims them.
 */
internal fun normalParts(parts: List<CluePart>): List<CluePart> {
    val out = mutableListOf<CluePart>()
    var left = Limits.CLUE
    for (part in parts) {
        if (part !is CluePart.Text) {
            out += part
            continue
        }
        val kept = cut(part.text, left)
        left -= kept.length
        if (kept.isEmpty()) continue
        val styles = CluePart.STYLES.filter { it in part.styles }
        val last = out.lastOrNull()
        if (last is CluePart.Text && last.styles == styles) out[out.lastIndex] = last.copy(text = last.text + kept)
        else out += CluePart.Text(kept, styles)
    }
    return out
}

/** No text and no reference: a clue being typed, not one anybody can read. */
private val Clue.isBlank: Boolean get() = parts.all { it is CluePart.Text && trimmed(it.text).isEmpty() }

/**
 * The clue an answer has: the final one, else the first the maker accepted, else the first. A blank one is no clue. A final
 * clue emptied to be typed again is no clue either: another candidate never stands in for it.
 */
internal val AnswerRecord.shownClue: Clue?
    get() {
        val clues = clues
        clues.firstOrNull { it.id == final }?.let { return if (it.isBlank) null else it }
        val written = clues.filterNot { it.isBlank }
        return written.firstOrNull { it.isAccepted } ?: written.firstOrNull()
    }

/**
 * The answer's count: "3,5" for ice cream, "2-4" for no-show. The maker's own, else worked out from the answer as written;
 * none when nobody has written it down.
 */
internal val AnswerRecord.count: String?
    get() {
        val own = trimmed(trimmed(enumeration.orEmpty()).let { if (bracketed.matches(it)) it.substring(1, it.length - 1) else it })
        return own.ifEmpty { written?.let(::countOf) }
    }
private val bracketed = Regex("\\([^\\n\\r\\u2028\\u2029]*\\)")

/** Each word's length, with a hyphen where the answer has one and a comma where it has a space. */
private fun countOf(written: String): String {
    val out = StringBuilder()
    var length = 0
    // What stands between the word before and the next one: any space among it makes it a space.
    var gap = ""
    for (c in written) {
        when {
            c in 'A'..'Z' || c in 'a'..'z' || c in '0'..'9' -> {
                if (length > 0 && gap.isNotEmpty()) {
                    out.append(length).append(gap)
                    length = 0
                }
                gap = ""
                length += 1
            }
            isSpace(c) -> gap = ","
            // The hyphen, and the dashes from U+2010 to U+2015.
            c == '-' || c in '‐'..'―' -> if (gap.isEmpty()) gap = "-"
        }
    }
    if (length > 0) out.append(length)
    return out.toString()
}

/** A part as the words a solver reads: a reference with today's number, or "?" for an entry that has gone. */
internal fun wordsOf(part: CluePart, numberAt: (Place) -> Int?): String = when (part) {
    is CluePart.Text -> part.text
    is CluePart.Reference -> {
        val number = part.place?.let(numberAt)?.toString() ?: "?"
        when {
            part.isShort -> number
            part.place?.dir == Dir.ACROSS -> "$number Across"
            else -> "$number Down"
        }
    }
}
