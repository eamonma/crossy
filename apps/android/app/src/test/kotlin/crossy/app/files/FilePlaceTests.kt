// Where a puzzle file from another app leaves the person: on Puzzles, and never out of a room.

package crossy.app.files

import crossy.app.FilePlace
import crossy.app.PendingLinks
import crossy.app.Screen
import crossy.app.ShellTab
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clues
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FilePlaceTests {
    private val puzzle = ClientPuzzle(rows = 1, cols = 1, blocks = emptyList(), circles = emptyList(), clues = Clues(emptyList(), emptyList()))

    private fun of(screen: Screen, tab: ShellTab = ShellTab.ROOMS) = FilePlace.of(screen, tab)

    @Test
    fun `a file is added where puzzles are chosen, and brings the person there`() {
        assertEquals(FilePlace.HERE, of(Screen.Shell, ShellTab.PUZZLES))
        assertEquals(FilePlace.HERE, of(Screen.Create))
        for (screen in listOf(Screen.Shell, Screen.Crew("c"), Screen.Settings())) assertEquals(FilePlace.PUZZLES, of(screen))
    }

    @Test
    fun `nobody is taken out of a room, or off a page that leads to one`() {
        val room = Screen.Room(puzzle, name = null, demo = false, gameId = "g")
        for (tab in ShellTab.entries) for (screen in listOf(room, Screen.SlopWait("w"))) assertEquals(FilePlace.SAID, of(screen, tab))
    }

    @Test
    fun `before the tabs a file waits`() {
        for (screen in listOf(Screen.SignIn, Screen.Arrival, Screen.Onboarding(""))) assertEquals(FilePlace.WAITS, of(screen))
    }

    @Test
    fun `being led to files happens once`() {
        val links = PendingLinks()
        links.deliverFiles()
        assertTrue(links.files)
        links.consumeFiles()
        assertFalse(links.files)
    }
}
