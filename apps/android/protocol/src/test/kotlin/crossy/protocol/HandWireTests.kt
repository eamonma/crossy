package crossy.protocol

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

// A letter's hand on the wire (PROTOCOL.md §4, §5, §6; D54), twinned from the hand block of
// packages/protocol/src/codec.test.ts: `hand` on placeLetter and cellSet, `h` on a board cell, no key
// on a typed letter, and a hand that is not text never costs the letter.

class HandWireTests {
    private val hand = "AQECZms1QGZ0zWA"
    private val cellSet =
        """{"type":"cellSet","seq":1,"cell":0,"value":"A","by":"u1","commandId":"c1","at":"2027-01-01T00:00:00Z""""

    private fun event(extra: String): CellSetMessage =
        (ProtocolJson.decodeFromString(ServerMessageSerializer, "$cellSet$extra}") as ServerMessage.CellSet).message

    private fun cell(extra: String): Cell =
        ProtocolJson.decodeFromString(Cell.serializer(), """{"v":"A","by":"u1"$extra}""")

    private fun keys(text: String): JsonObject = ProtocolJson.parseToJsonElement(text).jsonObject

    private fun written(message: PlaceLetterMessage): JsonObject =
        keys(ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.PlaceLetter(message)))

    private fun written(message: CellSetMessage): JsonObject =
        keys(ProtocolJson.encodeToString(ServerMessageSerializer, ServerMessage.CellSet(message)))

    private fun written(cell: Cell): JsonObject = keys(ProtocolJson.encodeToString(Cell.serializer(), cell))

    @Test
    fun aHandIsReadAndWrittenBack_withPencilAndWithout_D54() {
        for (pencil in listOf(false, true)) {
            val decoded = event(""","pencil":$pencil,"hand":"$hand"""")
            assertEquals(hand to pencil, decoded.hand to decoded.pencil)
            assertEquals(JsonPrimitive(hand), written(decoded)["hand"])
        }
        assertEquals(JsonPrimitive(hand), written(PlaceLetterMessage("c1", 0, "A", hand = hand))["hand"])
        val square = cell(""","p":true,"h":"$hand"""")
        assertEquals(Cell("A", "u1", p = true, h = hand), square)
        assertEquals(JsonPrimitive(hand), written(square)["h"])
    }

    @Test
    fun aTypedLetterHasNoKey_D54() {
        assertFalse("hand" in written(event("")))
        assertFalse("hand" in written(PlaceLetterMessage("c1", 0, "A")))
        assertFalse("h" in written(cell("")))
    }

    @Test
    fun aHandThatIsNotTextReadsAsAbsentAndTheLetterStands_D54() {
        for (bad in listOf("1", "true", "null", "{}", "[]")) {
            assertEquals(event(""), event(""","hand":$bad"""))
            assertEquals(cell(""), cell(""","h":$bad"""))
        }
    }
}
