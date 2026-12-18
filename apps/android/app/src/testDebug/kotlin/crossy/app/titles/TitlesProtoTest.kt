// The titles prototype (debug only), on titles version 2 (ENDGAME.md section 5.9): the wire's
// `titles` body, `{ reveal: [{ kind, userIds, atSeconds, cells, name, line }] }`, up to five in
// playing order, the rarest last. The bill keeps the server's order and never re-sorts by moment or
// any count (ENDGAME-SURFACE.md rule 19); a line is never cut short of its reading time (rules 5
// and 25); each name and line is said from the catalog by its key and typed values, and a title
// whose key, value type or argument this build does not know is dropped. The twin of the iOS lab's
// TitlesProtoTests.

package crossy.app.titles

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TitlesProtoTest {
    init {
        TitlesEnglish.install()
    }

    private fun typed(tag: String, value: Number) = JsonObject(mapOf(tag to JsonPrimitive(value)))

    private fun count(n: Int): Map<String, JsonElement> = mapOf("count" to typed("count", n), "amount" to typed("numeral", n))

    private fun title(users: List<String>, at: Double, n: Int) = Title(
        kind = "proofreader", userIds = users, atSeconds = at, cells = listOf(0),
        name = Sentence("proofreader.name", emptyMap()), line = Sentence("proofreader.line", count(n)),
    )

    // The bill

    @Test
    fun inv19_theBillKeepsTheServersOrderNeverByMomentOrCount() {
        // The rarest last, whatever their moments: the biggest count first, the latest moment first.
        val titles = Titles(listOf(title(listOf("a"), 300.0, 40), title(listOf("b", "c"), 100.0, 3), title(emptyList(), 200.0, 1)))
        assertEquals(listOf(Bill.Card.Person(0), Bill.Card.Together(1), Bill.Card.Together(2)), Bill.cards(titles))
    }

    @Test
    fun theRoomsMomentIsTheRarestTitleThatNamesNobody() {
        assertNull(Bill.roomMoment(Titles(listOf(title(listOf("a"), 1.0, 3)))))
        val two = Titles(listOf(title(emptyList(), 5.0, 3), title(listOf("a"), 1.0, 3), title(emptyList(), 9.0, 3)))
        assertEquals(2, Bill.roomMoment(two))
    }

    // The reel

    @Test
    fun eachCardStandsItsReadingTimeBetweenTheFloorAndTheCeiling() {
        val nine = "Bea The proofreader For putting six wrong letters right."
        val thirty = List(30) { "word" }.joinToString(" ")
        val slots = Reel.schedule(listOf(nine, "Wren", thirty), gap = 0.5)
        assertEquals(3, slots.size)
        assertEquals(0.0, slots[0].start, 1e-9)
        assertEquals(0.5 + 9 / 2.8, slots[0].stand, 1e-9)
        assertEquals(0.5 + 9 / 2.8 + 0.5, slots[1].start, 1e-9)
        assertEquals(1.6, slots[1].stand, 1e-9)
        assertEquals(slots[1].start + 1.6 + 0.5, slots[2].start, 1e-9)
        assertEquals(4.5, slots[2].stand, 1e-9)
    }

    @Test
    fun theReelSaysWhichCardIsUpAndNeverCutsOneShort() {
        val slots = Reel.schedule(listOf("a b c d e f", "g"), gap = 0.4)
        assertEquals(0, Reel.up(0.0, slots))
        assertEquals(0, Reel.up(slots[0].stand + 0.2, slots))
        assertEquals(1, Reel.up(slots[1].start, slots))
        assertEquals(1, Reel.up(999.0, slots))
        assertNull(Reel.up(-1.0, slots))
    }

    // The words, in the catalog's English (TitlesEnglish)

    @Test
    fun aNameAndALineAreSaidFromTheCatalogWithTheirNumerals() {
        assertEquals("The safecracker", TitleWords.say(Sentence("safecracker.name", emptyMap())))
        assertEquals("For putting six wrong letters right in one pass.", TitleWords.say(Sentence("proofreader.line", count(6))))
        assertEquals(
            "For 14 squares in 28 seconds.",
            TitleWords.say(Sentence("sprinter.line", count(14) + ("span" to typed("duration", 28.4)))),
        )
        assertEquals(
            "All 186 squares in nine minutes.",
            TitleWords.say(Sentence("blitz.line", mapOf("squares" to typed("number", 186), "span" to typed("duration", 540)))),
        )
        assertEquals(
            "For turning up 12 minutes in and solving 23 squares.",
            TitleWords.say(Sentence("cavalry.line", count(23) + ("time" to typed("time", 720)))),
        )
    }

    @Test
    fun aLineThisBuildCannotSayIsNull_theFirstTitlesKeysIncluded() {
        assertNull(TitleWords.say(Sentence("unheardOf.name", emptyMap())))
        assertNull(TitleWords.say(Sentence("closer.line", mapOf("clue" to typed("colour", 1)))))
        assertNull(TitleWords.say(Sentence("proofreader.line", emptyMap())))
        assertNull(TitleWords.say(Sentence("proofreader.line", count(6) + ("colour" to typed("count", 1)))))
        // Version 1's keys stay in the catalog until the coordinator removes them; the lab no longer
        // reads them.
        assertNull(TitleWords.say(Sentence("name.run.a", emptyMap())))
        assertNull(TitleWords.say(Sentence("credit.fixed", count(3))))
    }

    // The wire

    @Test
    fun theWireBodyReadsEveryTitleInTheOrderSent() {
        val body = Json.parseToJsonElement(
            """
            {"reveal":[
              {"kind":"seesaw","userIds":["u1","u2"],"atSeconds":40,"cells":[9,8],
               "name":{"key":"seesaw.name","args":{}},
               "line":{"key":"seesaw.lineEvery","args":{"clue":{"clue":{"number":31,"direction":"across"}}}}},
              {"kind":"all-hands","userIds":[],"atSeconds":12.5,"cells":[3,4],
               "name":{"key":"allHands.name","args":{}},
               "line":{"key":"allHands.line","args":{"clue":{"clue":{"number":18,"direction":"across"}}}}}
            ]}
            """.trimIndent(),
        )
        val titles = TitlesWire.read(body)!!
        assertEquals(listOf("seesaw", "all-hands"), titles.reveal.map { it.kind })
        assertEquals(listOf("u1", "u2"), titles.reveal[0].userIds)
        assertEquals(emptyList<String>(), titles.reveal[1].userIds)
        assertEquals(listOf(3, 4), titles.reveal[1].cells)
        assertEquals(12.5, titles.reveal[1].atSeconds, 1e-12)
        assertEquals("For taking turns on every square of 31 Across.", TitleWords.say(titles.reveal[0].line))
        assertEquals("All hands", TitleWords.say(titles.reveal[1].name))
    }

    @Test
    fun aTitleThisBuildCannotReadOrSayIsDroppedAndTheRestStand() {
        val body = Json.parseToJsonElement(
            """
            {"reveal":[
              {"kind":"later","userIds":["u1"],"atSeconds":1,"cells":[],
               "name":{"key":"someday.name","args":{}},"line":{"key":"someday.line","args":{}}},
              {"kind":"closer","userIds":["u1"],"atSeconds":2,"cells":[0],
               "name":{"key":"closer.name","args":{}},
               "line":{"key":"closer.line","args":{"clue":{"glyph":"A"},"span":{"duration":20}}}},
              {"kind":"jinx","userIds":["u1",7],"atSeconds":3,"cells":[0],
               "name":{"key":"jinx.name","args":{}},
               "line":{"key":"jinx.line","args":{"clue":{"clue":{"number":5,"direction":"down"}}}}},
              {"kind":"veto","userIds":[],"atSeconds":4,"cells":[],
               "name":{"key":"veto.name","args":{}},"line":{"key":"veto.line","args":{"time":{"time":1115}}}}
            ]}
            """.trimIndent(),
        )
        assertEquals(listOf("veto"), TitlesWire.read(body)!!.reveal.map { it.kind })
        assertNull(TitlesWire.read(Json.parseToJsonElement("""{"credits":[]}""")))
    }

    // The rooms

    private val rooms = TitlesFixtures.read(File("src/debug/assets/titles-proto/rooms.json").readText())

    @Test
    fun theRoomsAreTheWebPrototypesRoomsWithTheSameReveals() {
        val web = Json.parseToJsonElement(File("../../web/src/demo/titles/rooms.json").readText()).jsonArray
        assertEquals(web.map { it.jsonObject["key"]!!.jsonPrimitive.content }.toSet(), rooms.map { it.key }.toSet())
        for (w in web.map { it.jsonObject }) {
            val key = w["key"]!!.jsonPrimitive.content
            val room = rooms.first { it.key == key }
            assertEquals(TitlesWire.read(w["body"]!!.jsonObject["titles"]), room.titles, key)
            assertEquals(w["members"]!!.jsonArray.map { it.jsonObject["userId"]!!.jsonPrimitive.content }, room.people.map { it.userId }, key)
        }
    }

    @Test
    fun everyRoomSaysEveryTitle_upToFive_andSomeAreTheRooms() {
        assertEquals(6, rooms.size)
        for (room in rooms) {
            assertTrue(room.titles.reveal.size <= 5, room.key)
            for (t in room.titles.reveal) {
                assertNotNull(TitleWords.say(t.name), "${room.key} ${t.name.key}")
                assertNotNull(TitleWords.say(t.line), "${room.key} ${t.line.key}")
                for (id in t.userIds) assertNotNull(room.person(id), "${room.key} $id")
            }
        }
        val all = rooms.flatMap { it.titles.reveal }
        assertTrue(all.any { it.userIds.isEmpty() && it.cells.isNotEmpty() })
        assertTrue(all.any { it.userIds.size > 1 })
    }
}

