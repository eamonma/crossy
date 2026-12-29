package crossy.protocol

import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// How far a phone's clock is from UTC, in the `hello` it sends (PROTOCOL.md §2). The frames are
// vectors/handshake/utc-offset.json's own. What the server ignores is the server's: a phone only sends.
// Twin of apps/ios UtcOffsetWireTests.

class UtcOffsetWireTests {
    @Test
    fun aPhoneWritesTheFrameOfEveryOffsetThatIsKept_PROTOCOL2() {
        var sent = 0
        for (case in ProtocolJson.parseToJsonElement(vectorFile().readText()).jsonArray.map { it.jsonObject }) {
            val frame = case.getValue("frame").jsonObject
            // Kept exactly as it was sent, so a frame a phone could have written.
            val offset = (frame["utcOffsetMinutes"] as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull ?: continue
            if (case.getValue("then").jsonObject.getValue("hello") != frame) continue
            sent += 1
            val hello =
                HelloMessage(
                    protocolVersion = frame.getValue("protocolVersion").jsonPrimitive.int,
                    token = frame.getValue("token").jsonPrimitive.content,
                    resumeFromSeq = frame["resumeFromSeq"]?.jsonPrimitive?.int,
                    utcOffsetMinutes = offset,
                )
            val written = ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.Hello(hello))
            assertEquals(frame, ProtocolJson.parseToJsonElement(written), case.getValue("name").jsonPrimitive.content)
        }
        assertTrue(sent > 5)
    }

    private fun vectorFile(): File {
        val path = "vectors/handshake/utc-offset.json"
        return generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, path) }
            .firstOrNull { it.isFile }
            ?: error("could not locate $path by walking up from ${System.getProperty("user.dir")}")
    }
}
