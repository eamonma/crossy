// System back inside the app: a room, Settings and New game sit over the signed-in shell, so back returns
// there (iOS pops the room off its tab's stack) instead of leaving the app. The gates and the shell
// home keep back for the system. Pure JVM; the handler in CrossyApp reads this mapping.

package crossy.app

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class BackNavigationTests {

    @Test
    fun `back from a room returns to the rooms list`() {
        val room = Screen.Room(RoomScripts.demoPuzzle, "Demo room", demo = true)
        assertEquals(Screen.Shell, room.backDestination())
    }

    @Test
    fun `back from Settings and New game returns to the shell`() {
        // Join is a sheet over the shell now; the sheet takes back itself.
        assertEquals(Screen.Shell, Screen.Settings().backDestination())
        assertEquals(Screen.Shell, Screen.Create.backDestination())
    }

    @Test
    fun `back from the Studio returns to the shell, or to the gate it was opened from with no network`() {
        assertEquals(Screen.Shell, Screen.Studio().backDestination())
        assertEquals(Screen.Arrival, Screen.Studio(from = Screen.Arrival).backDestination())
    }

    @Test
    fun `the shell home and the gates leave back to the system`() {
        assertNull(Screen.Shell.backDestination())
        assertNull(Screen.SignIn.backDestination())
        assertNull(Screen.Arrival.backDestination())
        assertNull(Screen.Onboarding(prefill = "").backDestination())
    }

    @Test
    fun `back from a crew's page returns to Rooms, and from its puzzle to the crew's page`() {
        val crew = Screen.Crew("sun")
        assertEquals(Screen.Shell, crew.backDestination())
        val room = Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, from = crew)
        assertEquals(crew, room.backDestination())
    }

    @Test
    fun `back from a waiting room returns to where it was opened from, and so does back from its game`() {
        assertEquals(Screen.Shell, Screen.SlopWait("w").backDestination())
        val crew = Screen.Crew("sun")
        val wait = Screen.SlopWait("w", from = crew)
        assertEquals(crew, wait.backDestination())
        assertEquals(crew, Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, from = wait.from).backDestination())
    }
}
