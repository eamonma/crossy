package crossy.protocol

import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// The Slop answers (PROTOCOL.md section 12e), read as packages/protocol/src/slop/read.ts reads them. Twin of
// iOS SlopWireTests.swift.
class SlopWireTests {
    private val mask = listOf(
        "....#....", "....#....", "....#....", "........#", "###...###", "#........", "....#....", "....#....", "....#....",
    )
    private fun json(text: String): JsonElement = ProtocolJson.parseToJsonElement(text)
    private fun json(rows: List<String>) = buildJsonArray { rows.forEach { add(JsonPrimitive(it)) } }
    private fun <T> read(type: DeserializationStrategy<T>, body: JsonElement): T = ProtocolJson.decodeFromJsonElement(type, body)

    /** The example of section 12e, to change before it is read. */
    private fun wait(ask: String = "{}", room: String = "{}"): SlopWait {
        val whole = json(
            """{"askId":"a1","size":9,"level":"medium","askedAt":"2026-12-22T20:00:00.000Z","usuallySeconds":70,"state":"grid",
            "why":null,"ahead":0,"words":"a pigeon's five year plan","wordsPrivate":false,"namesSomeone":false,"title":"Coo d'État",
            "idea":"A pigeon with goals.","turned":null,"tries":[{"n":6,"mask":${json(mask)}}],"mask":null,"entries":null}""",
        ).jsonObject
        val about = json(
            """{"waitingRoomId":"w1","link":"https://crossy.party/slop/AbCdEfGhIjKlMnOpQrSt_-","host":"u-mara",
            "people":[{"userId":"u-mara","name":"Mara","avatarUrl":null,"here":true,"start":14}],"gameId":null}""",
        ).jsonObject
        return read(SlopWait, JsonObject(about + ("ask" to JsonObject(whole + json(ask).jsonObject)) + json(room).jsonObject))
    }

    @Test
    fun aWaitingRoom_readsEveryField_PROTOCOL12e() {
        val room = wait()
        assertEquals("w1", room.waitingRoomId)
        assertEquals("u-mara", room.host)
        assertEquals(listOf(SlopPerson("u-mara", "Mara", start = 14)), room.people)
        assertEquals(70.0, room.ask.usuallySeconds)
        assertEquals(SlopState.GRID, room.ask.state)
        assertEquals(listOf(SlopTry(6, mask)), room.ask.tries)
        assertNull(room.ask.mask)
        assertNull(room.gameId)
        assertEquals("AbCdEfGhIjKlMnOpQrSt_-", SlopToken.ofLink(room.link)?.value)
    }

    /** Null for a room of no crew, and from a server from before crews could be asked. */
    @Test
    fun aCrewsWaitingRoom_saysWhichCrew_PROTOCOL12d() {
        assertNull(wait().crew)
        assertNull(wait(room = """{"crew":null}""").crew)
        val crew = wait(
            room = """{"crew":{"crewId":"c1","name":"Sunday crew","people":[{"userId":"ivo","name":"Ivo","avatarUrl":null,"slot":3,
            "joinedAt":"2026-06-01T12:00:00.000Z","asked":false}]}}""",
        ).crew!!
        assertEquals("c1", crew.crewId)
        assertEquals(listOf(3), crew.people.map { it.slot })
    }

    private fun sent(request: AskSlopRequest) = ProtocolJson.encodeToJsonElement(AskSlopRequest.serializer(), request)

    @Test
    fun asking_namesACrewOnlyWhenThereIsOne_andPrivateOnlyWhenItIs_PROTOCOL12e() {
        assertEquals(
            json("""{"words":"ham","size":9,"level":"easy","crewId":"c1"}"""),
            sent(AskSlopRequest("ham", 9, SlopLevel.EASY, keepsWords = false, crewId = "c1")),
        )
        assertEquals(json("""{"words":"ham","size":15,"level":"hard"}"""), sent(AskSlopRequest("ham", 15, SlopLevel.HARD, keepsWords = false)))
        assertEquals(
            json("""{"words":"ham","size":9,"level":"medium","wordsPrivate":true}"""),
            sent(AskSlopRequest("ham", 9, SlopLevel.MEDIUM, keepsWords = true)),
        )
        assertEquals("""{"start":null}""", ProtocolJson.encodeToString(SlopStartRequest.serializer(), SlopStartRequest(null)))
    }

