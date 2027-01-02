package crossy.engine.vectors

import crossy.engine.Bars
import crossy.engine.CheckPuzzle
import crossy.engine.EndOfWordBehavior
import crossy.engine.Entry
import crossy.engine.MutationCommand
import crossy.engine.NavigationPrefs
import crossy.engine.Pattern
import crossy.engine.RejectionCode
import crossy.engine.SpaceBehavior
import crossy.engine.applyWithCompletion
import crossy.engine.applyWithVote
import crossy.engine.backspaceTarget
import crossy.engine.getNextCell
import crossy.engine.matches
import crossy.engine.numberGrid
import crossy.engine.reduce
import crossy.engine.spaceTarget
import crossy.engine.tabTarget
import crossy.engine.typingAdvance
import crossy.engine.wordBounds
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

// The runner's single seam to the engine, mirroring the `bindings` map in vectors.test.ts and
// EngineBindings.swift. Each family the port implements is in `bound` and gets a matching `run`
// arm that parses the vector, calls :engine, and asserts the vector's `then`; the family is then
// drained from apps/android/vectors.skip.json. A family with no binding falls through to
// NoEngineBindingError, which the foreign honest-failure guard relies on. `bound` is the checked
// mirror the guard tests read: a `run` arm cannot name an engine symbol that does not exist yet,
// so binding a family is a compile-time act.
object EngineBindings {
    /**
     * Families the port implements. Kept in sync with `run` and drained from the manifest.
     * CHECK rebinds here in Wave 15.6: the Kotlin port now computes the attributed-majority vote
     * state machine (`applyWithVote`, D32), so the family executes and is drained from
     * vectors.skip.json.
     */
    val bound: Set<VectorFamily> = setOf(
        VectorFamily.REDUCER,
        VectorFamily.NAVIGATION,
        VectorFamily.COMPARATOR,
        VectorFamily.COMPLETION,
        VectorFamily.CHECK,
        VectorFamily.NUMBERING,
    )

    /** Runs one case against the engine, or throws NoEngineBindingError for a foreign family. */
    fun run(family: VectorFamily, case: JsonObject) {
        when (family) {
            VectorFamily.REDUCER -> runReducer(case)
            VectorFamily.NAVIGATION -> runNavigation(case)
            VectorFamily.COMPARATOR -> runComparator(case)
            VectorFamily.COMPLETION -> runCompletion(case)
            VectorFamily.CHECK -> runCheck(case)
            VectorFamily.NUMBERING -> runNumbering(case)
            else -> throw NoEngineBindingError(family)
        }
    }
}

/**
 * Apply each command in `when` in mailbox order, threading state and accumulating events
 * (INV-2). A rejection carries the PROTOCOL §11 code; the sequence has at most one, since every
 * rejection case is a single command (vectors/README.md).
 */
private fun runReducer(c: JsonObject) {
    var state = buildBoardState(c.getValue("given").jsonObject)
    val events = mutableListOf<JsonElement>()
    var error: RejectionCode? = null
    for (step in c.getValue("when").jsonArray) {
        // The reducer never sees a checkPuzzle; it belongs to the check family (PROTOCOL §10). The
        // `when` is exhaustive over the sealed Command and smart-casts the mutation arm.
        val result = when (val command = asCommand(step.jsonObject)) {
            is CheckPuzzle ->
                throw VectorMismatch("checkPuzzle belongs to the check family; the reducer never sees it (PROTOCOL §10)")
            is MutationCommand -> reduce(state, command)
        }
        state = result.state
        result.events.forEach { events.add(serializeCellSet(it)) }
        if (result.error != null) error = result.error
    }
    val then = c.getValue("then").jsonObject
    then["events"]?.let { expectMatch(JsonArray(events), it, "then.events") }
    then["state"]?.let { expectMatch(serializeState(state), it, "then.state") }
    // then.error extends the reducer shape; unasserted when absent (assertion rule).
    if (then.containsKey("error")) {
        val actual: JsonElement = error?.let { JsonPrimitive(it.wire) } ?: JsonNull
        expectMatch(actual, then.getValue("error"), "then.error")
    }
}

