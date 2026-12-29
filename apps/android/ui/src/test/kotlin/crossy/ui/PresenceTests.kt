// Whose picture a square of the board shows (PROTOCOL.md section 4), the rules of iOS GridPresenceTests: one
// teammate alone in a square, once their picture has loaded, and the initial or the count in every other case.

package crossy.ui

import crossy.design.RGBColor
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.Participant
import crossy.protocol.Role
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class PresenceTests {
    private fun marks(vararg people: Participant) = Presence.marks(
        cursors = mapOf("bee" to Cursor("bee", 7, Direction.ACROSS), "ghost" to Cursor("ghost", 8, Direction.ACROSS)),
        participants = people.toList(), selfUserId = "ana", ground = GridGround.STUDIO,
    )

    private fun mark(userId: String, avatarUrl: String?) = PresenceMark(userId, "B", RGBColor(0x2B9C8F), isAcross = true, avatarUrl = avatarUrl)

    @Test
    fun `a mark carries its person's address, and none where they have none or are not in the roster yet`() {
        val bee = Participant("bee", "Bee", "#2B9C8F", Role.SOLVER, connected = true, avatarUrl = "a")
        assertEquals("a", marks(bee).getValue(7).single().avatarUrl)
        assertNull(marks(bee.copy(avatarUrl = null)).getValue(7).single().avatarUrl)
        assertNull(marks(bee).getValue(8).single().avatarUrl)
    }

    @Test
    fun `a picture is shown for one teammate whose picture has loaded, and for nobody else`() {
        val resolved = mapOf("a" to "picture")
        assertEquals("picture", Presence.picture(listOf(mark("bee", "a")), resolved))
        assertNull(Presence.picture(listOf(mark("bee", null)), resolved))
        assertNull(Presence.picture(listOf(mark("bee", "a")), emptyMap<String, String>()))
        assertNull(Presence.picture(listOf(mark("bee", "a"), mark("kit", "a")), resolved))
        assertNull(Presence.picture(emptyList(), resolved))
    }

    @Test
    fun `only the pictures the board would show are asked for, each once`() {
        val presence = mapOf(
            1 to listOf(mark("zoe", "z")),
            2 to listOf(mark("bee", "a")),
            3 to listOf(mark("bob", "a")),
            4 to listOf(mark("cat", null)),
            5 to listOf(mark("dov", "d"), mark("eve", "e")),
        )
        assertEquals(listOf("a", "z"), Presence.pictureUrls(presence))
    }
}
