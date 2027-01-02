// Whether a JSON value is a sound document: the checks D1 to D10 and D12 of design/studio/ARCHITECTURE.md, section 8, pinned
// by vectors/studio/document.json and files/document.json; the twin of packages/studio/src/validate.ts. D11 is the server's.
// Every command keeps them (INV-S4), so a break means a damaged file or a bug, never something a maker did.
package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** One broken rule, D1 to D12, and the address of the part that breaks it. An address can hold an answer's letters. */
data class Violation(val rule: String, val at: String) : Unlogged()

/** Every way a value breaks a rule, in document order; none for a sound document. */
internal fun validate(value: JsonElement?): List<Violation> =
    value.obj?.let { Checks().apply { document(it) }.broken } ?: listOf(Violation("D10", ""))

private class Checks {
    val broken = mutableListOf<Violation>()

    /** The rule holds, or the address breaks it. */
    private fun hold(ok: Boolean, rule: String, at: String) {
        if (!ok) broken += Violation(rule, at)
    }

    fun document(document: JsonObject) {
        hold(document["schemaVersion"].int == SCHEMA_VERSION, "D10", "schemaVersion")
        hold(document["type"].string == "crossword", "D10", "type")
        hold(ifThere(document["notes"]) { isText(it, Limits.NOTES) }, "D10", "notes")
        hold(ifThere(document["kept"], ::isKeptFile), "D12", "kept")
        val rules = document["rules"].obj
        if (rules == null) hold(false, "D10", "rules")
        else for ((key, isValue) in RULES) hold(isValue(rules[key]), "D10", "rules/$key")
        val autofill = document["autofill"].obj
        val runs = autofill?.get("runs").obj.orEmpty()
        val used = grid(document["grid"].obj, runs)
        answers(document["answers"].obj)
        meta(document["meta"].obj)
        autofill(autofill, runs, used)
    }

    /** The runs its squares name. */
    private fun grid(grid: JsonObject?, runs: Map<String, JsonElement>): Set<String> {
        val rows = side(grid?.get("rows"))
        val cols = side(grid?.get("cols"))
        val squares = grid?.get("squares").list
        if (rows == null || cols == null || squares == null || squares.size != rows * cols) {
            hold(false, "D1", "grid")
            return emptySet()
        }
        val used = mutableSetOf<String>()
        fun isOpen(i: Int) = squares[i].obj?.get("kind").string == Square.Kind.OPEN.word
        squares.forEachIndexed { i, value ->
            val at = "sq/${i / cols}/${i % cols}"
            val square = value.obj
            val kind = Square.Kind.of(square?.get("kind").string)
            if (square == null || kind == null) return@forEachIndexed hold(false, "D2", at)
            if (kind != Square.Kind.OPEN) {
                val isGray = kind == Square.Kind.BLOCK && square.isTrue("suggested")
                return@forEachIndexed hold(square.size == if (isGray) 2 else 1, "D2", at)
            }
            hold(isSoundLetter(square), "D3", at)
            square["run"]?.let { run ->
                val number = within(run, 1, MOST_WHOLE)?.toString()
                if (number != null) used += number
                hold(number in runs, "D4", at)
            }
            val lostRight = isOn(square["barRight"]) && (i % cols == cols - 1 || !isOpen(i + 1))
            val lostBelow = isOn(square["barBelow"]) && (i >= cols * (rows - 1) || !isOpen(i + cols))
            hold(!lostRight && !lostBelow, "D5", at)
        }
        return used
    }

    private fun answers(answers: JsonObject?) {
        if (answers == null || answers.size > Limits.ANSWERS) return hold(false, "D10", "ans")
        val ids = mutableSetOf<String>()
        for ((letters, value) in answers) {
            val at = "ans/$letters"
            val record = value.obj
            val clues = record?.get("clues").list
            if (record == null || clues == null) {
                hold(false, "D10", at)
                continue
            }
            hold(isLetters(letters) && ifThere(record["answer"]) { spells(it, letters) }, "D6", at)
            hold(!isEmptyRecord(record), "D9", at)
            for (clue in clues) {
                brokenBy(clue)?.let { hold(false, it, at) }
                // One JSON text for each value, so an id that is not text is still counted.
                hold(ids.add(clue.obj?.get("id")?.toString().orEmpty()), "D7", at)
            }
            record["final"]?.let { final ->
                hold(clues.any { it.obj?.get("id") == final && it.obj?.isTrue("accepted") == true }, "D7", at)
            }
            hold(clues.size <= Limits.CLUES && isSoundRecord(record), "D10", at)
        }
    }

