// The room on this phone while its person is away, against vectors/live-activity (PROTOCOL.md section 12a).

package crossy.protocol

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test

class LiveRoomMessageTests {
    private val folder = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "vectors/live-activity") }.first { it.isDirectory }

    private fun cases(file: String) = Json.parseToJsonElement(File(folder, file).readText()).jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    /** As Firebase hands it over: every value is text, the state's too. */
    private fun data(input: JsonElement) =
        input.jsonObject.mapValues { (_, value) -> if (value is JsonPrimitive) value.content else value.toString() }

    @Test
    fun thisReaderKnowsEveryFileOfTheFamily() {
        assertEquals(
            setOf("README.md", "content-state.json", "clock-schedule.json", "android-sent.json", "android-read.json"),
            folder.list().orEmpty().toSet(),
        )
    }

    @Test
    fun whatIsTakenFromAMessage_everyCase_PROTOCOL12a() {
        val read = cases("android-read.json")
        assertEquals(12, read.size)
        for (one in read) {
            val got = LiveRoomMessage.of(data(one.getValue("input")))
            val then = one.getValue("then")
            if (then is JsonNull) {
                assertEquals(null, got, one.text("name"))
                continue
            }
            val expected = then.jsonObject
            assertNotNull(got, one.text("name"))
            assertEquals(
                LiveRoomMessage(
                    gameId = expected.text("gameId"),
                    event = LiveRoomMessage.Event.valueOf(expected.text("event").uppercase()),
                    at = WireTime.milliseconds(expected.text("at"))!!,
                    until = expected.getValue("until").takeUnless { it is JsonNull }?.let { WireTime.milliseconds(it.jsonPrimitive.content) },
                    here = expected.getValue("here").jsonArray.map { if (it is JsonNull) null else it.jsonPrimitive.content },
                    filled = expected.text("filled").toInt(),
                    total = expected.text("total").toInt(),
                    status = GameStatus.valueOf(expected.text("status").uppercase()),
                ),
                got, one.text("name"),
            )
        }
    }

    /** The two halves agree: whatever is sent, this phone reads, and so is every state an iPhone is sent. */
    @Test
    fun everythingThatIsSentIsRead_PROTOCOL12a() {
        for (one in cases("android-sent.json")) {
            val got = LiveRoomMessage.of(data(one.getValue("then").jsonObject.getValue("data")))
            assertNotNull(got, one.text("name"))
            assertEquals(one.getValue("given").jsonObject.getValue("contentState").jsonObject.text("filled").toInt(), got!!.filled)
        }
        for (one in cases("content-state.json")) {
            val data = mapOf(
                "about" to "room", "gameId" to "g", "event" to "update", "at" to "2026-12-25T20:00:00.000Z",
                "state" to one.getValue("contentState").toString(),
            )
            assertNotNull(LiveRoomMessage.of(data), one.text("name"))
        }
    }

    @Test
    fun theClockCoarsensWithTheRoomsAge_everyCase_PROTOCOL12a() {
        val schedule = cases("clock-schedule.json")
        assertEquals(8, schedule.size)
        for (one in schedule) {
            val expected = when (one.text("register")) {
                "ticking" -> ElapsedClock.Ticking
                "infinity" -> ElapsedClock.Still("∞")
                else -> ElapsedClock.Still(one.text("reading"))
            }
            assertEquals(expected, ElapsedClock.at(one.getValue("ageSeconds").jsonPrimitive.long), one.text("name"))
        }
    }
}
