// An invitation as a notification on this phone, against vectors/crews/notification.json, and the bodies
// that say which phone this is, against devices.json (PROTOCOL.md section 12d, "Notifications").

package crossy.protocol

import crossy.protocol.CrewNotification.Answer
import crossy.protocol.CrewNotification.Kind
import crossy.protocol.CrewNotification.Press
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class CrewNotificationTests {
    private val folder = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "vectors/crews") }.first { it.isDirectory }

    private fun cases(file: String, list: String): JsonArray =
        Json.parseToJsonElement(File(folder, file).readText()).jsonObject.getValue(list).jsonArray

    private fun JsonElement.name() = jsonObject.getValue("name").jsonPrimitive.content
    private fun JsonElement.data() = jsonObject.mapValues { it.value.jsonPrimitive.content }

    private fun json(read: CrewNotification?): JsonElement {
        if (read == null) return JsonNull
        val (kind, about) = when (val kind = read.kind) {
            is Kind.Puzzle -> "puzzle" to mapOf("gameId" to JsonPrimitive(kind.gameId))
            is Kind.Wait -> "wait" to mapOf("gameId" to JsonNull, "waitingRoomId" to JsonPrimitive(kind.waitingRoomId))
            Kind.Crew -> "crew" to mapOf("gameId" to JsonNull)
        }
        return JsonObject(
            about + mapOf(
                "id" to JsonPrimitive(read.id),
                "kind" to JsonPrimitive(kind),
                "crewId" to JsonPrimitive(read.crewId),
                "title" to JsonPrimitive(read.title),
                "body" to JsonPrimitive(read.body),
            ),
        )
    }

    @Test
    fun whatIsTakenFromAMessage_everyCase_PROTOCOL12d() {
        val read = cases("notification.json", "readAndroid")
        assertEquals(12, read.size)
        for (one in read)
            assertEquals(one.jsonObject["then"], json(CrewNotification.of(one.jsonObject.getValue("input").data())), one.name())
    }

    /** The two halves of the file agree: whatever is sent, this phone reads, words and all. */
    @Test
    fun everythingThatIsSentIsRead_PROTOCOL12d() {
        val made = cases("notification.json", "madeAndroid")
        assertEquals(5, made.size)
        for (one in made) {
            val given = one.jsonObject.getValue("given").jsonObject
            val read = CrewNotification.of(one.jsonObject.getValue("then").jsonObject.getValue("data").data())!!
            assertEquals(given["invitationId"], JsonPrimitive(read.id), one.name())
            assertEquals(given["title"], JsonPrimitive(read.title), one.name())
            assertEquals(given["body"], JsonPrimitive(read.body), one.name())
        }
    }

    private fun of(kind: Kind) = CrewNotification("i-1", kind, "c-1", "Maya started Tuesday Mini", null)

    @Test
    fun whatAPressDoes_PROTOCOL12d() {
        val (puzzle, wait, crew) = listOf(Kind.Puzzle("g-1"), Kind.Wait("w-1"), Kind.Crew).map(::of)
        assertEquals(Answer.Join("i-1"), puzzle.answer(Press.NOTIFICATION))
        assertEquals(Answer.Join("i-1"), wait.answer(Press.NOTIFICATION))
        assertEquals(Answer.Open("i-1"), crew.answer(Press.NOTIFICATION))
        for (one in listOf(puzzle, wait, crew)) {
            assertEquals(Answer.Join("i-1"), one.answer(Press.JOIN))
            assertEquals(Answer.NotNow("i-1"), one.answer(Press.NOT_NOW))
        }
    }

    @Test
    fun theOnesThatNoLongerWaitGo_PROTOCOL12d() {
        assertEquals(listOf("i-2"), CrewNotification.answered(listOf("i-1", "i-2"), waiting = setOf("i-1", "i-9")))
        assertEquals(listOf("i-1", "i-2"), CrewNotification.answered(listOf("i-1", "i-2"), waiting = emptySet()))
    }

    @Test
    fun theBodiesAreTheVectorsOwn_andNothingPrintsAToken_PROTOCOL12d() {
        val name = "an Android phone, by its Firebase installation ID"
        val input = cases("devices.json", "register").first { it.name() == name }.jsonObject.getValue("input").jsonObject
        val token = PushToken(input.getValue("token").jsonPrimitive.content)
        val register = RegisterDeviceRequest.of(token)
        val forget = ForgetDeviceRequest.of(token)
        assertEquals(input, ProtocolJson.encodeToJsonElement(RegisterDeviceRequest.serializer(), register))
        assertEquals(JsonObject(mapOf("token" to JsonPrimitive(token.value))), ProtocolJson.encodeToJsonElement(ForgetDeviceRequest.serializer(), forget))
        for (said in listOf("$token", "$register", "$forget", "${of(Kind.Crew)}"))
            assertFalse(said.contains(token.value) || said.contains("Maya"), said)
    }
}
