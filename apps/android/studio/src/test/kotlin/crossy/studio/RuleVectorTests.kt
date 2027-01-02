package crossy.studio

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** vectors/studio against this module's own rules. What a maker did in a case is done by the program the app ships with. */
class RuleVectorTests {
    private val rules: Map<String, (VectorCase) -> Unit> = mapOf(
        "document.json" to ::whatIsSound_INVS4,
        "files/document.json" to ::whatIsSound_INVS4,
        "migrate.json" to ::anOldDocumentOpens_INVS9,
        "derive.json" to ::entriesAndNumbers_INVS3,
        "check.json" to { assertEquals(it.then, plain(problemsOf(it.document()))) },
        "files/check.json" to { assertEquals(it.then, plain(problemsOf(it.document()))) },
        "publish.json" to ::whatARoomIsGiven_INVS12,
        "merge.json" to ::twoDevicesAsOne_INVS7,
        "look/kept.json" to ::aLookIsKept_INVS15,
    )

    @TestFactory
    fun theVectors(): List<DynamicTest> = rules.flatMap { (file, rule) ->
        StudioVectors.cases(file).map { case -> dynamicTest("$file: $case") { rule(case) } }
    }

    @Test
    fun everyFileIsHeldToHereOrListedAsNotPorted() {
        val listed = readJson(StudioVectors.notPorted.readText()).obj!!["files"].obj!!
        assertTrue(listed.values.all { !it.string.isNullOrBlank() }, "each has its reason")
        assertEquals(StudioVectors.files, (rules.keys + listed.keys).sorted())
        assertEquals(emptySet<String>(), rules.keys intersect listed.keys)
    }

    private fun whatIsSound_INVS4(case: VectorCase) {
        val broken = validate(edited(case.drawn, case["edit"])).map { mapOf("rule" to it.rule, "at" to it.at) }
        assertEquals(case.then, JsonArray(broken.map { one -> JsonObject(one.mapValues { JsonPrimitive(it.value) }) }))
    }

    private fun anOldDocumentOpens_INVS9(case: VectorCase) {
        assertSame(case.then, opened(case["given"]).json)
        assertSame(case.then, opened(case.then).json)
    }

    /** As much of a view as this module works out. The whole of it is the program's (ProgramVectorTests). */
    private fun entriesAndNumbers_INVS3(case: VectorCase) {
        val entries = PuzzleEntries(case.document()).all
        val known = setOf("dir", "row", "col", "number", "squares", "letters")
        case.then.obj!!["entries"].list?.let { expected ->
            val actual = entries.map { entry ->
                val squares = JsonArray(entry.squares.map(::JsonPrimitive))
                plain(entry.place) + ("number" to JsonPrimitive(entry.number)) + ("squares" to squares) +
                    ("letters" to JsonPrimitive(entry.letters))
            }
            val asked = JsonArray(expected.map { entry -> JsonObject(entry.jsonObject.filterKeys { it in known }) })
            assertEquals(emptyList<String>(), mismatches(JsonArray(actual), asked))
        }
        case.then.obj!!["slices"].obj?.get("numbers").obj?.let { expected ->
            assertSame(expected, JsonObject(entries.associate { "${it.squares.first()}" to JsonPrimitive(it.number) }))
        }
    }

    private fun whatARoomIsGiven_INVS12(case: VectorCase) {
        val document = case.document()
        val then = case.then.jsonObject
        assertEquals(then["errors"] ?: JsonArray(emptyList()), plain(problemsOf(document)))
        assertSame(then["compiled"], compiled(document))
        assertEquals("compiled" in then, printOf(document) != null)
    }

    private fun twoDevicesAsOne_INVS7(case: VectorCase) {
        val base = case.document()
        val mine = opened(StudioRules.after(base.json, case["mine"]!!))
        val theirs = opened(StudioRules.after(base.json, case["theirs"]!!))
        for (merged in listOf(merge(base, mine, theirs), merge(base, theirs, mine))) {
            assertEquals(case.then.jsonObject["status"].string, if (merged == null) "clash" else "merged")
            if (merged != null) assertEquals(emptyList<String>(), outcomeMismatches(merged.json, case.then.jsonObject))
        }
    }

    private fun aLookIsKept_INVS15(case: VectorCase) {
        fun dressed(document: JsonObject, look: JsonElement?) = opened(if (look == null) document else document + ("look" to look))
        val base = dressed(case.drawn, case["look"])
        val mine = opened(StudioRules.after(base.json, case["when"]!!))
        assertSame(case["look"], mine.json["look"])
        assertEquals(mine, opened(base.patched(changes(base, mine))), "its changes, put in")
        val look = case["theirs"] ?: return
        val theirs = dressed(base.json, look)
        for (merged in listOf(merge(base, mine, theirs), merge(base, theirs, mine))) {
            assertEquals(emptyList<String>(), outcomeMismatches(merged!!.json, case.then.jsonObject + ("look" to look)))
        }
    }
}

private fun plain(place: Place) =
    JsonObject(mapOf("dir" to JsonPrimitive(place.dir.word), "row" to JsonPrimitive(place.row), "col" to JsonPrimitive(place.col)))

/** As the vectors write a problem: a list that is not there is one it is not about. */
private fun plain(problems: List<Problem>) = JsonArray(
    problems.map { problem ->
        val about = buildMap {
            if (problem.squares.isNotEmpty()) put("squares", JsonArray(problem.squares.map(::JsonPrimitive)))
            if (problem.entries.isNotEmpty()) put("entries", JsonArray(problem.entries.map(::plain)))
            problem.size?.let { (rows, cols) ->
                val size = mapOf("rows" to rows, "cols" to cols, "max" to PLAYABLE_SIDE)
                put("data", JsonObject(size.mapValues { JsonPrimitive(it.value) }))
            }
            problem.names?.let { names ->
                val theirs = mapOf("byline" to names.byline, "copyright" to names.copyright).filterValues { it != null }
                put("data", JsonObject(theirs.mapValues { JsonPrimitive(it.value) }))
            }
        }
        JsonObject(mapOf("code" to JsonPrimitive(problem.code.name)) + about)
    },
)
