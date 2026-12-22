// The board that makes room (design/solve/SALIENCE.md), from the vectors all three platforms run: a
// board's state to what steps back (board.json, Y2 to Y9 and Y17), when it does (clock.json, Y12 to
// Y16), and each layer's tier (layers.json, Y1). links.json is SalienceLinksTests.

package crossy.ui

import crossy.ui.SalienceVectors.flag
import crossy.ui.SalienceVectors.int
import crossy.ui.SalienceVectors.ints
import crossy.ui.SalienceVectors.only
import crossy.ui.SalienceVectors.text
import crossy.ui.SalienceVectors.texts
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

class SalienceVectorTests {
    @Test
    fun `Y1 Android's table is the file's rows for Android, tier for tier`() {
        val rows = SalienceVectors.load("layers.json").map { it.jsonObject.only("layer", "tier", "on") }
        for (row in rows) assertTrue(row.text("tier") in setOf("never", "asks", "back"), row.text("layer"))
        assertEquals(
            rows.filter { "android" in it.getValue("on").texts() }.associate { it.text("layer") to it.text("tier") },
            BoardLayer.entries.associate { it.id to it.tier.id },
        )
    }

    @TestFactory
    fun `board json, Y2 to Y9 and Y17`() = SalienceVectors.cases("board.json") { c ->
        val given = c.getValue("given").jsonObject
            .only("grid", "on", "status", "viewer", "linked", "leaving", "friends", "stickers", "call")
        val grid = given.getValue("grid").texts()
        val cols = grid.first().length
        val geometry = GridGeometry(
            rows = grid.size,
            cols = cols,
            blocks = grid.joinToString("").withIndex().filter { it.value == '#' }.map { it.index }.toSet(),
            circles = emptySet(),
            shadedCircles = emptySet(),
            numbers = emptyMap(),
        )
        fun cursor(o: JsonObject) = GridSelection(o.int("cell"), isAcross = o.text("direction") == "across")
        fun word(s: GridSelection) = geometry.wordCells(s.cell, s.isAcross)
        fun rows(square: (Int) -> Char) = buildJsonArray {
            for (r in grid.indices) {
                add(JsonPrimitive(String(CharArray(cols) { x -> (r * cols + x).let { if (it in geometry.blocks) '#' else square(it) } })))
            }
        }
        val viewer = given.getValue("viewer").takeUnless { it is JsonNull }?.let { cursor(it.jsonObject) }
        val friends = given.getValue("friends").jsonArray.map { cursor(it.jsonObject) }
        val call = given["call"]?.jsonObject?.only("word", "squares", "ducking")
        val facts = SalienceFacts(
            on = given.flag("on"),
            live = given.text("status") == "ongoing",
            cell = viewer?.cell,
            word = viewer?.let(::word) ?: emptySet(),
            linked = given.getValue("linked").ints().toSet(),
            friends = friends.size,
            called = call?.let { it.getValue("word").ints().toSet() + it.getValue("squares").ints() } ?: emptySet(),
        )
        val salience = facts.decide(leaving = given["leaving"]?.ints()?.toSet())
        val then = buildJsonObject {
            put("back", JsonPrimitive(salience != null))
            if (salience != null) {
                put(
                    "squares",
                    rows {
                        when (salience.place(it)) {
                            Salience.Place.OWN -> 'y'
                            Salience.Place.ASKS -> 'a'
                            Salience.Place.KEPT -> 'k'
                            Salience.Place.REST -> 's'
                        }
                    },
                )
                put(
                    "friends",
                    buildJsonArray {
                        for (f in friends) {
                            val coat = salience.strength(BoardLayer.FRIEND_COAT, f.cell, level = 1f)
                            // The coat, the arrow, the puck and the count are one mark.
                            for (layer in listOf(BoardLayer.FRIEND_ARROW, BoardLayer.FRIEND_PUCK, BoardLayer.FRIEND_COUNT)) {
                                assertEquals(coat, salience.strength(layer, f.cell, level = 1f))
                            }
                            add(
                                buildJsonObject {
                                    put("mark", gives(coat))
                                    put("word", gives(salience.strength(BoardLayer.FRIEND_WORD_OUTLINE, word(f), level = 1f)))
                                },
                            )
                        }
                    },
                )
                put("stickers", gives(salience.layerStrength(level = 1f)))
            }
            if (call?.flag("ducking") == true) {
                val duck = BoardDuck(forward = call.getValue("word").ints().toSet())
                put("ducked", rows { if (duck.isForward(it, facts.word, facts.cell)) '.' else 'd' })
            }
        }
        assertEquals(normal(c.getValue("then").jsonObject), normal(then))
    }

