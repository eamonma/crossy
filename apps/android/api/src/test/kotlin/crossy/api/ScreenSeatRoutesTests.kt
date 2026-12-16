// The member side of screen seats over REST (PROTOCOL.md §12b): redeem a TV's code from inside the
// room, list the room's live seats, disconnect one. The request each method puts on the wire and the
// typed decode, plus the two redemption refusals surfaced with their typed codes.

package crossy.api

import crossy.protocol.APIErrorCode
import crossy.protocol.ProtocolJson
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

private const val GAME = "7d9f34a2-4b1e-4c3a-9d2f-8a6b5c4d3e2f"
private const val SEAT = "3a66641f-e42e-4e6d-b791-85912f62a31f"

class ScreenSeatRoutesTests : MockServerTest() {
    @Test
    fun redeemPostsTheCodeInTheBodyAndReadsTheSeat_PROTOCOL12b() = runBlocking {
        server.enqueue(jsonResponse(201, """{"seatId":"$SEAT","expiresAt":"2026-07-08T07:00:00Z"}"""))
        val seat = client().redeemScreen(GAME, "3VAW7Z")

        val request = server.takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/games/$GAME/screens", request.requestUrl?.encodedPath)
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
        val body = ProtocolJson.parseToJsonElement(request.body.readUtf8()).jsonObject
        assertEquals(setOf("code"), body.keys, "the code rides the body, never the path")
        assertEquals("3VAW7Z", body.getValue("code").jsonPrimitive.content)
        assertEquals(SEAT, seat.seatId)
    }

    @Test
    fun redemptionRefusalsSurfaceTheirTypedCodes_PROTOCOL12b() = runBlocking {
        for ((wire, code) in listOf("SCREEN_CODE_INVALID" to APIErrorCode.SCREEN_CODE_INVALID, "SCREEN_LIMIT" to APIErrorCode.SCREEN_LIMIT)) {
            server.enqueue(jsonResponse(422, """{"error":"$wire","message":"no"}"""))
            val error = assertThrows<CrossyApiError.Api> { runBlocking { client().redeemScreen(GAME, "3VAW7Z") } }
            assertEquals(422, error.status)
            assertEquals(code, error.apiCode)
            server.takeRequest()
        }
    }

    @Test
    fun theListReadsTheRoomsLiveSeats_PROTOCOL12b() = runBlocking {
        server.enqueue(
            jsonResponse(
                200,
                """{"screens":[{"seatId":"$SEAT","pairedBy":"u1","createdAt":"2026-07-07T19:00:00Z","expiresAt":"2026-07-08T07:00:00Z"}]}""",
            ),
        )
        val list = client().screens(GAME)

        val request = server.takeRequest()
        assertEquals("GET", request.method)
        assertEquals("/games/$GAME/screens", request.requestUrl?.encodedPath)
        assertEquals(listOf(SEAT), list.screens.map { it.seatId })
        assertEquals("u1", list.screens.single().pairedBy)
    }

    @Test
    fun disconnectDeletesTheSeatAndTakesTheEmpty204_PROTOCOL12b() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        client().revokeScreen(GAME, SEAT)

        val request = server.takeRequest()
        assertEquals("DELETE", request.method)
        assertEquals("/games/$GAME/screens/$SEAT", request.requestUrl?.encodedPath)
        assertTrue(request.body.size == 0L)
    }
}
