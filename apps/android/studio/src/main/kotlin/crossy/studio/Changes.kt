// What differs between two copies of a puzzle (design/studio/ARCHITECTURE.md, section 4.1): a set of addresses, each with
// its value before and after. The twin of packages/studio/src/changes.ts.
//
//   schemaVersion  type  grid/rows  grid/cols  grid/{field}
//   sq/{row}/{col}/kind            a suggested black square is one value, whole: two devices never settle that it is black
//                                  on one and whose it is on the other
//   sq/{row}/{col}/letter          fill, suggested, run, locked and given: one value, because half of it from one device and
//                                  half from another means nothing
//   sq/{row}/{col}/{field}         a mark, a bar, or a field this version does not know
//   ans/{LETTERS}/order            the clue ids, in order; the record exists when this does
//   ans/{LETTERS}/{field}
//   ans/{LETTERS}/clue/{id}/{field}
//   rules/{field}  meta/{field}  autofill/{field}
//   notes, and any part of the document this version does not know: one value each
package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A part of the document that changes on its own. */
internal sealed interface Owner {
    val prefix: String

    /** The rest of the document, as if it were one part. */
    data object Top : Owner {
        override val prefix = ""
    }

    /** `grid`, without its squares, and `rules`, `meta` and `autofill`. */
    data class Part(val key: String) : Owner {
        override val prefix = "$key/"
    }
    data class AtSquare(val row: Int, val col: Int) : Owner {
        override val prefix = "sq/$row/$col/"
    }
    data class Answer(val letters: String) : Owner {
        override val prefix = "ans/$letters/"
    }
}

private val GRID = Owner.Part("grid")
private val PARTS = listOf(GRID, Owner.Part("rules"), Owner.Part("meta"), Owner.Part("autofill"))

/** One address and its value on each side. Null: not there. */
internal data class Change(val owner: Owner, val name: String, val before: JsonElement?, val after: JsonElement?) : Unlogged() {
    /** It can hold an answer's letters. */
    val path: String get() = owner.prefix + name
}

/** A part's values by address. None for a part that is not there. */
private typealias Values = Map<String, JsonElement>

/** What changed from one document to another, in address order. */
internal fun changes(from: StudioDocument, to: StudioDocument): List<Change> {
    val squares = (0 until maxOf(from.rows, to.rows)).flatMap { row ->
        (0 until maxOf(from.cols, to.cols)).map { Owner.AtSquare(row, it) }
    }
    val answers = (from.answers.keys + to.answers.keys).map(Owner::Answer)
    return (listOf(Owner.Top) + PARTS + squares + answers).flatMap { owner ->
        val was = from.valuesOf(owner)
        val now = to.valuesOf(owner)
        (was.keys + now.keys).filterNot { sameJson(was[it], now[it]) }.map { Change(owner, it, was[it], now[it]) }
    }.sortedBy { it.path }
}

/**
 * The document with these changes in it, which is not checked yet. Null when they do not start from this document, or would
 * leave a square out of the grid.
 */
internal fun StudioDocument.patched(changes: List<Change>): JsonObject? {
    val touched = changes.groupBy { it.owner }.mapValues { (owner, own) ->
        val values = LinkedHashMap(valuesOf(owner))
        for (change in own) {
            if (!sameJson(values[change.name], change.before)) return null
            if (change.after == null) values -= change.name else values[change.name] = change.after
        }
        values
    }
    fun valuesNow(owner: Owner) = touched[owner] ?: valuesOf(owner)

    val grid = valuesNow(GRID)
    val rows = grid["rows"].int ?: return null
    val cols = grid["cols"].int ?: return null
    val squares = (0 until rows * cols).map { i ->
        valuesNow(Owner.AtSquare(i / cols, i % cols)).ifEmpty { return null }.let(::squareOf)
    }
    val answers = (answers.keys + touched.keys.filterIsInstance<Owner.Answer>().map { it.letters }).mapNotNull { letters ->
        valuesNow(Owner.Answer(letters)).ifEmpty { null }?.let { letters to recordOf(it) }
    }
    val parts = PARTS.associate { it.key to JsonObject(valuesNow(it)) }
    return JsonObject(
        valuesNow(Owner.Top) + parts + ("grid" to JsonObject(grid + ("squares" to JsonArray(squares)))) +
            ("answers" to JsonObject(answers.toMap())),
    )
}

private fun StudioDocument.valuesOf(owner: Owner): Values = when (owner) {
    Owner.Top -> json - PARTS.map { it.key }.toSet() - "answers"
    is Owner.Part -> json.getValue(owner.key).obj!! - if (owner == GRID) setOf("squares") else emptySet()
    is Owner.AtSquare -> if (owner.row < rows && owner.col < cols) valuesOf(squares[owner.row * cols + owner.col]) else emptyMap()
    is Owner.Answer -> answers[owner.letters]?.let(::valuesOf).orEmpty()
}

// MARK: Squares and records by address

private val LETTER_FIELDS = setOf("fill", "suggested", "run", "locked", "given")

private fun valuesOf(square: Square): Values {
    if (square.kind == Square.Kind.BLOCK && square.isSuggested) return mapOf("kind" to square.json)
    val letter = square.json.filterKeys { it in LETTER_FIELDS }
    val rest = square.json - LETTER_FIELDS
    return if (letter.isEmpty()) rest else rest + ("letter" to JsonObject(letter))
}

private fun squareOf(values: Values): JsonObject =
    values["kind"].obj ?: JsonObject(values - "letter" + values["letter"].obj.orEmpty())

private fun valuesOf(record: AnswerRecord): Values = buildMap {
    putAll(record.json - "clues")
    put("order", JsonArray(record.clues.map { JsonPrimitive(it.id) }))
    for (clue in record.clues) for ((field, value) in clue.json) if (field != "id") put("clue/${clue.id}/$field", value)
}

private fun recordOf(values: Values): JsonObject {
    val clues = strings(values["order"]).map { id ->
        val prefix = "clue/$id/"
        val fields = values.filterKeys { it.startsWith(prefix) }.mapKeys { (key, _) -> key.removePrefix(prefix) }
        JsonObject(mapOf("id" to JsonPrimitive(id)) + fields)
    }
    return JsonObject(values.filterKeys { it != "order" && !it.startsWith("clue/") } + ("clues" to JsonArray(clues)))
}