    /** A strength as the vectors say it: how much is given up, whole numbers without a point. */
    private fun gives(strength: Float): JsonPrimitive = JsonPrimitive(1f - strength)

    /** Numbers compare as numbers, so 0 and 0.0 are one. */
    private fun normal(o: JsonObject): Map<String, Any> = o.mapValues { (key, value) ->
        when (key) {
            "friends" -> value.jsonArray.map { f -> f.jsonObject.mapValues { it.value.jsonPrimitive.float } }
            "stickers" -> value.jsonPrimitive.float
            else -> value
        }
    }

    private fun clockOf(c: JsonObject, at: Long): SalienceClock =
        c.getValue("when").jsonArray.map { it.jsonObject.only("at", "applies", "wants") }
            .filter { it.getValue("at").jsonPrimitive.long <= at }
            .fold(SalienceClock()) { clock, w ->
                clock.told(applies = w.flag("applies"), wants = w.flag("wants"), now = w.getValue("at").jsonPrimitive.long)
            }

    @TestFactory
    fun `clock json, Y12 to Y16`() = SalienceVectors.cases("clock.json") { c ->
        val reduced = c.getValue("given").jsonObject.only("reduced").flag("reduced")
        for (ask in c.getValue("then").jsonArray.map { it.jsonObject.only("at", "stage", "level") }) {
            val at = ask.getValue("at").jsonPrimitive.long
            val clock = clockOf(c, at)
            assertEquals(ask.text("stage"), clock.stage(at, reduced).id, "at $at")
            val level = clock.level(at, reduced)
            assertTrue(level in 0f..1f, "at $at: $level")
            ask["level"]?.let { assertEquals(it.jsonPrimitive.float, level, "at $at") }
        }
    }

    @TestFactory
    fun `Y12 Y13 asked only at the changes it names, the clock is never late`() = SalienceVectors.cases("clock.json") { c ->
        val reduced = c.getValue("given").jsonObject.flag("reduced")
        val told = c.getValue("when").jsonArray.map { it.jsonObject }.groupBy { it.getValue("at").jsonPrimitive.long }
        var clock = SalienceClock()
        var next: Long? = null
        var stage = SalienceStage.FORWARD
        for (at in 0L..4_000L) {
            val now = told[at].orEmpty()
            for (w in now) clock = clock.told(w.flag("applies"), w.flag("wants"), at)
            if (now.isNotEmpty() || at == next) {
                clock = clock.settled(at)
                stage = clock.stage(at, reduced)
                next = clock.nextChange(at, reduced)
            }
            assertEquals(clock.stage(at, reduced), stage, "at $at")
        }
    }

    @Test
    fun `Y13 the legs ease one way, down in 200 ms and up in 250, and neither outlasts the wait`() {
        val down = SalienceClock().told(applies = true, wants = true, now = 0)
        val levels = (300L..500L).map { down.level(it, reduceMotion = false) }
        assertEquals(levels.sorted(), levels)
        assertTrue(down.level(400, false) > 0.5f, "out: most of the way by half time")
        val up = down.settled(1_000).told(applies = true, wants = false, now = 1_000)
        val back = (1_300L..1_550L).map { up.level(it, reduceMotion = false) }
        assertEquals(back.sortedDescending(), back)
        assertEquals(0.5f, up.level(1_425, false), 1e-3f)
        assertTrue(SalienceClock.STEP_MILLIS <= SalienceClock.WAIT_MILLIS && SalienceClock.RETURN_MILLIS <= SalienceClock.WAIT_MILLIS)
    }

    @Test
    fun `Y9 a layer gives up strength with the level, and only a layer that steps back gives any`() {
        val salience = SalienceFacts(true, true, cell = 0, word = setOf(0, 1), linked = setOf(9), friends = 1).decide()!!
        assertEquals(0.75f, salience.strength(BoardLayer.FRIEND_PUCK, 5, level = 0.5f))
        for (layer in BoardLayer.entries) {
            val given = salience.strength(layer, 5, level = 1f)
            assertEquals(if (layer.tier == LayerTier.BACK) 0.5f else 1f, given, layer.id)
            assertEquals(1f, salience.strength(layer, 5, level = 0f), layer.id)
        }
    }
}
