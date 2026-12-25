// The Slop routes (PROTOCOL.md section 12e) over the section 12 client: each one's method, path and body, the
// tag, the refusals that carry something, and what no error may repeat. Twin of apps/ios
// SlopRoutesTests.swift.

package crossy.api

import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.JoinedSlop
import crossy.protocol.ProtocolJson
import crossy.protocol.SlopLevel
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopToken
import java.io.PrintWriter
import java.io.StringWriter
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

private const val SLOP_SECRET = "AbCdEfGhIjKlMnOpQrSt_-"
private const val WAITING_ROOM = """{"waitingRoomId":"w1","link":"https://crossy.party/slop/$SLOP_SECRET","host":"u1","people":[],
    "gameId":null,"ask":{"askId":"a1","size":9,"level":"medium","askedAt":"2026-12-22T20:00:00.000Z","usuallySeconds":null,
    "state":"queued","why":null,"ahead":0,"words":"ham","wordsPrivate":false,"namesSomeone":false,"title":null,"idea":null,
    "turned":null,"tries":[],"mask":null,"entries":null}}"""

class SlopRoutesTests : MockServerTest() {
    private val token = SlopToken.of(SLOP_SECRET)!!
    private val ask = AskSlopRequest("ham", 9, SlopLevel.MEDIUM, keepsWords = false)
    private fun answer(status: Int, body: String) = server.enqueue(jsonResponse(status, body))

    private fun assertSent(call: String, body: String? = null): RecordedRequest {
        val request = server.takeRequest()
        assertEquals(call, "${request.method} ${request.path}")
        val sent = request.body.readUtf8()
        if (body == null) assertEquals("", sent, call)
        else assertEquals(ProtocolJson.parseToJsonElement(body), ProtocolJson.parseToJsonElement(sent), call)
        return request
    }

    @Test
    fun asking_PROTOCOL12e(): Unit = runBlocking {
        answer(200, """{"can":true,"why":null,"nextAt":null,"left":1}""")
        assertEquals(1, client().slopAsking().left)
        assertSent("GET /slop/asking")

        val body = """{"words":"ham","size":9,"level":"medium"}"""
        answer(201, WAITING_ROOM)
        assertEquals("w1", client().askSlop(ask).waitingRoomId)
        assertSent("POST /slop/rooms", body)
        answer(200, WAITING_ROOM)
        client().askSlop(ask, roomId = "w1")
        assertSent("POST /slop/rooms/w1/asks", body)
    }

    @Test
    fun aWaitingRoom_comesWithItsTag_andIsNotSentTwice_PROTOCOL12e(): Unit = runBlocking {
        server.enqueue(jsonResponse(200, WAITING_ROOM).setHeader("ETag", "\"t-1\""))
        val read = client().slopWait("w1", ifNoneMatch = null) as SlopWaitRead.Changed
        assertEquals("ham", read.wait.ask.words)
        assertEquals("\"t-1\"", read.tag)
        assertNull(assertSent("GET /slop/rooms/w1").getHeader("If-None-Match"))

        server.enqueue(MockResponse().setResponseCode(304).setHeader("ETag", "\"t-1\""))
        assertEquals(SlopWaitRead.Unchanged, client().slopWait("w1", ifNoneMatch = read.tag))
        assertEquals("\"t-1\"", assertSent("GET /slop/rooms/w1").getHeader("If-None-Match"))
    }

    @Test
    fun whatAPersonDoesInIt_PROTOCOL12e(): Unit = runBlocking {
        repeat(2) { server.enqueue(MockResponse().setResponseCode(204)) }
        client().startSlop("w1", start = 14)
        assertSent("PATCH /slop/rooms/w1/me", """{"start":14}""")
        client().keepSlopWords("a1", wordsPrivate = true)
        assertSent("PATCH /slop/asks/a1", """{"wordsPrivate":true}""")
        answer(200, WAITING_ROOM)
        client().stopSlop("w1")
        assertSent("DELETE /slop/rooms/w1/ask")
    }

    @Test
    fun theLink_isReadAsNobody_andJoinedAsSomebody_PROTOCOL12e(): Unit = runBlocking {
        answer(200, """{"state":"waiting","host":"Mara","people":["Mara"],"title":null,"words":null,"wordsPrivate":false}""")
        assertEquals(SlopLinkView.State.WAITING, client(NoSessionTokenProvider()).slopLinkView(token).state)
        assertNull(assertSent("GET /slop/link/$SLOP_SECRET").getHeader("Authorization"))

        answer(200, """{"waitingRoomId":"w1"}""")
        assertEquals(JoinedSlop.WaitingRoom("w1"), client().joinSlop(token))
        assertEquals("Bearer test-token", assertSent("POST /slop/link/$SLOP_SECRET/join").getHeader("Authorization"))
    }

    @Test
    fun aRefusal_carriesWhatItsCodeNames_PROTOCOL12e() {
        answer(429, """{"error":"SLOP_DAY_FULL","message":"m","nextAt":"2026-12-23T04:10:00.000Z"}""")
        val refusal = assertThrows<CrossyApiError.RateLimited> { runBlocking { client().askSlop(ask) } }
        assertEquals(APIErrorCode.SLOP_DAY_FULL, refusal.envelope.code)
        assertEquals("2026-12-23T04:10:00.000Z", refusal.envelope.nextAt)
    }

    /** A transport error names the address it failed on, a JSON error quotes the body, and an error is what
     *  gets logged. */
    @Test
    fun noFailureRepeatsTheTokenOrTheWords_INVS11() {
        fun printed(e: Throwable) = StringWriter().also { e.printStackTrace(PrintWriter(it)) }.toString()
        for (call in listOf<suspend () -> Any>({ client().slopLinkView(token) }, { client().joinSlop(token) })) {
            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
            val failure = assertThrows<CrossyApiError> { runBlocking { call() } }
            assertFalse(printed(failure).contains(SLOP_SECRET))
        }
        answer(200, """{"waitingRoomId":"w1","link":"$SLOP_SECRET","words":"a pigeon's plan" """)
        val broken = assertThrows<CrossyApiError> { runBlocking { client().slopWait("w1", null) } }
        assertFalse(printed(broken).contains("pigeon") || printed(broken).contains(SLOP_SECRET))
    }
}
