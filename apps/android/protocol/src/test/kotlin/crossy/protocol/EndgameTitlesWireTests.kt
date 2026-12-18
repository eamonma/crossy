package crossy.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.io.File

// The titles on the picks body (design/post-game/ENDGAME.md sections 5.9 and 7.2; PROTOCOL.md
// section 12, additive by section 14). The reader takes their shape: a title it cannot read is
// dropped and the rest stand, in the order sent. Which keys and arguments this build can say is the
// title table's call (:store TitleWords), as a pick's is its sentence table's. A row stored before
// titles has none, and the picks read exactly as they did.

class EndgameTitlesWireTests {
    private fun vectors(): File {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame/titles").isDirectory) at = at.parentFile
        return File(at!!, "vectors/endgame/titles")
    }

    /** Each lines.json case's `then`, the titles as the wire sends them, under a picks body. */
    private fun linesBodies(): Map<String, String> =
        Json.parseToJsonElement(File(vectors(), "lines.json").readText()).jsonArray.associate { c ->
            val o = c.jsonObject
            o.getValue("name").jsonPrimitive.content to """{ "pickerVersion": 3, "picks": [], "titles": ${o.getValue("then")} }"""
        }

    @Test
    fun everyTitleOfLinesJsonIsReadInTheOrderSent() {
        for ((name, body) in linesBodies()) {
            val read = EndgameWire.readPicksResponse(body)!!
            val sent = Json.parseToJsonElement(body).jsonObject.getValue("titles").jsonObject.getValue("reveal").jsonArray
            assertEquals(sent.size, read.titles!!.reveal.size, name)
            assertEquals(sent.map { it.jsonObject.getValue("kind").jsonPrimitive.content }, read.titles!!.reveal.map { it.kind }, name)
        }
    }

    private val body = """
        {
          "pickerVersion": 3,
          "picks": [
            { "slot": "finish", "kind": "last-square", "atSeconds": 900, "playFromSeconds": 897.5, "cells": [3],
              "sentences": [ { "key": "finish.plain", "args": {} } ] }
          ],
          "titles": {
            "reveal": [
              { "kind": "sprinter", "userIds": ["u1"], "atSeconds": 724.1, "cells": [40, 41, 42],
                "name": { "key": "sprinter.name", "args": {} },
                "line": { "key": "sprinter.line",
                          "args": { "count": { "count": 11 }, "amount": { "numeral": 11 }, "span": { "duration": 29.4 } } } },
              { "kind": "potluck", "userIds": ["u1", "u2", "u3"], "atSeconds": 901, "cells": [3, 18, 33],
                "name": { "key": "potluck.name", "args": {} },
                "line": { "key": "potluck.lineOneEach", "args": { "clue": { "clue": { "number": 3, "direction": "down" } } } } },
              { "kind": "blitz", "userIds": [], "atSeconds": 950, "cells": [],
                "name": { "key": "blitz.name", "args": {} },
                "line": { "key": "blitz.line", "args": { "squares": { "number": 186 }, "span": { "duration": 540 } } } }
            ]
          }
        }
    """.trimIndent()

    @Test
    fun aTitleIsItsKindPeopleMomentSquaresNameAndLine_INV6() {
        val read = EndgameWire.readPicksResponse(body)!!
        assertEquals(listOf("last-square"), read.picks.map { it.kind })
        val first = read.titles!!.reveal[0]
        assertEquals("sprinter", first.kind)
        assertEquals(listOf("u1"), first.userIds)
        assertEquals(724.1, first.atSeconds)
        assertEquals(listOf(40, 41, 42), first.cells)
        assertEquals(WireSentence("sprinter.name", emptyMap()), first.name)
        assertEquals("sprinter.line", first.line.key)
        assertEquals(WireValue.Count(11), first.line.args["count"])
        // The one value type titles add: a whole number the device writes out.
        assertEquals(WireValue.Numeral(11), first.line.args["amount"])
        assertEquals(WireValue.Duration(29.4), first.line.args["span"])
        // A room's moment names nobody, and one may light no square.
        assertEquals(emptyList<String>(), read.titles!!.reveal[2].userIds)
        assertEquals(emptyList<Int>(), read.titles!!.reveal[2].cells)
    }