// vectors/endgame/titles: lines.json and keys.json

class TitlesProtoVectorTest {
    init {
        TitlesEnglish.install()
    }

    private fun vector(name: String) = Json.parseToJsonElement(File("../../../vectors/endgame/titles/$name").readText())

    /** Each case's titles said aloud: the name, then the line (ENDGAME.md section 5.9's table). */
    private val said: Map<String, List<List<String>>> = mapOf(
        "every kind's line in a room, in the stored order" to listOf(
            listOf("The sprinter", "For 14 squares in 28 seconds."),
            listOf("The headliner", "For all 15 squares of 17 Across, in 12 seconds."),
            listOf("The ice breaker", "For the right letter in 37 Across that ended three minutes without one."),
            listOf(
                "The can opener",
                "For the right letter in 12 Across after one minute without one. Then 24 more followed inside a minute.",
            ),
            listOf("The saboteur", "For wiping 10 squares we’d already solved. We had them back in nine seconds."),
            listOf("The proofreader", "For putting six wrong letters right in one pass."),
            listOf("The referee", "For calling a check 19 minutes in. It caught three wrong squares."),
            listOf("The house sitter", "For 31 squares, alone, while everyone else was away."),
            listOf("The bloodhound", "For finding the one wrong square in a full grid. It took three minutes."),
            listOf("The closer", "For the very last square, in 14 Across. It held out for two minutes."),
            listOf("The safecracker", "For one square in 14 Down, cracked on try number five."),
            listOf("The cavalry", "For turning up 12 minutes in and solving 23 squares."),
            listOf("The seesaw", "For 37 Down, passed back and forth four times."),
            listOf("The seesaw", "For taking turns on every square of 31 Across."),
            listOf("The pillow fight", "For one square in 14 Down, written four times between them."),
            listOf("The jinx", "For the same square in 5 Down, the same letter, inside a second."),
            listOf("The potluck", "For 23 Down, with letters from all three of them."),
            listOf("The potluck", "For 23 Across, one letter from each of them."),
            listOf("The hinge", "For one letter that finished 17 Across and 4 Down at once."),
            listOf("The dominoes", "For five answers finished in eight seconds."),
            listOf("All hands", "Every one of us put a letter in 18 Across."),
            listOf("The hunt", "The grid was full and four squares were wrong. We found them in two minutes."),
            listOf("The second wind", "We came back 44 hours later and finished it."),
            listOf("The slow cooker", "We sat down five times over three days."),
            listOf("The blitz", "All 186 squares in nine minutes."),
            listOf("The rush hour", "43 squares in one minute, from four of us."),
            listOf("The wave", "A square each from four of us, one after another, in three seconds."),
            listOf("The slow burn", "One sitting, 52 minutes."),
            listOf("The full house", "All eight of us solved this one."),
            listOf("The veto", "A check was called 19 minutes in. We voted no and finished it anyway."),
        ),
        "alone, the room's lines take you for we" to listOf(
            listOf("The second wind", "You came back seven hours later and finished it."),
            listOf("The slow cooker", "You sat down four times over three hours."),
            listOf("The sprinter", "For 10 squares in nine seconds."),
        ),
        "no titles" to emptyList(),
    )

