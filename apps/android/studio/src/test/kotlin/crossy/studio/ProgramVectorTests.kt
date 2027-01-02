package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.util.concurrent.CompletionException
import kotlin.math.abs

/** Every file of vectors/studio against the program the app ships with, so no rule goes unheld for want of a port. */
class ProgramVectorTests {
    private val nothing = JsonArray(emptyList())
    private val rules: Map<String, (VectorCase) -> Unit> = mapOf(
        "create.json" to ::aNewPuzzle,
        "document.json" to ::whatIsSound_INVS4,
        "look/document.json" to ::whatIsSound_INVS4,
        "files/document.json" to ::whatIsSound_INVS4,
        "migrate.json" to { assertSame(it.then, StudioRules.ask("migrate", "document" to it["given"])) },
        "derive.json" to { assertEquals(emptyList<String>(), mismatches(ask("derive", it), it.then)) },
        "check.json" to { assertSame(it.then, ask("check", it)) },
        "look/check.json" to { assertSame(it.then, ask("check", it)) },
        "files/check.json" to { assertSame(it.then, ask("check", it)) },
        "warnings.json" to { assertSame(it.then, ask("warnings", it)) },
        "publish.json" to ::publishing_INVS12,
        "commands.json" to ::commands_INVS4,
        "look/commands.json" to ::commands_INVS4,
        "files/commands.json" to ::commands_INVS4,
        "merge.json" to ::merging_INVS7,
        "look/merge.json" to ::merging_INVS7,
        "standing.json" to { assertSame(it.then, ask("standing", it, "options" to it["when"])) },
        "place.json" to ::placing_INVS16,
        "left.json" to ::leaving,
        "look/kept.json" to ::keepingALook_INVS15,
        "look/strip.json" to { assertNear(ask("strip", it), it.then, "") },
    )

    @TestFactory
    fun theVectors(): List<DynamicTest> = rules.flatMap { (file, rule) ->
        StudioVectors.cases(file).map { case -> dynamicTest("$file: $case") { rule(case) } }
    }

    @Test
    fun everyFileOfTheFamilyIsPlayed() = assertEquals(StudioVectors.files, rules.keys.sorted())

    private fun ask(rule: String, case: VectorCase, vararg more: Pair<String, JsonElement?>) =
        StudioRules.ask(rule, "document" to case.drawn, *more)

    private fun assertSound(document: JsonElement) =
        assertEquals(nothing, StudioRules.ask("validate", "document" to document), "INV-S4")

    private fun assertOutcome(then: JsonObject, document: JsonElement) =
        assertEquals(emptyList<String>(), outcomeMismatches(document.jsonObject, then))

    private fun aNewPuzzle(case: VectorCase) {
        val document = StudioRules.ask("create", "options" to case["when"]).jsonObject
        assertEquals(emptyList<String>(), mismatches(document, case.then))
        case.then.jsonObject["answers"]?.let { assertSame(it, document["answers"]) }
        assertSound(document)
    }

    private fun whatIsSound_INVS4(case: VectorCase) =
        assertSame(case.then, StudioRules.ask("validate", "document" to edited(case.drawn, case["edit"])))

    private fun commands_INVS4(case: VectorCase) {
        val then = case.then.jsonObject
        val before = case.drawn
        val after = StudioRules.after(before, case["when"]!!)
        assertSound(before)
        assertSound(after)
        assertEquals("unchanged" in then, isSame(after, before), "unchanged")
        assertOutcome(then, after)
        // A look is one value to this module, and the website's addresses go inside it.
        if ("look" in then || "look" in before) return
        then["changes"]?.let { assertEquals(strings(it), changes(opened(before), opened(after)).map { it.path }) }
    }

    private fun merging_INVS7(case: VectorCase) {
        val then = case.then.jsonObject
        val base = case.drawn
        val mine = StudioRules.after(base, case["mine"]!!)
        val theirs = StudioRules.after(base, case["theirs"]!!)
        for ((one, two) in listOf(mine to theirs, theirs to mine)) {
            val merged = StudioRules.ask("merge", "base" to base, "mine" to one, "theirs" to two).jsonObject
            assertEquals(then["status"], merged["status"])
            merged["document"]?.let { document ->
                assertSound(document)
                assertOutcome(then, document)
            }
        }
    }

    private fun publishing_INVS12(case: VectorCase) {
        val then = case.then.jsonObject
        assertSame(then["errors"] ?: nothing, ask("check", case))
        assertSame(then["warnings"] ?: nothing, ask("warnings", case))
        if ("compiled" in then) assertSame(then["compiled"], ask("compile", case))
        else assertThrows(CompletionException::class.java) { ask("compile", case) }
    }

    private fun placing_INVS16(case: VectorCase) {
        val then = case.then.jsonObject
        val placed = ask("place", case, "placements" to case["when"]).jsonObject
        then["cannot"]?.let { return assertSame(it.jsonObject + ("status" to JsonPrimitive("cannot")), placed) }
        val commands = placed.getValue("commands")
        if ("unchanged" in then) assertEquals(nothing, commands)
        val after = StudioRules.after(case.drawn, commands)
        assertSound(after)
        assertOutcome(then, after)
        val entries = StudioRules.ask("derive", "document" to after).jsonObject.getValue("entries").jsonArray
        for (entry in case["when"]!!.jsonArray.map { it.jsonObject }) {
            val there = entry.getValue("to").jsonObject + ("letters" to entry.getValue("letters"))
            assertTrue(entries.any { mismatches(it, there).isEmpty() }, "$there is in the grid")
        }
    }

    private fun leaving(case: VectorCase) {
        val after = StudioRules.after(case.drawn, case["when"]!!)
        assertSame(case.then, StudioRules.ask("left", "before" to case.drawn, "after" to after))
        assertSame(nothing, StudioRules.ask("left", "before" to case.drawn, "after" to case.drawn))
    }

    private fun keepingALook_INVS15(case: VectorCase) {
        fun dressed(look: JsonElement?) = if (look == null) case.drawn else case.drawn + ("look" to look)
        val base = dressed(case["look"])
        val mine = StudioRules.after(base, case["when"]!!)
        assertOutcome(case.then.jsonObject + ("look" to (case["look"] ?: JsonNull)), mine)
        val theirs = case["theirs"] ?: return
        val merged = StudioRules.ask("merge", "base" to base, "mine" to mine, "theirs" to dressed(theirs)).jsonObject
        assertOutcome(case.then.jsonObject + ("look" to theirs), merged.getValue("document"))
    }

    /** As `mismatches`, with numbers within 0.001 and a null for what is not there. */
    private fun assertNear(actual: JsonElement?, expected: JsonElement, at: String) {
        val number = expected.double
        when {
            number != null -> assertTrue(abs(number - (actual.double ?: Double.NaN)) < 0.001, "$at: $actual is not $expected")
            expected is JsonObject -> for ((key, value) in expected) assertNear(actual.obj?.get(key), value, "$at.$key")
            expected is JsonArray -> {
                assertEquals(expected.size, actual.list?.size, at)
                expected.forEachIndexed { i, value -> assertNear(actual.list!![i], value, "$at[$i]") }
            }
            else -> assertEquals(expected, actual ?: JsonNull, at)
        }
    }
}
