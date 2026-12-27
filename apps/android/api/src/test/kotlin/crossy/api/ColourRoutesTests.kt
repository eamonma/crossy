// The caller's colour in a room (PROTOCOL.md section 12g).

package crossy.api

import crossy.protocol.APIErrorCode
import crossy.protocol.RoomColour
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class ColourRoutesTests : MockServerTest() {
    @Test
    fun asksAndChangesByTheRoomsPath() = runBlocking {
        server.enqueue(jsonResponse(200, """{"slot":3,"free":[0,5,9]}"""))
        server.enqueue(jsonResponse(200, """{"slot":5,"free":[0,3,9]}"""))
        assertEquals(RoomColour(3, listOf(0, 5, 9)), client().roomColour("g1"))
        assertEquals(RoomColour(5, listOf(0, 3, 9)), client().changeRoomColour("g1", 5))
        val asked = server.takeRequest()
        assertEquals("GET /games/g1/colour", "${asked.method} ${asked.path}")
        val changed = server.takeRequest()
        assertEquals("PUT /games/g1/colour", "${changed.method} ${changed.path}")
        assertEquals("""{"slot":5}""", changed.body.readUtf8())
    }

    @Test
    fun aTakenColourCarriesWhatIsFreeNow() {
        server.enqueue(jsonResponse(409, """{"error":"COLOUR_TAKEN","message":"somebody has this colour","slot":3,"free":[0,5,9]}"""))
        val refused = assertThrows<CrossyApiError.Api> { runBlocking { client().changeRoomColour("g1", 7) } }
        assertEquals(APIErrorCode.COLOUR_TAKEN, refused.apiCode)
        assertEquals(RoomColour(3, listOf(0, 5, 9)), refused.envelope.colour)
    }

    @Test
    fun aRefusalKeepsItsCodeWhateverComesWithIt() {
        server.enqueue(jsonResponse(409, """{"error":"COLOUR_TAKEN","message":"m","slot":"pink","free":[0,"x",40]}"""))
        val refused = assertThrows<CrossyApiError.Api> { runBlocking { client().changeRoomColour("g1", 7) } }
        assertEquals(APIErrorCode.COLOUR_TAKEN, refused.apiCode)
        assertNull(refused.envelope.colour)
        server.enqueue(jsonResponse(409, """{"error":"GAME_ENDED","message":"m","how":"solved"}"""))
        assertNull(assertThrows<CrossyApiError.Api> { runBlocking { client().changeRoomColour("g1", 7) } }.envelope.colour)
    }

    @Test
    fun aColourThatIsNoneOfTheTwelveIsNotRead() {
        server.enqueue(jsonResponse(200, """{"slot":12,"free":[]}"""))
        assertThrows<CrossyApiError.DecodingFailed> { runBlocking { client().roomColour("g1") } }
    }
}
