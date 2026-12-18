// The endgame's two reads over the wire (design/post-game/ENDGAME.md sections 3 and 7.3; PROTOCOL.md
// section 12). A 403 on the keystrokes is a person who joined after the game completed: an ordinary
// answer, never retried and never an error. A 404 is asked again, because a client sees completion
// over the socket a beat before the session flushes it. Everything else that is not a usable body is
// one answer, absent, with no notice. Twin of apps/web src/endgame/wire.test.ts "fetching".

package crossy.api

import crossy.protocol.RouteResult
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EndgameRoutesTests : MockServerTest() {
    private val log = """{"durationSeconds":1,"events":[{"cell":0,"userId":"u","value":"A","atSeconds":1,"correct":true,"first":true}],"rows":[]}"""
    private val picks = """{"pickerVersion":0,"picks":[{"slot":"finish","kind":"last-square","atSeconds":1,"playFromSeconds":0,"cells":[0],"sentences":[]}]}"""
    private val notFound = """{"error":"GAME_NOT_FOUND","message":"no"}"""
    private val forbidden = """{"error":"NOT_PARTICIPANT","message":"no"}"""

    private val noWait: suspend (Long) -> Unit = {}

    @Test
    fun answersOkWithTheParsedBody() = runBlocking {
        server.enqueue(jsonResponse(200, log))
        server.enqueue(jsonResponse(200, picks))
        val routes = EndgameRoutes(client(), sleep = noWait)
        val keystrokes = routes.keystrokes("g1")
        assertTrue(keystrokes is RouteResult.Ok)
        assertEquals(1, (keystrokes as RouteResult.Ok).data.events.size)
        val read = routes.picks("g1")
        assertEquals(listOf("last-square"), (read as RouteResult.Ok).data.picks.map { it.kind })
        // A room stored before titles has none.
        assertEquals(null, read.data.titles)
    }

    @Test
    fun theTitlesRideThePicksBody() = runBlocking {
        val titles = """"titles":{"reveal":[{"kind":"closer","userIds":["u1"],"atSeconds":1,"cells":[0],""" +
            """"name":{"key":"closer.name","args":{}},""" +
            """"line":{"key":"closer.line","args":{"clue":{"clue":{"number":1,"direction":"across"}},"span":{"duration":30}}}}]}"""
        server.enqueue(jsonResponse(200, picks.dropLast(1) + "," + titles + "}"))
        val read = EndgameRoutes(client(), sleep = noWait).picks("g1")
        assertEquals(listOf("closer"), (read as RouteResult.Ok).data.titles!!.reveal.map { it.kind })
        assertEquals(listOf("last-square"), read.data.picks.map { it.kind })
    }

    @Test
    fun asksEachRouteByItsPathWithTheBearer() = runBlocking {
        server.enqueue(jsonResponse(200, log))
        server.enqueue(jsonResponse(200, picks))
        val routes = EndgameRoutes(client(), sleep = noWait)
        routes.keystrokes("abc")
        routes.picks("abc")
        val first = server.takeRequest()
        assertEquals("/games/abc/keystrokes", first.path)
        assertEquals("Bearer test-token", first.getHeader("Authorization"))
        assertEquals("/games/abc/picks", server.takeRequest().path)
    }

    @Test
    fun a403OnKeystrokesIsALaterJoinerNeverRetried_INV6() = runBlocking {
        server.enqueue(jsonResponse(403, forbidden))
        val routes = EndgameRoutes(client(), sleep = { error("a 403 is never retried") })
        assertEquals(RouteResult.Forbidden, routes.keystrokes("g1"))
        assertEquals(1, server.requestCount)
    }

    @Test
    fun a404IsAskedAgainThenGivesUpQuietly() = runBlocking {
        val waits = mutableListOf<Long>()
        repeat(3) { server.enqueue(jsonResponse(404, notFound)) }
        val routes = EndgameRoutes(client(), sleep = { waits += it })
        assertEquals(RouteResult.Absent, routes.picks("g1"))
        assertEquals(3, server.requestCount)
        assertEquals(listOf(EndgameRoutes.RETRY_MS, EndgameRoutes.RETRY_MS), waits)
    }

    @Test
    fun a404ThatClearsOnTheSecondAskAnswers() = runBlocking {
        server.enqueue(jsonResponse(404, notFound))
        server.enqueue(jsonResponse(200, log))
        val routes = EndgameRoutes(client(), sleep = noWait)
        assertTrue(routes.keystrokes("g1") is RouteResult.Ok)
        assertEquals(2, server.requestCount)
    }

    @Test
    fun aServerErrorAMalformedBodyAndADeadSocketAreAllAbsent() = runBlocking {
        server.enqueue(jsonResponse(500, """{"error":"INTERNAL","message":"x"}"""))
        server.enqueue(jsonResponse(200, """{"durationSeconds":"soon"}"""))
        server.enqueue(MockResponse().setResponseCode(502).setBody("<html>"))
        val routes = EndgameRoutes(client(), sleep = noWait)
        assertEquals(RouteResult.Absent, routes.keystrokes("g1"))
        assertEquals(RouteResult.Absent, routes.keystrokes("g1"))
        assertEquals(RouteResult.Absent, routes.picks("g1"))
        server.shutdown()
        assertEquals(RouteResult.Absent, routes.picks("g1"))
    }
}
