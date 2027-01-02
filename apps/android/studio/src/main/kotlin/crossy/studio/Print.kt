// A puzzle as people would solve it, as one short string, to tell whether that has changed since it was published. What is
// private to the maker is not in it: a note, a draft or a setting changes nothing here (INV-S12). The twin of
// apps/web/src/studio/publishing/print.ts over `compile` in packages/studio/src/publish.ts, pinned by the `compiled` of
// vectors/studio/publish.json. Publishing itself is the server's; nothing but the string leaves this file.
package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

/** Null when the puzzle has errors, so there is nothing people would solve. The website gives the same string. */
fun printOf(document: StudioDocument): String? = compiled(document)?.let { hashOf(canonical(it)) }

/** What a room would be given. Every field is named here and nothing is copied whole. */
internal fun compiled(document: StudioDocument): JsonObject? {
    val entries = PuzzleEntries(document)
    if (problemsOf(document, entries).isNotEmpty()) return null
    val squares = document.squares
    fun places(test: (Square) -> Boolean) = numbers(squares.indices.filter { test(squares[it]) })
    fun clues(dir: Dir) = JsonArray(entries.all.filter { it.place.dir == dir }.map { clueToPrint(document, entries, it) })
    val isShaded = squares.any { it.isShaded }

    val puzzle = buildJsonObject {
        put("rows", JsonPrimitive(document.rows))
        put("cols", JsonPrimitive(document.cols))
        put("blocks", places { !it.isOpen })
        put("circles", places { it.isCircled })
        if (isShaded) put("shadedCircles", places { it.isShaded })
        put("clues", JsonObject(mapOf("across" to clues(Dir.ACROSS), "down" to clues(Dir.DOWN))))
        noteOf(document.blurb).ifEmpty { null }?.let { put("note", JsonPrimitive(it)) }
        oneLine(document.copyright).ifEmpty { null }?.let { put("copyright", JsonPrimitive(it)) }
        put("solution", JsonArray(squares.map { it.fill?.let(::JsonPrimitive) ?: JsonNull }))
    }
    val features = buildJsonObject {
        put("rebus", JsonPrimitive(squares.any { it.fill.orEmpty().length > 1 }))
        put("circles", JsonPrimitive(squares.any { it.isCircled }))
        put("shadedCircles", JsonPrimitive(isShaded))
    }
    return JsonObject(
        mapOf("puzzle" to puzzle, "features" to features, "title" to line(document.title), "author" to line(document.byline)),
    )
}

private fun numbers(list: List<Int>) = JsonArray(list.map(::JsonPrimitive))
private fun line(text: String): JsonElement = trimmed(text).ifEmpty { null }?.let(::JsonPrimitive) ?: JsonNull

/** Any run of spaces is one, and none is at either end. */
private fun oneLine(text: String): String = textOf(tidy(listOf(CluePart.Text(text, emptyList()))))

/** The note as PROTOCOL.md section 12 has one: its own lines, with one empty line between them at most. */
private fun noteOf(text: String): String =
    text.split(LINE_END).joinToString("\n", transform = ::oneLine).replace(EMPTY_LINES, "\n\n").trim('\n')

private val LINE_END = Regex("\r\n?|\n")
private val EMPTY_LINES = Regex("\n{3,}")

// MARK: A clue's text and runs, by the run laws of PROTOCOL.md section 12

private fun clueToPrint(document: StudioDocument, entries: PuzzleEntries, entry: PuzzleEntry): JsonObject {
    val record = document.answers[entry.letters]
    var runs = tidy(
        record?.shownClue?.parts.orEmpty().map { part ->
            CluePart.Text(wordsOf(part, entries::numberAt), (part as? CluePart.Text)?.styles.orEmpty())
        },
    )
    val count = if (document.printsCounts) record?.count else null
    // A clue brought in from elsewhere may end with its count already.
    if (count != null && !textOf(runs).endsWith("($count)")) runs = tidy(runs + CluePart.Text(" ($count)", emptyList()))
    return buildJsonObject {
        put("number", JsonPrimitive(entry.number))
        put("text", JsonPrimitive(textOf(runs)))
        put("cellIndices", numbers(entry.squares))
        // Law 2: a clue with no style has no runs.
        if (runs.any { it.styles.isNotEmpty() }) put("runs", JsonArray(runs.map(::runToPrint)))
    }
}

private fun runToPrint(run: CluePart.Text) = buildJsonObject {
    put("t", JsonPrimitive(run.text))
    if (run.styles.isNotEmpty()) put("s", JsonArray(run.styles.map(::JsonPrimitive)))
}

private fun textOf(runs: List<CluePart.Text>) = runs.joinToString("") { it.text }

/**
 * Laws 3, 5, 6 and 10: any run of spaces is one space in the style of its first, none is at either end, and neighbours with
 * one style are joined.
 */
private fun tidy(runs: List<CluePart.Text>): List<CluePart.Text> {
    val out = mutableListOf<CluePart.Text>()
    var isSpaced = true
    for (run in runs) {
        val text = buildString {
            for (c in run.text) {
                if (!isSpace(c)) append(c) else if (!isSpaced) append(' ')
                isSpaced = isSpace(c)
            }
        }
        if (text.isEmpty()) continue
        val last = out.lastOrNull()
        if (last?.styles == run.styles) out[out.lastIndex] = last.copy(text = last.text + text)
        else out += CluePart.Text(text, run.styles)
    }
    // A space at the end is dropped, and its run too when it held nothing else.
    val end = out.lastOrNull()
    if (!isSpaced || end == null) return out
    val kept = end.text.dropLast(1)
    return out.dropLast(1) + listOfNotNull(end.copy(text = kept).takeIf { kept.isNotEmpty() })
}

/** cyrb53: 53 bits, enough to tell a puzzle from its own next version. */
private fun hashOf(text: String): String {
    var a = 0xdeadbeef.toInt()
    var b = 0x41c6ce57
    for (c in text) {
        a = (a xor c.code) * 2654435761.toInt()
        b = (b xor c.code) * 1597334677
    }
    a = ((a xor (a ushr 16)) * 2246822507.toInt()) xor ((b xor (b ushr 13)) * 3266489909.toInt())
    b = ((b xor (b ushr 16)) * 2246822507.toInt()) xor ((a xor (a ushr 13)) * 3266489909.toInt())
    return (((b and 2097151).toLong() shl 32) + a.toUInt().toLong()).toString(36)
}
