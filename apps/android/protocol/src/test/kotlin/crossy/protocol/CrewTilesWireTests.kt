package crossy.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// `GET /crews/{id}/tiles` (PROTOCOL.md section 12d, "Puzzles laid out"), read as
// packages/protocol/src/crews/read.ts reads it. Twin of apps/ios CrewTilesWireTests.swift.
class CrewTilesWireTests {
    private fun json(text: String): JsonElement = ProtocolJson.parseToJsonElement(text)
    private fun fixture(): JsonObject = json(Fixtures.text(FixtureGroup.REST, "crew-tiles")).jsonObject
    private fun read(body: JsonElement): CrewTiles = ProtocolJson.decodeFromJsonElement(CrewTiles, body)

    private fun JsonObject.with(vararg changes: Pair<String, String?>): JsonObject =
        JsonObject((this + changes.map { (key, text) -> key to text?.let(::json) }).mapNotNull { (key, value) -> value?.let { key to it } }.toMap())

    /** The fixture with its one tile changed. Null takes a field away. */
    private fun tile(vararg changes: Pair<String, String?>): CrewTiles {
        val all = fixture()
        return read(JsonObject(all + ("tiles" to JsonArray(listOf(all.getValue("tiles").jsonArray[0].jsonObject.with(*changes))))))
    }

    @Test
    fun everyFieldReads_PROTOCOL12d() {
        val page = read(fixture())
        assertEquals(
            listOf(
                CrewStone(1, x = -7, y = 12, cols = 15, rows = 15, gameId = "g-1"),
                CrewStone(12, x = 12, y = -8, cols = 3, rows = 3, gameId = "g-12"),
            ),
            page.stones,
        )
        assertEquals(12, page.nextBefore)
        assertEquals(
            CrewTile(
                number = 12, stone = CrewTile.Place(12, -8),
                face = CrewPuzzleFace("g-12", "Second Breakfast", 3, 3, listOf("..#", "...", "#..")),
                solve = CrewSolve(412.0, listOf("u-maya"), others = 1), completedAt = "2026-12-22T19:41:00.000Z", open = true,
                people = listOf(CrewTile.Painter("u-maya", 0), CrewTile.Painter(null, 7)),
                squares = listOf(0, 0, null, 1, 0, 0, null, 1, 1), order = listOf(1, 0, 3, 4, 5, 7, 8),
                lead = CrewTile.Lead("closer", listOf(0), cell = 8),
            ),
            page.tiles.single(),
        )
    }

    /** Absent and null both read as a server that has none, which is not a floor with nothing on it. */
    @Test
    fun anAnswerWithNoStonesHasNone_andAnEmptyFloorIsEmpty_PROTOCOL12d() {
        assertNull(read(fixture().with("stones" to null)).stones)
        assertNull(read(JsonObject(fixture() + ("stones" to JsonNull))).stones)
        assertEquals(emptyList<CrewStone>(), read(fixture().with("stones" to "[]")).stones)
        assertNull(tile("stone" to null).tiles.single().stone)
    }

    @Test
    fun aStoneFromAServerThatDoesNotSayWhichPuzzleItIs_stillReads_PROTOCOL12d() = assertEquals(
        listOf(CrewStone(1, x = -7, y = 12, cols = 15, rows = 15, gameId = null)),
        read(fixture().with("stones" to """[{"number":1,"x":-7,"y":12,"cols":15,"rows":15}]""")).stones,
    )

    @Test
    fun aTileFromBeforeTitlesHasNoLead_andAKindNobodyKnowsStillReads_PROTOCOL12d() {
        assertNull(tile("lead" to null).tiles.single().lead)
        assertEquals(
            CrewTile.Lead("a-new-one", emptyList(), cell = null),
            tile("lead" to """{"kind":"a-new-one","by":[],"cell":null}""").tiles.single().lead,
        )
    }

    /** A square is an index into `people` and an order into the squares, so a tile with one that points nowhere is
     *  dropped, and alone. */
    @Test
    fun aTileThatDoesNotAddUpIsDropped() {
        val maya = """{"userId":"u-maya","slot":0}"""
        val wrong = listOf(
            "squares" to "[0,0]", "squares" to "[2,0,null,1,0,0,null,1,1]", "order" to "[9]",
            "people" to """[$maya,{"userId":"u-theo","slot":12}]""", "people" to "[$maya,null]",
            "lead" to """{"kind":"closer","by":[2],"cell":0}""", "lead" to """{"kind":"closer","by":[0],"cell":9}""",
            "stone" to """{"x":0.5,"y":12}""", "mask" to """["..A","...","#.."]""", "number" to "-1",
        )
        for (change in wrong) {
            val page = tile(change)
            assertEquals(0, page.tiles.size, "$change")
            assertEquals(2, page.stones?.size)
        }
    }

    @Test
    fun aLetterAClueOrACodeGoesNoFurther_INV6() {
        val page = tile("solution" to "\"ABCDEFG\"", "clues" to """["1A"]""", "inviteCode" to "\"ABCD2345\"")
        assertEquals(read(fixture()), page)
        assertFalse("ABCDEFG" in page.toString())
        assertTrue("closer" in page.toString())
    }
}
