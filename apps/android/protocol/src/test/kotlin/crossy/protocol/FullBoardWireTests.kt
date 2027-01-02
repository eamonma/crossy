package crossy.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// A letter that leaves the board full and wrong (PROTOCOL.md section 6), in the frames of
// vectors/full-board/receive.json.
// Twin of apps/ios FullBoardWireTests.

class FullBoardWireTests {
    private fun letter(frame: JsonObject): CellSetMessage =
        (ProtocolJson.decodeFromString(ServerMessageSerializer, frame.toString()) as ServerMessage.CellSet).message

    @Test
    fun itIsReadAndNeverCostsTheLetter_PROTOCOL6() {
        val cases = ProtocolJson.parseToJsonElement(vectorFile().readText()) as JsonArray
        assertTrue(cases.isNotEmpty())
        for (case in cases.map { it.jsonObject }) {
            val name = (case.getValue("name") as JsonPrimitive).content
            val frame = case.getValue("frame").jsonObject
            val read = letter(frame)
            assertEquals((case.getValue("then").jsonObject.getValue("fullButWrong") as JsonPrimitive).boolean, read.fullButWrong, name)
            // Whatever it says of the board, the letter is read as any other.
            assertEquals(letter(JsonObject(frame - "fullButWrong")), read.copy(fullButWrong = false), name)
            assertEquals(read, letter(ProtocolJson.encodeToJsonElement(CellSetMessage.serializer(), read).jsonObject), name)
        }
    }

    /** The repository's own vectors, from wherever gradle runs the test. */
    private fun vectorFile(): File =
        generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/full-board/receive.json") }
            .first { it.isFile }
}