    @Test
    fun vectors_linesJson_everyTitleOnTheWireIsReadAndSaidInOrder() {
        val cases = vector("lines.json").jsonArray.map { it.jsonObject }
        assertEquals(said.keys, cases.map { it["name"]!!.jsonPrimitive.content }.toSet())
        for (c in cases) {
            val name = c["name"]!!.jsonPrimitive.content
            val then = c["then"]!!
            val titles = TitlesWire.read(then)!!
            val wire = then.jsonObject["reveal"]!!.jsonArray
            assertEquals(wire.size, titles.reveal.size, "$name: a title was dropped")
            assertEquals(wire.map { it.jsonObject["kind"]!!.jsonPrimitive.content }, titles.reveal.map { it.kind }, name)
            assertEquals(said[name], titles.reveal.map { listOf(TitleWords.say(it.name) ?: "?", TitleWords.say(it.line) ?: "?") }, name)
        }
    }

    @Test
    fun vectors_keysJson_theTableHoldsEveryKeyInUseWithItsTypes_andNoRetiredKey() {
        val doc = vector("keys.json").jsonObject
        assertEquals("endgame.title", doc["prefix"]!!.jsonPrimitive.content)
        val types = mapOf(
            "count" to TitleWords.V.COUNT, "number" to TitleWords.V.NUMBER, "numeral" to TitleWords.V.NUMERAL,
            "clue" to TitleWords.V.CLUE, "duration" to TitleWords.V.DURATION, "time" to TitleWords.V.TIME,
            "user" to TitleWords.V.USER,
        )
        val live = mutableSetOf<String>()
        for (k in doc["keys"]!!.jsonArray.map { it.jsonObject }) {
            val key = k["key"]!!.jsonPrimitive.content
            if (k["retired"]?.jsonPrimitive?.booleanOrNull == true) {
                assertNull(TitleWords.table[key], "retired $key")
                continue
            }
            live += key
            val row = TitleWords.table[key]
            assertNotNull(row, key)
            val args = k["args"]!!.jsonObject.mapValues { types.getValue(it.value.jsonPrimitive.content) }
            assertEquals(args, row!!.types, key)
        }
        assertEquals(live, TitleWords.table.keys)
        val kinds = doc["kinds"]!!.jsonObject
        assertEquals(28, kinds.size)
        for ((kind, entry) in kinds) {
            val e = entry.jsonObject
            assertNotNull(TitleWords.table[e["name"]!!.jsonPrimitive.content], kind)
            for (line in e["lines"]!!.jsonArray) assertNotNull(TitleWords.table[line.jsonPrimitive.content], kind)
        }
    }
}
