package crossy.protocol

import kotlinx.serialization.SerializationException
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
import org.junit.jupiter.api.assertThrows
import java.io.File

// Screen options on the wire (PROTOCOL.md §4, §5, §6, §9b): `setScreenOptions`, the `screenOptions`
// notice and `board.screenOptions`. The frames are vectors/party/screen-options.json's own: every
// accepted command and every notice it pins round-trips through the Kotlin twin. The codec checks
// shape only, as packages/protocol/src/codec.ts does; every rule past shape is the session's step,
// which no phone runs. Twin of apps/ios ScreenOptionsWireTests.

class ScreenOptionsWireTests {
    private fun client(frame: String): ClientMessage = ProtocolJson.decodeFromString(ClientMessageSerializer, frame)

    private fun server(frame: String): ServerMessage = ProtocolJson.decodeFromString(ServerMessageSerializer, frame)

    /** Each case's commands the step accepts (a step with a notice), and every notice. */
    private fun frames(): Pair<List<JsonObject>, List<JsonObject>> {
        val cases = ProtocolJson.parseToJsonElement(vectorFile().readText()) as? JsonArray
            ?: error("vectors/party/screen-options.json must be a JSON array")
        val commands = mutableListOf<JsonObject>()
        val notices = mutableListOf<JsonObject>()
        for (case in cases.map { it.jsonObject }) {
            val whens = case.getValue("when").jsonArray.map { it.jsonObject }
            val steps = case.getValue("then").jsonObject.getValue("steps").jsonArray.map { it.jsonObject }
            for ((input, step) in whens.zip(steps)) {
                val notice = step["notice"] as? JsonObject ?: continue
                notices += notice
                (input["command"] as? JsonObject)?.let { commands += it }
            }
        }
        return commands to notices
    }

    @Test
    fun everyAcceptedCommandDecodesAndCarriesOnlyItsFlags_PROTOCOL9b() {
        val (commands, _) = frames()
        assertTrue(commands.size > 5)
        for (source in commands) {
            val decoded = client(source.toString())
            val command = (decoded as? ClientMessage.SetScreenOptions)?.message ?: error("not a setScreenOptions: $source")
            assertEquals((source["openClues"] as? JsonPrimitive)?.booleanOrNull, command.openClues)
            assertEquals((source["joinCode"] as? JsonPrimitive)?.booleanOrNull, command.joinCode)
            val reencoded = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ClientMessageSerializer, decoded)).jsonObject
            assertEquals("setScreenOptions", (reencoded["type"] as JsonPrimitive).content)
            assertEquals(setOf("type") + listOf("openClues", "joinCode").filter { it in source }, reencoded.keys)
        }
    }

    @Test
    fun aFlagLeftOutIsNeverSent_PROTOCOL9b() {
        val frame = ProtocolJson.encodeToString(ClientMessageSerializer, ClientMessage.SetScreenOptions(SetScreenOptionsMessage(joinCode = true)))
        assertEquals(buildJsonObject { put("joinCode", true); put("type", "setScreenOptions") }, ProtocolJson.parseToJsonElement(frame))
    }

    @Test
    fun aCommandWithNeitherFlagStillDecodesForTheStepToDrop_PROTOCOL9b() {
        assertEquals(ClientMessage.SetScreenOptions(SetScreenOptionsMessage()), client("""{"type":"setScreenOptions"}"""))
    }

    @Test
    fun aFlagThatIsNotABooleanIsMalformed_PROTOCOL9b() {
        for (flag in listOf("\"true\"", "1", "0", "null")) {
            for (key in listOf("openClues", "joinCode")) {
                val frame = """{"type":"setScreenOptions","$key":$flag}"""
                assertThrows<SerializationException>("$frame must be malformed") { client(frame) }
            }
        }
    }

    @Test
    fun everyNoticeRoundTripsThroughTheServerUnion_PROTOCOL9b() {
        val (_, notices) = frames()
        assertTrue(notices.size > 5)
        var sawCode = false
        for (source in notices) {
            val decoded = server(source.toString())
            val notice = (decoded as? ServerMessage.ScreenOptions)?.message ?: error("not a screenOptions: $source")
            assertNull(decoded.seq, "applied as it arrives, never sequenced (§9b)")
            assertEquals(source, ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ServerMessageSerializer, decoded)))
            assertEquals(notice.joinCode, notice.inviteCode != null)
            sawCode = sawCode || notice.inviteCode != null
        }
        assertTrue(sawCode, "the vector pins a notice that carries the invite code")
    }

    @Test
    fun aNoticeMissingAFlagIsMalformed_PROTOCOL9b() {
        assertThrows<SerializationException> { server("""{"type":"screenOptions","openClues":true}""") }
    }

    @Test
    fun aBoardWithoutScreenOptionsReadsBothOff_PROTOCOL14() {
        val sync = pinServerFrame(SyncMessage.serializer(), "sync")
        assertEquals(BoardScreenOptions.OFF, sync.board.screenOptions)
        val reencoded = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(SyncMessage.serializer(), sync)).jsonObject
        assertFalse(reencoded.getValue("board").jsonObject.containsKey("screenOptions"), "both off re-encodes absent")
    }

    @Test
    fun aBoardCarriesScreenOptionsWithTheInviteCode_PROTOCOL9b() {
        val sync = ProtocolJson.parseToJsonElement(Fixtures.text(FixtureGroup.WIRE, "sync")).jsonObject
        val board = JsonObject(
            sync.getValue("board").jsonObject + ("screenOptions" to buildJsonObject {
                put("openClues", false); put("joinCode", true); put("inviteCode", "K7M2QX9P")
            }),
        )
        val frame = JsonObject(sync + ("board" to board))
        val decoded = ProtocolJson.decodeFromString(SyncMessage.serializer(), frame.toString())
        assertEquals(BoardScreenOptions(openClues = false, joinCode = true, inviteCode = "K7M2QX9P"), decoded.board.screenOptions)
        assertEquals(frame, ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(SyncMessage.serializer(), decoded)))
    }

    /** Walk up from the test working directory to the repo's vectors, as the other readers do. */
    private fun vectorFile(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir, "vectors/party/screen-options.json")
            if (candidate.isFile) return candidate
            dir = dir.parentFile
        }
        error("could not locate vectors/party/screen-options.json by walking up from ${System.getProperty("user.dir")}")
    }
}