/** `when.prefs` over the engine defaults: an absent key keeps its default (vectors/README.md). */
private fun buildPrefs(raw: JsonElement?): NavigationPrefs {
    val d = NavigationPrefs.DEFAULT
    val prefs = raw as? JsonObject ?: return d
    val endOfWord = when ((prefs["endOfWord"] as? JsonPrimitive)?.content) {
        "nextClue" -> EndOfWordBehavior.NEXT_CLUE
        "firstBlank" -> EndOfWordBehavior.FIRST_BLANK
        else -> d.endOfWord
    }
    return NavigationPrefs(
        skipFilledInWord = (prefs["skipFilledInWord"] as? JsonPrimitive)?.booleanOrNull ?: d.skipFilledInWord,
        endOfWord = endOfWord,
        backspaceIntoPreviousWord =
            (prefs["backspaceIntoPreviousWord"] as? JsonPrimitive)?.booleanOrNull ?: d.backspaceIntoPreviousWord,
        space = when ((prefs["space"] as? JsonPrimitive)?.content) {
            "switchDirection" -> SpaceBehavior.SWITCH_DIRECTION
            "clearAndAdvance" -> SpaceBehavior.CLEAR_AND_ADVANCE
            else -> d.space
        },
        skipFinishedClues =
            (prefs["skipFinishedClues"] as? JsonPrimitive)?.booleanOrNull ?: d.skipFinishedClues,
    )
}

/**
 * Dispatch on `when.op` (absent means `advance`, the seed's single-cell getNextCell). Each op
 * fixes its own `when` inputs and `then` outputs (vectors/README.md). `then.direction` is
 * required for `tab` and asserted for `typing` and `backspace` when a case lists it, since a pref
 * can send either across axes.
 */
