package crossy.app

import android.app.Application
import crossy.ui.crews.CrewsScreen
import crossy.ui.floor.FloorStage
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Where a crew's floor stands among the app's pages: over the crew's page, with a room over it. The floor is the
 *  page's, so back from a room is the same floor with the same puzzle in the hand. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class CrewFloorInAppTests {
    private val floor = Screen.CrewFloor("sun", FloorStage(RuntimeEnvironment.getApplication()))

    @Test
    fun `back from the floor is the crew's page, and back from its room is the very same floor`() {
        assertEquals(Screen.Crew("sun"), floor.backDestination())
        val room = Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, from = floor)
        assertEquals(floor, room.backDestination())
        assertEquals(floor.stage, room.floor)
        assertEquals(floor.stage, Screen.SlopWait("w", from = floor).floor)
        assertEquals(null, Screen.Crew("sun").floor)
    }

    /** Where they were on it is kept for exactly as long. */
    @Test
    fun `a crew's page is come back to from its floor and from the rooms over both`() {
        val room = Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, from = floor)
        for (screen in listOf(floor, room, Screen.Crew("sun"), Screen.SlopWait("w", from = Screen.Crew("sun")))) assertEquals("sun", screen.crewPage)
        assertEquals(null, Screen.Shell.crewPage)
        assertEquals(null, room.copy(from = Screen.Shell).crewPage)
    }

    @Test
    fun `it has no banner, so nothing that shows there has been seen`() {
        assertEquals(CrewsScreen.Elsewhere("floor sun", covered = true), crewsScreen(floor, isRoomsTab = true, isCovered = false))
    }
}
