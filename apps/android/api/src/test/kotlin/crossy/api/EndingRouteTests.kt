// What a solved puzzle ends with (PROTOCOL.md section 12, "Reading an ending"): the answer as it came, nothing where the
// room says there is none, and a throw where it did not say.

package crossy.api

import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class EndingRouteTests : MockServerTest() {
    private fun answer(status: Int, body: String) = runBlocking {
        server.enqueue(jsonResponse(status, body))
        client().gameEnding("g1")
    }

    @Test
    fun theAnswerComesBackUnread_PROTOCOL12() {
        val body = """{"art":[],"strip":{"things":[],"boards":[{},{}]},"hologram":1}"""
        assertEquals(body, answer(200, body).toString())
        val request = server.takeRequest()
        assertEquals("GET /games/g1/ending", "${request.method} ${request.path}")
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
    }

    @Test
    fun aPuzzleWithNoEndingHasNone_andARoomThatDoesNotSayIsNoAnswer_PROTOCOL12() {
        assertNull(answer(404, """{"error":"ENDING_NOT_FOUND","message":"no"}"""))
        assertNull(answer(403, "{}"))
        assertNull(answer(200, """{"art":["""))
        assertThrows<CrossyApiError> { answer(503, "{}") }
        assertThrows<CrossyApiError> { answer(500, """{"error":"INTERNAL","message":"no"}""") }
    }
}
