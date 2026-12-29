// Asking one person about one clue (PROTOCOL.md section 12h), by its routes. Twin of apps/ios AskRoutesTests.

package crossy.api

import crossy.protocol.APIErrorCode
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.ProtocolJson
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class AskRoutesTests : MockServerTest() {
    private val clue = ClueName(36, Direction.DOWN)
    private val named = """{"number":36,"direction":"down"}"""

    private fun json(text: String) = ProtocolJson.parseToJsonElement(text)

    private fun sent(what: String, body: String?) {
        val request = server.takeRequest()
        assertEquals(what, "${request.method} ${request.path}")
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
        val text = request.body.readUtf8()
        if (body == null) assertEquals("", text) else assertEquals(json(body), json(text))
    }

    @Test
    fun askingSendsAPersonAClueAndTheLiveBoard_andReadsNothingBack_A6() = runBlocking {
        repeat(5) { server.enqueue(MockResponse().setResponseCode(204)) }
        client().ask("u2", clue, filled = null, gameId = "g1")
        client().ask("u2", clue, filled = true, gameId = "g1")
        client().visitedAsk(clue, "2026-12-28T20:00:00.000Z", gameId = "g1")
        client().dismissAsk(clue, "2026-12-28T20:00:00.000Z", gameId = "g1")
        client().muteAsks(true, gameId = "g1")
        sent("POST /games/g1/asks", """{"userId":"u2","clue":$named}""")
        sent("POST /games/g1/asks", """{"userId":"u2","clue":$named,"filled":true}""")
        sent("POST /games/g1/asks/visited", """{"clue":$named,"askedAt":"2026-12-28T20:00:00.000Z"}""")
        sent("POST /games/g1/asks/dismissed", """{"clue":$named,"askedAt":"2026-12-28T20:00:00.000Z"}""")
        sent("PATCH /games/g1/asks", """{"notifications":"muted"}""")
    }

    @Test
    fun eachRefusalKeepsItsCode_PROTOCOL12h() {
        for ((status, code) in listOf(422 to APIErrorCode.CANNOT_ASK, 404 to APIErrorCode.CLUE_NOT_FOUND, 409 to APIErrorCode.ASK_ENDED, 429 to APIErrorCode.RATE_LIMITED)) {
            server.enqueue(jsonResponse(status, """{"error":"$code","message":"no"}"""))
            val refused = assertThrows<CrossyApiError> { runBlocking { client().ask("u2", clue, null, "g1") } }
            assertEquals(code.name, refused.apiCodeString)
        }
    }

    @Test
    fun theReads_andComingIn_PROTOCOL12h() = runBlocking {
        server.enqueue(jsonResponse(200, """{"muted":true,"asks":[]}"""))
        server.enqueue(jsonResponse(200, """{"rooms":[]}""").setHeader("ETag", "\"a\""))
        server.enqueue(MockResponse().setResponseCode(304))
        server.enqueue(jsonResponse(200, """{"gameId":"g1","role":"solver"}"""))
        assertTrue(client().roomAsks("g1").muted)
        assertEquals("\"a\"", (client().asks(ifNoneMatch = null) as AsksRead.Listed).tag)
        assertEquals(AsksRead.Unchanged, client().asks(ifNoneMatch = "\"a\""))
        assertEquals("g1", client().joinByAsk("g1").gameId)
        sent("GET /games/g1/asks", null)
        sent("GET /asks", null)
        val again = server.takeRequest()
        assertEquals("\"a\"", again.getHeader("If-None-Match"))
        sent("POST /games/g1/asks/join", null)
    }
}
