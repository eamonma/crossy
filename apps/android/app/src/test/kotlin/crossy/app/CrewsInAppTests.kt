// The app's end of crews (PROTOCOL.md section 12d): what a failed call says, and where the shell tells
// the model the person is.

package crossy.app

import crossy.api.CrossyApiError
import crossy.protocol.APIErrorCode
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.CrewBrief
import crossy.protocol.CrewPerson
import crossy.ui.crews.CrewRoomArrival
import crossy.ui.crews.CrewsFailure
import crossy.ui.crews.CrewsScreen
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class CrewsInAppTests {
    private fun why(error: Throwable) = crewsFailure(error).why

    @Test
    fun `a refusal keeps its code, and how the thing ended`() {
        val ended = CrossyApiError.Api(410, APIErrorEnvelope(error = "INVITATION_ENDED", message = "", how = "solved"))
        assertEquals(CrewsFailure(APIErrorCode.INVITATION_ENDED, how = "solved"), crewsFailure(ended))
        val kept = CrossyApiError.Api(409, APIErrorEnvelope(error = "CREW_KEPT", message = "", crewId = "sun"))
        assertEquals("sun", crewsFailure(kept).crewId)
    }

    @Test
    fun `a code this build does not know says what the status alone says`() {
        assertEquals(CrewsFailure.Why.Unknown, why(CrossyApiError.Api(409, APIErrorEnvelope(error = "NEW_ONE", message = ""))))
        assertEquals(CrewsFailure.Why.NotOpen, why(CrossyApiError.Api(404, APIErrorEnvelope(error = "NEW_ONE", message = ""))))
        assertEquals(CrewsFailure.Why.Offline, why(CrossyApiError.Api(500, APIErrorEnvelope(error = "INTERNAL", message = ""))))
    }

    @Test
    fun `the network, a session that is over, and too many asks are told apart`() {
        assertEquals(CrewsFailure.Why.Offline, why(CrossyApiError.Transport(Exception("down"))))
        assertEquals(CrewsFailure.Why.SignedOut, why(CrossyApiError.TokenUnavailable(Exception("none"))))
        assertEquals(CrewsFailure.Why.SignedOut, why(CrossyApiError.Api(401, APIErrorEnvelope(error = "UNAUTHORIZED", message = ""))))
    }

    @Test
    fun `where the person is, as the crews are told`() {
        fun at(screen: Screen, isRoomsTab: Boolean = true, isCovered: Boolean = false) = crewsScreen(screen, isRoomsTab, isCovered)
        assertEquals(CrewsScreen.Home, at(Screen.Shell))
        // A card nobody can see has not been seen.
        assertEquals(CrewsScreen.Elsewhere("rooms", covered = true), at(Screen.Shell, isCovered = true))
        assertEquals(CrewsScreen.Elsewhere("puzzles", covered = false), at(Screen.Shell, isRoomsTab = false))
        assertEquals(CrewsScreen.Elsewhere("crew sun", covered = false), at(Screen.Crew("sun")))
        assertEquals(
            CrewsScreen.Room("g"), at(Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, gameId = "g")),
        )
        for (gate in listOf(Screen.SignIn, Screen.Arrival, Screen.Settings(), Screen.SlopWait("w"), Screen.Onboarding(""))) {
            assertEquals(CrewsScreen.Elsewhere("other", covered = true), at(gate))
        }
    }

    @Test
    fun `a room opens with its crew round the board only for somebody who came from the crew`() {
        val crew = CrewBrief("sun", "Sunday crew", listOf(CrewPerson("maya", "Maya", null, 0, null, asked = false)))
        assertEquals(CrewRoomArrival(crew, "maya", hasStarted = true), CrewsArrival.STARTED.inRoom(crew, "maya"))
        assertEquals(CrewRoomArrival(crew, "maya", hasStarted = false), CrewsArrival.JOINED.inRoom(crew, "maya"))
        assertNull(CrewsArrival.BY_LINK.inRoom(crew, "maya"))
        // A room of no crew, or one the reader is not told has one.
        assertNull(CrewsArrival.JOINED.inRoom(null, "maya"))
    }
}