    private fun meta(meta: JsonObject?) {
        if (meta == null) return hold(false, "D10", "meta")
        for (key in listOf("title", "byline")) hold(isLine(meta[key]), "D10", "meta/$key")
        for (key in listOf("editor", "copyright", "date")) hold(ifThere(meta[key], ::isLine), "D10", "meta/$key")
        hold(ifThere(meta["blurb"], ::isParagraph), "D10", "meta/blurb")
        for (key in listOf("bylineFrom", "copyrightFrom")) hold(ifThere(meta[key]) { it.string == "file" }, "D10", "meta/$key")
    }

    private fun autofill(autofill: JsonObject?, runs: Map<String, JsonElement>, used: Set<String>) {
        if (autofill == null) return hold(false, "D10", "autofill")
        hold(isWordLists(autofill["wordLists"]), "D10", "autofill/wordLists")
        hold(isNumber(autofill["minScore"]), "D10", "autofill/minScore")
        hold(isExcluded(autofill["excluded"]), "D9", "autofill/excluded")
        val areRuns = autofill["runs"] is JsonObject && runs.values.all(::isRun)
        if (areRuns) hold(used.containsAll(runs.keys), "D4", "autofill/runs") else hold(false, "D10", "autofill/runs")
    }
}

// MARK: Values

/** What each rule may be, in the order they are written. */
private val RULES: List<Pair<String, (JsonElement?) -> Boolean>> = listOf(
    "preset" to { it.string in setOf("american", "mini", "themeless", "britishBlocked", "britishBarred", "custom") },
    "symmetry" to {
        it.string in setOf("none", "rotational", "quarterTurn", "leftRight", "upDown", "diagonal", "antiDiagonal")
    },
    "minEntryLength" to { side(it) != null },
    "uncheckedAllowed" to { it.flag != null },
    "connected" to { it.flag != null },
    "maxWordCount" to { it is JsonNull || within(it, 1, 10_000) != null },
    "enumerations" to { it.flag != null },
)

private fun ifThere(value: JsonElement?, isValue: (JsonElement) -> Boolean) = value == null || isValue(value)

private fun isText(value: JsonElement?, limit: Int) = value.string.let { it != null && it.length <= limit }
private fun isLine(value: JsonElement?) = isText(value, Limits.LINE)
private fun isParagraph(value: JsonElement?) = isText(value, Limits.PARAGRAPH)

/** A mark is true or is not there. */
private fun isMark(value: JsonElement?) = value == null || value.flag == true
private fun isNumber(value: JsonElement?) = value.double?.isFinite() == true
private fun within(value: JsonElement?, from: Long, to: Long) = value.whole?.takeIf { it in from..to }
private fun side(value: JsonElement?) = within(value, 1, Limits.SIDE.toLong())?.toInt()

/** What JavaScript takes for true, which is how the other readers ask whether a mark is there. */
private fun isOn(value: JsonElement?): Boolean = when (value) {
    null, is JsonNull -> false
    is JsonPrimitive -> if (value.isString) value.content.isNotEmpty() else value.flag ?: (value.double != 0.0)
    else -> true
}

private fun isPlace(value: JsonElement?): Boolean {
    val place = Place.of(value.obj) ?: return false
    return place.row in 0 until Limits.SIDE && place.col in 0 until Limits.SIDE
}

/** Letters are A to Z and 0 to 9; a suggested, locked or given square has one; a suggested one is not locked. */
private fun isSoundLetter(square: JsonObject): Boolean {
    val fill = square["fill"]
    if (!ifThere(fill) { it.string?.let(::isFill) == true }) return false
    if (fill == null && listOf("suggested", "locked", "given", "run").any { isOn(square[it]) }) return false
    if (isOn(square["suggested"]) && isOn(square["locked"])) return false
    if (!listOf("suggested", "locked", "given", "circle", "barRight", "barBelow").all { isMark(square[it]) }) return false
    return ifThere(square["shade"]) { isLine(it) && it.string != "" }
}

private fun isWordLists(value: JsonElement?): Boolean {
    val lists = value.list ?: return false
    return lists.size <= Limits.WORD_LISTS && lists.all { isLine(it.obj?.get("id")) && isLine(it.obj?.get("version")) }
}

/** In order, once each. */
private fun isExcluded(value: JsonElement?): Boolean {
    val words = strings(value)
    return value is JsonArray && value.size <= Limits.EXCLUDED && words.size == value.size && words.all(::isLetters) &&
        words.zipWithNext().all { (a, b) -> a < b }
}

