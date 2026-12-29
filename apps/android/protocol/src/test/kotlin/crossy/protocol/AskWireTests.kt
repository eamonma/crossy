// Asking one person about one clue, on the wire (PROTOCOL.md section 12h), against vectors/asks. The files a
// phone runs are read whole; one this suite does not know fails it. Twin of apps/ios AskWireTests.

package crossy.protocol

import java.io.File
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
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AskWireTests {
    private val folder = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "vectors/asks") }.first { it.isDirectory }

    private fun file(name: String): JsonElement = ProtocolJson.parseToJsonElement(File(folder, name).readText())
    private fun list(name: String, key: String): JsonArray = file(name).jsonObject.getValue(key).jsonArray
    private fun JsonElement.at(key: String): JsonElement = jsonObject.getValue(key)
    private fun JsonElement.text(key: String): String = at(key).jsonPrimitive.content
    private fun JsonElement.flag(key: String): Boolean = text(key).toBooleanStrict()
    private fun JsonElement.name() = text("name")

    @Test
    fun aFileThisSuiteDoesNotKnow_failsIt() {
        val known = setOf("README.md", "filled.json", "notification.json", "phone.json", "receive.json", "standing.json", "who.json")
        assertEquals(known, folder.list().orEmpty().toSet())
    }

    @Test
    fun theNotice_everyCase_INV1_INV6_PROTOCOL6() {
        val cases = file("receive.json").jsonArray
        assertTrue(cases.size > 8)
        for (case in cases) {
            val then = case.at("then").jsonObject
            val read = runCatching { ProtocolJson.decodeFromString(ServerMessageSerializer, case.at("frame").toString()) }
            if ("malformed" in then) {
                assertTrue(read.isFailure, case.name())
                assertFalse(read.exceptionOrNull() is WireDecodingException.UnknownType, case.name())
                continue
            }
            val notice = read.getOrThrow()
            assertNull(notice.seq, case.name())
            assertEquals(then["notice"], ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ServerMessageSerializer, notice)), case.name())
        }
    }

    @Test
    fun whetherAClueIsFilledIn_everyCase_INV6() {
        val cases = list("filled.json", "cases")
        assertTrue(cases.isNotEmpty())
        for (case in cases) {
            val given = case.at("given")
            val board = given.at("board").jsonObject.filterValues { it.jsonObject["v"] !is JsonNull }.keys.map { it.toInt() }.toSet()
            assertEquals(case.at("then").flag("filled"), isFilledIn(given.at("cells").jsonArray.map { it.jsonPrimitive.content.toInt() }, board), case.name())
        }
    }

    @Test
    fun whenAVisitEndsAnAsk_everyCase_A13() {
        val cases = list("standing.json", "visited")
        assertTrue(cases.isNotEmpty())
        for (case in cases) {
            val given = case.at("given")
            assertEquals(
                case.at("then").flag("gone"),
                ClueAsk.isGone(given.flag("wasFilled"), given.text("askedAt"), given.text("visited")), case.name(),
            )
        }
    }

    @Test
    fun whenDismissingAClueEndsAnAsk_everyCase_A26() {
        val cases = list("standing.json", "dismissed")
        assertEquals(6, cases.size)
        for (case in cases) {
            val given = case.at("given")
            val ask = ClueAsk(ClueName(1, Direction.ACROSS), "", Asker("u1", null, null, null), given.text("askedAt"), given.flag("wasFilled"))
            assertEquals(case.at("then").flag("gone"), ask.isDismissed(given.text("dismissed")), case.name())
        }
    }

    // MARK: - The notification

    private fun json(read: AskNotification?): JsonElement = if (read == null) JsonNull else JsonObject(
        mapOf(
            "gameId" to JsonPrimitive(read.gameId),
            "clue" to ProtocolJson.encodeToJsonElement(ClueName.serializer(), read.clue),
            "at" to JsonPrimitive(read.at),
            "sounds" to JsonPrimitive(read.sounds),
            "title" to JsonPrimitive(read.title),
            "body" to JsonPrimitive(read.body),
        ),
    )

    private fun JsonElement.data() = jsonObject.mapValues { it.value.jsonPrimitive.content }

    @Test
    fun whatIsTakenFromAMessage_everyCase_PROTOCOL12h() {
        val read = list("notification.json", "readAndroid")
        assertTrue(read.size > 5)
        for (case in read) assertEquals(case.at("then"), json(AskNotification.of(case.at("input").data())), case.name())
    }

    /** The two halves of the file agree: whatever is sent, this phone reads. */
    @Test
    fun everythingThatIsSentIsRead_PROTOCOL12h() {
        for (case in list("notification.json", "madeAndroid")) {
            val given = case.at("given")
            val read = AskNotification.of(case.at("then").at("data").data())!!
            assertEquals(given.text("gameId"), read.gameId, case.name())
            assertEquals(given.text("askedAt"), read.at, case.name())
            assertEquals(given.flag("sounds"), read.sounds, case.name())
            assertEquals(given.at("body"), JsonPrimitive(read.body), case.name())
            assertFalse("$read".contains("Greg") || "$read".contains("Sharp"), "nothing prints it")
        }
    }

    @Test
    fun oneForEachRoom_theLastAsked_whateverOrderTheyComeIn_PROTOCOL12h() {
        fun at(time: String) = AskNotification("g-1", ClueName(36, Direction.DOWN), time, sounds = true, title = "t", body = null)
        val shown = "2026-12-27T20:00:00.000Z"
        assertTrue(at(shown).replaces(null))
        assertTrue(at("2026-12-27T20:00:01.000Z").replaces(shown))
        assertFalse(at("2026-12-27T19:59:59.000Z").replaces(shown))
        assertFalse(at(shown).replaces(shown), "the same message, sent twice")
    }

    // MARK: - The bodies

    @Test
    fun whatIsSent_PROTOCOL12h() {
        fun <T> sent(type: kotlinx.serialization.KSerializer<T>, body: T) = ProtocolJson.encodeToJsonElement(type, body).toString()
        val clue = ClueName(36, Direction.DOWN)
        assertEquals("""{"userId":"u-1","clue":{"number":36,"direction":"down"},"filled":true}""", sent(AskRequest.serializer(), AskRequest("u-1", clue, filled = true)))
        assertEquals("""{"userId":"u-1","clue":{"number":36,"direction":"down"}}""", sent(AskRequest.serializer(), AskRequest("u-1", clue)))
        assertEquals("""{"clue":{"number":36,"direction":"down"},"askedAt":"t"}""", sent(EndAsksRequest.serializer(), EndAsksRequest(clue, "t")))
        assertEquals("""{"notifications":"muted"}""", sent(MuteAsksRequest.serializer(), MuteAsksRequest.of(muted = true)))
        assertEquals("""{"notifications":"on"}""", sent(MuteAsksRequest.serializer(), MuteAsksRequest.of(muted = false)))
    }

    private val asked = """
        {"rooms":[{"gameId":"g-1","name":null,"title":"Tuesday Mini","rows":3,"cols":3,"mask":["..#","...","#.."],"inRoom":false,"muted":true,
          "asks":[
            {"clue":{"number":36,"direction":"down","text":"Sharp turn"},"by":{"userId":"u-1","name":"Greg Olsen","avatarUrl":null,"slot":4},
             "askedAt":"2026-12-27T20:00:00.000Z","wasFilled":true},
            {"clue":{"number":6,"direction":"across","text":""},"by":{"userId":"u-2","name":null,"avatarUrl":null,"slot":40},"askedAt":"2026-12-27T19:00:00.000Z"},
            {"clue":{"number":7,"direction":"sideways","text":""},"by":{"userId":"u-2"},"askedAt":"2026-12-27T19:00:00.000Z"}
          ]},
          {"gameId":"g-2"}]}
    """.trimIndent()

    @Test
    fun homesRead_dropsARowThatDoesNotRead_andAColourNobodyKnowsIsNone_PROTOCOL12h_PROTOCOL14() {
        val rooms = ProtocolJson.decodeFromString(Asks, asked).rooms
        assertEquals(1, rooms.size)
        val room = rooms.single()
        assertEquals("Tuesday Mini", room.face.title)
        assertFalse(room.inRoom)
        assertTrue(room.muted)
        assertEquals(2, room.asks.size)
        assertEquals(ClueAsk(ClueName(36, Direction.DOWN), "Sharp turn", Asker("u-1", "Greg Olsen", null, 4), "2026-12-27T20:00:00.000Z", wasFilled = true), room.asks[0])
        assertNull(room.asks[1].by.slot)
        assertFalse(room.asks[1].wasFilled, "a server from before says nothing")
        assertNotNull(ProtocolJson.decodeFromString(RoomAsks, """{"muted":false,"asks":[]}"""))
        assertEquals("g-1", ProtocolJson.decodeFromString(AskJoined, """{"gameId":"g-1","role":"solver"}""").gameId)
    }
}