    @Test
    fun aNumeralIsAWholeNumberOrUnreadable() {
        val cases = mapOf(
            """{ "numeral": 3 }""" to WireValue.Numeral(3),
            """{ "numeral": 12.0 }""" to WireValue.Numeral(12),
            """{ "numeral": 1.5 }""" to WireValue.Unreadable,
            """{ "numeral": -2 }""" to WireValue.Unreadable,
            """{ "numeral": "3" }""" to WireValue.Unreadable,
        )
        for ((json, expected) in cases) {
            val b = body.replace("""{ "numeral": 11 }""", json)
            assertEquals(expected, EndgameWire.readPicksResponse(b)!!.titles!!.reveal[0].line.args["amount"], json)
        }
    }

    @Test
    fun aRoomStoredBeforeTitlesHasNoneAndItsPicksReadAsBefore() {
        val plain = """{ "pickerVersion": 2, "picks": [ { "slot": "finish", "kind": "last-square", "atSeconds": 900,
            "playFromSeconds": 897.5, "cells": [3], "sentences": [ { "key": "finish.plain", "args": {} } ] } ] }"""
        val read = EndgameWire.readPicksResponse(plain)!!
        assertNull(read.titles)
        assertEquals(EndgameWire.readPicks(plain), read.picks)
        // Titles the reader cannot take as a body are no titles, never a refused body.
        for (odd in listOf("\"soon\"", "null", "[]", "{}", """{ "reveal": {} }""")) {
            val b = plain.replaceFirst("\"pickerVersion\": 2,", "\"pickerVersion\": 2, \"titles\": $odd,")
            val r = EndgameWire.readPicksResponse(b)!!
            assertNull(r.titles, odd)
            assertEquals(read.picks, r.picks, odd)
        }
        // And the picks of a titled body are the picks alone.
        assertEquals(EndgameWire.readPicks(body), EndgameWire.readPicksResponse(body)!!.picks)
    }

    @Test
    fun aTitleItCannotReadIsDroppedAndTheRestStandInOrder() {
        val broken = listOf(
            """"userIds": ["u1"], "atSeconds": 724.1""" to """"userIds": [7], "atSeconds": 724.1""",
            """"userIds": ["u1"], "atSeconds": 724.1""" to """"userIds": "u1", "atSeconds": 724.1""",
            """"atSeconds": 724.1""" to """"atSeconds": -1""",
            """"cells": [40, 41, 42]""" to """"cells": [40, -1]""",
            """"kind": "sprinter",""" to """"kind": 4,""",
            """"name": { "key": "sprinter.name", "args": {} }""" to """"name": { "key": "sprinter.name" }""",
            """"name": { "key": "sprinter.name", "args": {} }""" to """"name": "The sprinter"""",
        )
        for ((from, to) in broken) {
            val b = body.replace(from, to)
            check(b != body) { from }
            assertEquals(listOf("potluck", "blitz"), EndgameWire.readPicksResponse(b)!!.titles!!.reveal.map { it.kind }, to)
        }
    }

    @Test
    fun anUnknownFieldOnATitleOrTheBodyIsIgnored() {
        val extra = body.replace("\"kind\": \"sprinter\",", "\"kind\": \"sprinter\", \"rarity\": 0.12, \"facts\": { \"count\": 11 },")
            .replace("\"reveal\": [", "\"version\": 2, \"solo\": false, \"reveal\": [")
        val read = EndgameWire.readPicksResponse(extra)!!
        assertEquals(EndgameWire.readPicksResponse(body), read)
        assertEquals(true, (Json.parseToJsonElement(extra).jsonObject.getValue("titles") as JsonObject).containsKey("solo"))
    }
}
