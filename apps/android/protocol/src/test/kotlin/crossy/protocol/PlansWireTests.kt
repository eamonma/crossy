package crossy.protocol

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

// `GET /me/usage` (PROTOCOL.md section 12f), read as packages/protocol/src/plans/read.ts reads it: the
// section's example, and the cases of plans.wire.test.ts beside that file. Twin of iOS PlanWireTests.swift.
class PlansWireTests {
    private fun json(text: String): JsonElement = ProtocolJson.parseToJsonElement(text)
    private val body: JsonObject = json(Fixtures.text(FixtureGroup.REST, "usage")).jsonObject
    private val limit: JsonObject = body.getValue("limits").jsonArray[0].jsonObject

    private fun read(json: JsonElement): Usage = ProtocolJson.decodeFromJsonElement(Usage, json)
    private fun JsonObject.with(vararg changes: Pair<String, JsonElement>) = JsonObject(this + changes)
    private fun limits(vararg rows: JsonElement) = body.with("limits" to JsonArray(rows.toList()))

    /** The example with its limit changed. */
    private fun changed(vararg changes: Pair<String, JsonElement>): LimitUsage = read(limits(limit.with(*changes))).limits.single()

    private fun puzzles(row: String): List<UsedPuzzle>? = changed("puzzles" to json("[$row]")).puzzles

    @Test
    fun theExampleReadsWhole_PROTOCOL12f() {
        val usage = read(body)
        assertEquals(Plan.DELUXE, usage.plan)
        assertFalse(usage.card)
        val limit = usage.limits.single()
        assertEquals(LimitName.SLOP_PUZZLES, limit.name)
        assertEquals(listOf(5, 24, 3), listOf(limit.count, limit.hours, limit.left))
        assertEquals("2026-12-25T18:10:00.000Z", limit.resetsAt)
        assertEquals("2026-12-24T19:02:00.000Z", limit.lastUsedAt)
        assertEquals(listOf("Coo d'État"), limit.puzzles?.map { it.title })
        assertEquals(9, limit.puzzles?.first()?.mask?.size)
    }

    @Test
    fun aPatternWithAnythingButSquares_isLeftOut_INV6() {
        for (mask in listOf("""["CAT"]""", "[]", """[".#","."]""", "null", """[""]""")) {
            assertEquals(emptyList<UsedPuzzle>(), puzzles("""{"gameId":"g1","title":null,"mask":$mask}"""), mask)
        }
    }

    /** A row that says more than was promised says it to nobody. */
    @Test
    fun anAnswerOrAClueHasNowhereToGo_INV6() {
        assertEquals(
            listOf(UsedPuzzle("g1", "T", listOf("..#"))),
            puzzles("""{"gameId":"g1","title":"T","mask":["..#"],"solution":["A"],"words":"cats"}"""),
        )
    }

    @Test
    fun aLimitThisAppHasNoNameFor_isLeftOut_PROTOCOL12f() {
        val other = limit.with("name" to JsonPrimitive("somethingElse"))
        assertEquals(read(body), read(limits(other, limit)))
        assertEquals(emptyList<LimitUsage>(), read(limits(other)).limits)
        assertEquals(emptyList<LimitUsage>(), read(limits()).limits)
        assertEquals(emptyList<LimitUsage>(), read(limits(limit.with("left" to JsonPrimitive(-1)))).limits)
    }

    @Test
    fun aThingThatMakesNoPuzzles_andOneNotUsedYet_PROTOCOL12f() {
        val limit = changed("puzzles" to JsonNull, "resetsAt" to JsonNull, "lastUsedAt" to JsonNull)
        assertNull(limit.puzzles)
        assertNull(limit.resetsAt)
        assertNull(limit.lastUsedAt)
    }

    @Test
    fun aPlanThisAppHasNoNameFor_isNoAnswer_PROTOCOL12f() {
        for (bad in listOf(body.with("plan" to JsonPrimitive("grand")), JsonObject(emptyMap()), JsonPrimitive("deluxe"))) {
            assertThrows<SerializationException> { read(bad) }
        }
    }

    /** A title is what its owner typed. */
    @Test
    fun aTitleIsNotPrinted_INVS11() {
        assertFalse("${read(body)}".contains("Coo"))
    }
}