    /** A pattern may hold black squares and white ones. Anything else in one, a letter above all, and the
     *  whole pattern goes no further. */
    @Test
    fun aPatternWithALetterInIt_isNoPattern_INV6() {
        val lettered = json(listOf("HONK#....") + mask.drop(1))
        assertEquals(listOf(2), wait("""{"tries":[{"n":1,"mask":$lettered},{"n":2,"mask":${json(mask)}}]}""").ask.tries.map { it.n })
        val settled = wait("""{"mask":$lettered,"entries":30}""").ask
        assertNull(settled.mask)
        assertNull(settled.entries, "a count of clues belongs to a pattern")
        assertNull(wait("""{"mask":${json(mask.dropLast(1))},"entries":30}""").ask.mask)
        assertEquals(30, wait("""{"mask":${json(mask)},"entries":30}""").ask.entries)
    }

    @Test
    fun aStateThisBuildHasNeverHeardOf_readsAsTheFirst_soAnOlderAppWaits_PROTOCOL14() {
        assertEquals(SlopState.WORDS, wait("""{"state":"polishing"}""").ask.state)
        assertNull(wait("""{"state":"failed","why":"tired"}""").ask.why)
    }

    /** What somebody typed may be private, and a printed error or log would tell it. */
    @Test
    fun nothingThatHoldsTheWordsOrTheLinkPrintsThem_INVS11() {
        val room = wait("""{"wordsPrivate":true}""")
        val link = SlopLinkView(SlopLinkView.State.WAITING, "Mara", listOf("Mara"), words = "a pigeon's five year plan")
        val ask = AskSlopRequest("a pigeon's five year plan", 9, SlopLevel.EASY, keepsWords = true)
        val printed = "$room ${room.ask} $link $ask ${SlopToken.ofLink(room.link)}"
        assertFalse(printed.contains("pigeon"), printed)
        assertFalse(printed.contains("AbCdEf"), printed)
    }

    @Test
    fun whetherSomebodyCanAsk_PROTOCOL12e() {
        assertEquals(
            SlopAsking(can = false, why = "dayFull", nextAt = "2026-12-23T04:10:00.000Z", left = 0),
            read(SlopAsking, json("""{"can":false,"why":"dayFull","nextAt":"2026-12-23T04:10:00.000Z","left":0}""")),
        )
        assertEquals(SlopAsking(can = true), read(SlopAsking, json("""{"can":true,"why":null,"nextAt":null,"left":null}""")))
    }

    @Test
    fun whatALinkIs_andWhereItLeads_PROTOCOL12e() {
        val link = read(
            SlopLinkView, json("""{"state":"on","host":null,"people":["Mara",null],"title":"Coo d'État","words":null,"wordsPrivate":true}"""),
        )
        assertEquals(listOf("Mara", null), link.people)
        assertEquals(SlopLinkView.State.ON, link.state)
        assertEquals(JoinedSlop.WaitingRoom("w1"), read(JoinedSlop, json("""{"waitingRoomId":"w1"}""")))
        assertEquals(JoinedSlop.Game("g1"), read(JoinedSlop, json("""{"gameId":"g1"}""")))
    }

    @Test
    fun anErrorCarriesWhatItsCodeNames_PROTOCOL12e() {
        fun error(more: String) = read(APIErrorEnvelope.serializer(), json("""{"message":"m",$more}"""))
        val running = error(""""error":"SLOP_RUNNING","waitingRoomId":"w1"""")
        assertEquals(APIErrorCode.SLOP_RUNNING, running.code)
        assertEquals("w1", running.waitingRoomId)
        val over = error(""""error":"SLOP_OVER","how":"solved","puzzleId":"p1"""")
        assertEquals(listOf("solved", "p1"), listOf(over.how, over.puzzleId))
        assertEquals("short", error(""""error":"SLOP_WORDS","no":"short"""").no)
    }
}