private fun runNavigation(c: JsonObject) {
    val given = c.getValue("given").jsonObject
    val grid = buildGrid(given)
    val w = c.getValue("when").jsonObject
    val then = c.getValue("then").jsonObject
    val op = (w["op"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: "advance"
    val direction = parseDirection((w["direction"] as? JsonPrimitive)?.content)
    val from = (w["from"] as? JsonPrimitive)?.content?.toIntOrNull() ?: 0

    when (op) {
        "advance" -> {
            val toward = parseToward((w["toward"] as? JsonPrimitive)?.content)
            val canEscape = (w["canEscapeWord"] as? JsonPrimitive)?.booleanOrNull ?: true
            val cell = getNextCell(grid, direction, from, toward, canEscape)
            expectMatch(JsonPrimitive(cell), then.getValue("cell"), "then.cell")
        }
        "wordBounds" -> {
            val bounds = wordBounds(grid, direction, from)
            expectMatch(JsonPrimitive(bounds.start), then.getValue("start"), "then.start")
            expectMatch(JsonPrimitive(bounds.end), then.getValue("end"), "then.end")
        }
        "tab" -> {
            val toward = parseToward((w["toward"] as? JsonPrimitive)?.content)
            val result = tabTarget(grid, direction, from, toward, buildFilled(given), buildPrefs(w["prefs"]))
            expectMatch(JsonPrimitive(result.cell), then.getValue("cell"), "then.cell")
            expectMatch(JsonPrimitive(result.direction.wire), then.getValue("direction"), "then.direction")
        }
        "typing" -> {
            val hadLetter = (w["hadLetter"] as? JsonPrimitive)?.booleanOrNull ?: false
            val result = typingAdvance(grid, direction, from, buildFilled(given), hadLetter, buildPrefs(w["prefs"]))
            expectMatch(JsonPrimitive(result.cell), then.getValue("cell"), "then.cell")
            then["direction"]?.let { expectMatch(JsonPrimitive(result.direction.wire), it, "then.direction") }
        }
        "backspace" -> {
            val result = backspaceTarget(grid, direction, from, buildFilled(given), buildPrefs(w["prefs"]))
            expectMatch(JsonPrimitive(result.cell), then.getValue("cell"), "then.cell")
            then["direction"]?.let { expectMatch(JsonPrimitive(result.direction.wire), it, "then.direction") }
        }
        "space" -> {
            val result = spaceTarget(grid, direction, from, buildPrefs(w["prefs"]))
            expectMatch(JsonPrimitive(result.cell), then.getValue("cell"), "then.cell")
            expectMatch(JsonPrimitive(result.direction.wire), then.getValue("direction"), "then.direction")
            expectMatch(JsonPrimitive(result.clear), then.getValue("clear"), "then.clear")
        }
        else -> throw VectorMismatch("unknown navigation op \"$op\"")
    }
}

/**
 * Every value in `accept` must pass and every value in `reject` must fail for the case's
 * `solution`. Casing is ASCII-only (INV-1); the Turkish dotted and dotless i in the suite prove
 * a locale-aware port cannot slip through.
 */
private fun runComparator(c: JsonObject) {
    val solution = (c["solution"] as? JsonPrimitive)?.content ?: ""
    for (value in c.getValue("accept").jsonArray) {
        val v = (value as? JsonPrimitive)?.takeIf { it.isString }?.content ?: continue
        if (!matches(solution, v)) throw VectorMismatch("comparator solution \"$solution\": accept \"$v\" did not match")
    }
    for (value in c.getValue("reject").jsonArray) {
        val v = (value as? JsonPrimitive)?.takeIf { it.isString }?.content ?: continue
        if (matches(solution, v)) throw VectorMismatch("comparator solution \"$solution\": reject \"$v\" matched")
    }
}

/**
 * Apply each command in mailbox order through the two-phase driver, accumulating the full
 * sequenced stream. Concurrency collapses to this total order (PROTOCOL §10), and the
 * level-triggered check re-runs on same-count overwrites (DESIGN §3). A rejected trailing
 * command emits nothing (INV-4).
 */
private fun runCompletion(c: JsonObject) {
    val given = c.getValue("given").jsonObject
    val solution = buildSolution(given)
    var state = buildBoardState(given)
    val events = mutableListOf<JsonElement>()
    for (step in c.getValue("when").jsonArray) {
        val result = applyWithCompletion(state, asCommand(step.jsonObject), solution)
        state = result.state
        result.events.forEach { events.add(serializeEvent(it)) }
    }
    val then = c.getValue("then").jsonObject
    then["events"]?.let { expectMatch(JsonArray(events), it, "then.events") }
    then["state"]?.let { expectMatch(serializeState(state), it, "then.state") }
}

/**
 * The attributed check vote (PROTOCOL §10, D32): the vote driver's stream plus the reducer's
 * rejection convention. Apply each command in mailbox order through `applyWithVote`, accumulating
 * the sequenced stream of completion and vote events; a rejected command (the vote gates and the
 * reducer gates) emits nothing, consumes no seq (INV-2), and surfaces its code for `then.error`.
 * The when-steps are the vote commands: checkPuzzle (a proposal), castCheckVote, expireCheckVote,
 * and the cell mutations.
 */
private fun runCheck(c: JsonObject) {
    val given = c.getValue("given").jsonObject
    val solution = buildSolution(given)
    var state = buildBoardState(given)
    val events = mutableListOf<JsonElement>()
    var error: RejectionCode? = null
    for (step in c.getValue("when").jsonArray) {
        val result = applyWithVote(state, asVoteCommand(step.jsonObject), solution)
        state = result.state
        result.events.forEach { events.add(serializeEvent(it)) }
        if (result.error != null) error = result.error
    }
    val then = c.getValue("then").jsonObject
    then["events"]?.let { expectMatch(JsonArray(events), it, "then.events") }
    then["state"]?.let { expectMatch(serializeState(state), it, "then.state") }
    // then.error follows the reducer convention; unasserted when absent (assertion rule).
    if (then.containsKey("error")) {
        val actual: JsonElement = error?.let { JsonPrimitive(it.wire) } ?: JsonNull
        expectMatch(actual, then.getValue("error"), "then.error")
    }
}

/** The label the runner shows for a case: comparator by solution, everything else by name. */
fun caseLabel(family: VectorFamily, c: JsonObject): String =
    if (family == VectorFamily.COMPARATOR) {
        "solution \"${(c["solution"] as? JsonPrimitive)?.content ?: ""}\""
    } else {
        (c["name"] as? JsonPrimitive)?.content ?: "case"
    }

/** `then` is the whole structure of the pattern (packages/engine/src/structure.ts). */
private fun runNumbering(c: JsonObject) {
    val given = c.getValue("given").jsonObject
    fun whole(key: String) = given.getValue(key).jsonPrimitive.int
    fun squares(key: String) = (given[key] as? JsonArray).orEmpty().map { it.jsonPrimitive.int }.toSet()
    val bars = (given["bars"] as? JsonObject).orEmpty().entries.associate { (square, sides) ->
        val bits = sides.jsonPrimitive.int
        square.toInt() to Bars(right = bits and 1 != 0, below = bits and 2 != 0)
    }
    val structure = numberGrid(Pattern(whole("cols"), whole("rows"), squares("blocks"), squares("voids"), bars))

    fun plain(entries: List<Entry>) = JsonArray(
        entries.map { entry ->
            JsonObject(
                mapOf(
                    "number" to JsonPrimitive(entry.number),
                    "squares" to JsonArray(entry.squares.map { JsonPrimitive(it) }),
                ),
            )
        },
    )
    val actual = JsonObject(
        mapOf(
            "numbers" to JsonObject(structure.numbers.entries.associate { (k, v) -> "$k" to JsonPrimitive(v) }),
            "across" to plain(structure.across),
            "down" to plain(structure.down),
        ),
    )
    val then = c.getValue("then").jsonObject
    if (actual != then) throw VectorMismatch("numbering: expected $then, got $actual")
}
