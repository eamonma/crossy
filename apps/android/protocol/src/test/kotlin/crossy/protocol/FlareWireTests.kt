package crossy.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The flare on the wire (PROTOCOL.md §5, §6, §9). The frames are vectors/flare's own: receive.json
// pins how a device decodes the notice, and every flare relay.json relays is a command a phone may
// send and a notice a phone may receive. The codec checks shape only, as
// packages/protocol/src/codec.ts does; every rule past shape is the session's, which no phone runs.
// Twin of apps/ios FlareWireTests.

class FlareWireTests {
    private fun client(frame: String): ClientMessage = ProtocolJson.decodeFromString(ClientMessageSerializer, frame)

    private fun server(frame: String): ServerMessage = ProtocolJson.decodeFromString(ServerMessageSerializer, frame)

    private fun cases(file: String): List<JsonObject> {
        val cases = ProtocolJson.parseToJsonElement(vectorFile(file).readText()) as? JsonArray
            ?: error("vectors/flare/$file must be a JSON array")
        assertTrue(cases.isNotEmpty())
        return cases.map { it.jsonObject }
    }

    @Test
    fun receiveVectorsDecodeExactlyOrAreMalformed_PROTOCOL9() {
        for (case in cases("receive.json")) {
            val name = (case.getValue("name") as JsonPrimitive).content
            val frame = case.getValue("frame").toString()
            val then = case.getValue("then").jsonObject
            if ((then["malformed"] as? JsonPrimitive)?.booleanOrNull == true) {
                val error = runCatching { server(frame) }.exceptionOrNull()
                assertTrue(error != null, "malformed must not decode: $name")
                assertFalse(error is WireDecodingException.UnknownType, "malformed, never an unknown type: $name")
                continue
            }
            val decoded = server(frame)
            assertTrue(decoded is ServerMessage.Flare, "not a flare: $name")
            assertNull(decoded.seq, "presence, never sequenced (§9): $name")
            val reencoded = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ServerMessageSerializer, decoded))
            assertEquals(then.getValue("notice"), reencoded, "decodes to exactly userId, cell and direction: $name")
        }
    }

    @Test
    fun everyRelayedFlareIsACommandAPhoneSendsAndANoticeItReads_PROTOCOL9() {
        var relayed = 0
        for (case in cases("relay.json")) {
            val whens = case.getValue("when").jsonArray.map { it.jsonObject }
            val steps = case.getValue("then").jsonObject.getValue("steps").jsonArray.map { it.jsonObject }
            for ((input, step) in whens.zip(steps)) {
                val notice = step["notice"] as? JsonObject ?: continue
                relayed += 1
                val command = client(input.getValue("frame").toString())
                val flare = (command as? ClientMessage.Flare)?.message ?: error("not a flare: $input")
                // What a phone sends: exactly the type, the cell and the direction.
                val sent = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ClientMessageSerializer, command)).jsonObject
                assertEquals(setOf("type", "cell", "direction"), sent.keys)

                val decoded = server(notice.toString())
                val received = (decoded as? ServerMessage.Flare)?.message ?: error("not a notice: $notice")
                assertEquals(flare.cell, received.cell)
                assertEquals(flare.direction, received.direction)
                assertEquals(notice, ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ServerMessageSerializer, decoded)))
            }
        }
        assertTrue(relayed > 5)
    }

    @Test
    fun aFlareCommandEncodesItsThreeFields_PROTOCOL5() {
        val frame = ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.Flare(FlareMessage(17, Direction.DOWN)))
        assertEquals(
            buildJsonObject { put("cell", 17); put("direction", "down"); put("type", "flare") },
            ProtocolJson.parseToJsonElement(frame),
        )
    }

    private fun vectorFile(file: String): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir, "vectors/flare/$file")
            if (candidate.isFile) return candidate
            dir = dir.parentFile
        }
        error("could not locate vectors/flare/$file by walking up from ${System.getProperty("user.dir")}")
    }
}
