// System back inside the app: a room, Join and New game sit over the signed-in shell, so back returns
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
    fun `back from Join and New game returns to the shell`() {
        assertEquals(Screen.Shell, Screen.Join(prefill = "AB23CD45").backDestination())
        assertEquals(Screen.Shell, Screen.Create.backDestination())
    }

    @Test
    fun `the shell home and the gates leave back to the system`() {
        assertNull(Screen.Shell.backDestination())
        assertNull(Screen.SignIn.backDestination())
        assertNull(Screen.Arrival.backDestination())
        assertNull(Screen.Onboarding(prefill = "").backDestination())
    }
}