private fun isRun(value: JsonElement): Boolean {
    val run = value.obj ?: return false
    return isLine(run["at"]) && isLine(run["engine"]) && isNumber(run["seed"]) && isWordLists(run["wordLists"]) &&
        isNumber(run["minScore"]) && within(run["ownWords"], 0, MOST_WHOLE) != null
}

private fun spells(written: JsonElement, letters: String) =
    isText(written, Limits.LETTERS * 2) && lettersOf(written.string!!) == letters

/** A record with nothing the maker said in it. Where they last worked on it does not count. */
private fun isEmptyRecord(record: JsonObject) =
    record.all { (key, value) -> key == "lastEntry" || (key == "clues" && value.list?.isEmpty() == true) }

private fun isSoundRecord(record: JsonObject) =
    isMark(record["themeEntry"]) && isMark(record["revealer"]) && ifThere(record["required"]) { it.flag != null } &&
        ifThere(record["enumeration"], ::isLine) && ifThere(record["explanation"], ::isParagraph) &&
        ifThere(record["note"], ::isParagraph) && ifThere(record["lastEntry"], ::isPlace)

// MARK: What is kept of a file

/** What is in the parts is a stranger's, and may be anything else. */
private fun isKeptFile(value: JsonElement): Boolean {
    val kept = value.obj ?: return false
    return kept["from"].string == "ipuz" && isShallow(kept, Limits.KEPT_DEPTH) && ifThere(kept["fields"]) { it is JsonObject } &&
        ifThere(kept["extensions"]) { all -> isAll(all) { it.obj?.get("goesWith").string != null } } &&
        ifThere(kept["squares"]) { all -> isAll(all) { it is JsonObject } } &&
        ifThere(kept["clues"]) { all -> isAll(all) { it is JsonObject } } &&
        ifThere(kept["headings"]) { all -> isAll(all) { it.string != null } } &&
        ifThere(kept["was"]) { all -> isAll(all) { it.string != null } } && canonical(kept).length <= Limits.KEPT
}

/** Goes no deeper than this. Asked before anything that walks the whole of it. */
private fun isShallow(value: JsonElement, depth: Int): Boolean = when (value) {
    is JsonPrimitive -> true
    is JsonArray -> depth > 0 && value.all { isShallow(it, depth - 1) }
    is JsonObject -> depth > 0 && value.values.all { isShallow(it, depth - 1) }
}

private fun isAll(value: JsonElement, isOne: (JsonElement) -> Boolean) = value.obj?.values?.all(isOne) == true

// MARK: Clues

private val SOURCES = setOf("maker", "clueBook", "dictionary", "suggested", "import")
private val ID = Regex("[A-Za-z0-9_-]+")

/** The clue rule broken (D7, D8 or D10), apart from an id's being the only one in the document. */
private fun brokenBy(value: JsonElement): String? {
    val clue = value.obj?.takeIf(::hasSoundFields) ?: return "D10"
    if (clue["source"].string == "maker" && !clue.isTrue("accepted")) return "D7"
    val parts = clue["parts"].list?.takeIf { it.all(::isPart) } ?: return "D8"
    val read = parts.map { CluePart.of(it.obj!!) }
    return if (normalParts(read) == read) null else "D8"
}

private fun hasSoundFields(clue: JsonObject): Boolean {
    val id = clue["id"].string ?: return false
    return id.length <= Limits.ID && ID.matches(id) && clue["source"].string in SOURCES && clue["accepted"].flag != null &&
        isMark(clue["edited"]) && ifThere(clue["difficulty"]) { within(it, 1, 3) != null } &&
        ifThere(clue["ignoredWarnings"]) { it is JsonArray && it.size <= Limits.CLUES && it.all(::isLine) } &&
        ifThere(clue["from"], ::isOrigin)
}

private fun isOrigin(value: JsonElement): Boolean {
    val from = value.obj ?: return false
    return isLine(from["name"]) && ifThere(from["version"], ::isLine) && ifThere(from["at"], ::isLine)
}

private fun isPart(value: JsonElement): Boolean {
    val part = value.obj ?: return false
    if ("ref" in part) {
        return isPlace(part["ref"]) && isMark(part["short"]) && ifThere(part["was"]) { it.string?.let(::isLetters) == true }
    }
    // Its text and its styles, when it has any, and nothing else.
    return part["t"].string != null && (part - "t").all { (key, styles) ->
        key == "s" && styles is JsonArray && styles.isNotEmpty() && styles.all { it.string in CluePart.STYLES }
    }
}
