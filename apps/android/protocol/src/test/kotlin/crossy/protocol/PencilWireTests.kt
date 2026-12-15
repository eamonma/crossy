package crossy.protocol

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

// Pencil on the wire (PROTOCOL.md §4, §5, §6; D33), twinned from the pencil cases in
// packages/protocol/src/codec.test.ts: one optional flag on the letter. Absent reads as ink, ink
// has one shape (no key), and a client sends `pencil: true` only for pencil.

class PencilWireTests {
    private val cellSet =
        """{"type":"cellSet","seq":1,"cell":0,"value":"A","by":"u1","commandId":"c1","at":"2026-07-07T00:00:00Z""""

    private fun decodeCellSet(extra: String): CellSetMessage {
        val decoded = ProtocolJson.decodeFromString(ServerMessageSerializer, "$cellSet$extra}")
        return (decoded as ServerMessage.CellSet).message
    }

    @Test
    fun decodesACellSetCarryingPencilTrue() {
        assertEquals(true, decodeCellSet(""","pencil":true""").pencil)
    }

    @Test
    fun readsAnAbsentOrFalsePencilOnACellSetAsInk() {
        assertEquals(false, decodeCellSet("").pencil)
        assertEquals(false, decodeCellSet(""","pencil":false""").pencil)
    }

    @Test
    fun rejectsACellSetWhosePencilIsNotABoolean() {
        for (bad in listOf("\"yes\"", "1", "{}")) {
            assertThrows<SerializationException>("pencil $bad must fail") { decodeCellSet(""","pencil":$bad""") }
        }
    }

    @Test
    fun anInkCellSetReencodesWithNoPencilKey() {
        val reencoded = ProtocolJson.parseToJsonElement(
            ProtocolJson.encodeToString(ServerMessageSerializer, ServerMessage.CellSet(decodeCellSet(""","pencil":false"""))),
        ).jsonObject
        assertFalse(reencoded.containsKey("pencil"))
    }

    @Test
    fun encodesAPencilPlaceLetterWithTheFlagAndAnInkOneWithoutIt() {
        val pencil = ProtocolJson.parseToJsonElement(
            ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.PlaceLetter(PlaceLetterMessage("c1", 0, "A", pencil = true))),
        ).jsonObject
        assertEquals(JsonPrimitive(true), pencil["pencil"])
        val ink = ProtocolJson.parseToJsonElement(
            ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.PlaceLetter(PlaceLetterMessage("c1", 0, "A"))),
        ).jsonObject
        assertFalse(ink.containsKey("pencil"))
        assertEquals(setOf("type", "commandId", "cell", "value"), ink.keys)
    }

    @Test
    fun aBoardCellReadsPAndAbsentIsInk_andInkReencodesWithoutP() {
        val board = """
            {"seq":3,"status":"ongoing","firstFillAt":null,"completedAt":null,"abandonedAt":null,
             "cells":[{"v":"A","by":"u1","p":true},{"v":"B","by":"u1"},{"v":"C","by":"u1","p":false},{"v":null,"by":null}],
             "checkedWrongCells":[],"checkCount":0,"participants":[],"cursors":[],"recentCommandIds":[],"stats":null}
        """.trimIndent()
        val decoded = ProtocolJson.decodeFromString(Board.serializer(), board)
        assertEquals(listOf(true, false, false, false), decoded.cells.map { it.p })
        val cells = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(Board.serializer(), decoded))
            .jsonObject["cells"]!!.jsonArray
        assertEquals(JsonPrimitive(true), cells[0].jsonObject["p"])
        for (index in 1..3) assertFalse(cells[index].jsonObject.containsKey("p"), "cell $index is ink: no p")
    }
}
