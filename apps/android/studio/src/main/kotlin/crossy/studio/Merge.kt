// Two devices' edits as one document, or a clash (design/studio/ARCHITECTURE.md, section 4.3; INV-S7), pinned by
// vectors/studio/merge.json; the twin of packages/studio/src/merge.ts. Neither side comes first: swapping them gives the
// same answer. The caller decides what a clash keeps.
package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * Both sides' edits to `base`, when they are independent, and null when they clash: when both changed the same address, when
 * one resized the grid and the other changed it, when any entry of the four grids holds squares changed by both, when one
 * took out what the other wrote about, or when an answer would show another clue than the side that last chose it does.
 */
fun merge(base: StudioDocument, mine: StudioDocument, theirs: StudioDocument): StudioDocument? {
    val toMine = changes(base, mine)
    val toTheirs = changes(base, theirs)
    // What both made is not a difference between them.
    val byMine = toMine.without(toTheirs)
    val byTheirs = toTheirs.without(toMine)
    if (byTheirs.isEmpty()) return mine
    if (byMine.isEmpty()) return theirs
    if (byMine.any(::isOfSize) && byTheirs.any(::isOfGrid) || byTheirs.any(::isOfSize) && byMine.any(::isOfGrid)) return null
    if (byTheirs.any { isOfTakenOut(it, base, mine) } || byMine.any { isOfTakenOut(it, base, theirs) }) return null

    val mineAt = byMine.associateBy { it.path }
    val changes = byTheirs.map { change ->
        val own = mineAt[change.path] ?: return@map change
        own.copy(before = own.after, after = mergedList(own, change) ?: return null)
    }
    val json = mine.patched(changes)?.let(::withRunsInUse) ?: return null
    val merged = (openDocument(json) as? Opened.Document)?.document ?: return null
    val isClash = sharesAnEntry(listOf(base, mine, theirs, merged), byMine, byTheirs) ||
        showsAnotherClue(base, mine, theirs, merged)
    return merged.takeUnless { isClash }
}

private fun List<Change>.without(others: List<Change>): List<Change> {
    val there = others.associateBy { it.path }
    return filterNot { change -> there[change.path]?.let { sameJson(it.after, change.after) } == true }
}

private fun isOfGrid(change: Change) = change.owner is Owner.AtSquare || change.path.startsWith("grid/")
private fun isOfSize(change: Change) = change.path == "grid/rows" || change.path == "grid/cols"

/** A change to an answer or a clue in the base that the other side took out. */
private fun isOfTakenOut(change: Change, base: StudioDocument, other: StudioDocument): Boolean {
    val letters = (change.owner as? Owner.Answer)?.letters ?: return false
    val was = base.answers[letters]
    val now = other.answers[letters]
    if (was == null || now == null) return was != now
    val path = change.name.split("/", limit = 3)
    if (path.size < 3) return false
    return was.has(path[1]) && !now.has(path[1])
}
private fun AnswerRecord.has(clue: String) = clues.any { it.id == clue }

/** Each side may have cleared some of the last letters of one autofill run, and only runs with letters are kept (D4). */
private fun withRunsInUse(json: JsonObject): JsonObject {
    val used = json["grid"].obj?.get("squares").list.orEmpty().mapNotNull { it.obj?.get("run").whole?.toString() }.toSet()
    val autofill = json["autofill"].obj ?: return json
    val runs = autofill["runs"].obj.orEmpty().filterKeys { it in used }
    return json + ("autofill" to autofill + ("runs" to JsonObject(runs)))
}

/** The value of the side that changed it, or of both when they agree. */
private inline fun <T> agreed(was: T, one: T, two: T, same: (T, T) -> Boolean, orElse: () -> Nothing): T = when {
    same(one, two) || same(two, was) -> one
    same(one, was) -> two
    else -> orElse()
}

// MARK: Lists whose members do not depend on each other

/** Three addresses hold one. Null: a clash. */
private fun mergedList(one: Change, two: Change): JsonElement? = when {
    one.path == "autofill/excluded" -> texts(members(strings(one.before), strings(one.after), strings(two.after)).sorted())
    one.path == "autofill/runs" -> mergedRuns(one.before.obj.orEmpty(), one.after.obj.orEmpty(), two.after.obj.orEmpty())
    one.owner is Owner.Answer && one.name == "order" ->
        mergedOrder(strings(one.before), strings(one.after), strings(two.after))?.let(::texts)
    else -> null
}

private fun texts(list: List<String>) = JsonArray(list.map(::JsonPrimitive))

/** The members of any list, once each, without those of `was` that a side took out. */
private fun members(was: List<String>, one: List<String>, two: List<String>): List<String> {
    val takenOut = was.toSet() - one.toSet().intersect(two.toSet())
    return (was + one + two).distinct().filterNot { it in takenOut }
}

/** Runs by number. Autofill on both sides gives two runs one number, which is a clash. */
private fun mergedRuns(
    was: Map<String, JsonElement>, one: Map<String, JsonElement>, two: Map<String, JsonElement>,
): JsonObject? {
    val merged = (was.keys + one.keys + two.keys).mapNotNull { run ->
        val record = agreed(was[run], one[run], two[run], ::sameJson) { return null }
        record?.let { run to it }
    }
    return JsonObject(merged.toMap())
}

/**
 * Candidate clues, when each side only took some out and added others at the end. New ones follow the old: each side's stay
 * together, and the side whose ids sort first goes first, since neither side may win.
 */
private fun mergedOrder(was: List<String>, one: List<String>, two: List<String>): List<String>? {
    fun added(side: List<String>) = side.filterNot { it in was }
    fun keepsOrder(side: List<String>) = was.filter { it in side } + added(side) == side
    if (!keepsOrder(one) || !keepsOrder(two)) return null
    val isOneFirst = added(one).joinToString(",") < added(two).joinToString(",")
    return if (isOneFirst) members(was, one, two) else members(was, two, one)
}

// MARK: What only the whole puzzle can say

/**
 * Whether an entry of any grid holds squares changed by both. The base and the sides are not enough: two devices each taking
 * out one of two neighbouring black squares join their changes into an entry that only the merge has.
 */
private fun sharesAnEntry(documents: List<StudioDocument>, mine: List<Change>, theirs: List<Change>): Boolean {
    val byMine = mine.map { it.owner }.filterIsInstance<Owner.AtSquare>().toSet()
    val byTheirs = theirs.map { it.owner }.filterIsInstance<Owner.AtSquare>().toSet()
    if (byMine.isEmpty() || byTheirs.isEmpty()) return false
    return documents.any { document ->
        PuzzleEntries(document).all.any { entry ->
            val squares = entry.squares.map { Owner.AtSquare(it / document.cols, it % document.cols) }
            squares.any { it in byMine } && squares.any { it in byTheirs }
        }
    }
}

/**
 * An answer shows one of its clues, so a merge can keep every clue and still show one that a side did not choose. The clue it
 * shows has to be the one a side changed to, or the one both had.
 */
private fun showsAnotherClue(
    base: StudioDocument, mine: StudioDocument, theirs: StudioDocument, merged: StudioDocument,
): Boolean = merged.answers.keys.any { letters ->
    fun shown(document: StudioDocument) = document.answers[letters]?.shownClue?.id
    val chosen = agreed(shown(base), shown(mine), shown(theirs), { a, b -> a == b }) { return@any true }
    chosen != shown(merged)
}
