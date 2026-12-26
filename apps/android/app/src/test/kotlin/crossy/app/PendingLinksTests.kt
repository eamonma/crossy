// The PendingLinks holder's consume-once discipline (parity-deeplinks), the OAuthRedirects twin: a
// delivery is spent exactly once, and a delivery that superseded another is never dropped by a late
// consume of the stale one (the id key). Pure JVM (testProdDebugUnitTest); the compose state is
// read directly, no recomposition needed.

package crossy.app

import crossy.protocol.CrewToken
import crossy.protocol.SlopToken
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class PendingLinksTests {

    @Test
    fun `an invite is delivered, observed, and consumed exactly once`() {
        val links = PendingLinks()
        assertNull(links.invite)

        links.deliverInvite("AB23CD45")
        val held = links.invite
        assertEquals("AB23CD45", held?.code)

        links.consumeInvite(held!!)
        assertNull(links.invite, "consuming the standing invite clears it")
    }

    @Test
    fun `a superseding invite is not dropped by a late consume of the stale one`() {
        val links = PendingLinks()
        links.deliverInvite("AB23CD45")
        val stale = links.invite!!
        links.deliverInvite("EF67GH89")
        val fresh = links.invite!!

        // A stale delivery raced in behind the fresh one: consuming it must not drop the fresh one.
        links.consumeInvite(stale)
        assertEquals(fresh, links.invite, "the fresh invite survives a stale consume")

        links.consumeInvite(fresh)
        assertNull(links.invite)
    }

    @Test
    fun `magic link and play carry their own independent slots`() {
        val links = PendingLinks()
        links.deliverMagicLink("hash-1", "magiclink")
        links.deliverPlay("p-1")

        assertEquals("hash-1", links.magicLink?.tokenHash)
        assertEquals("magiclink", links.magicLink?.type)
        assertEquals("p-1", links.play?.puzzleId)

        // Consuming one leaves the other standing (the three flows are honored independently).
        links.consumeMagicLink(links.magicLink!!)
        assertNull(links.magicLink)
        assertEquals("p-1", links.play?.puzzleId)

        links.consumePlay(links.play!!)
        assertNull(links.play)
    }

    @Test
    fun `a play link waits for the shell home, then is taken exactly once`() {
        val links = PendingLinks()
        links.deliverPlay("p-1")

        // Away from home (a gate, a room, Join): the hand-off holds.
        assertNull(links.takePlay(atHome = false))
        assertEquals("p-1", links.play?.puzzleId)

        // Home: it is spent and names its puzzle, once.
        assertEquals("p-1", links.takePlay(atHome = true))
        assertNull(links.play)
        assertNull(links.takePlay(atHome = true))
    }

    @Test
    fun `the newest play link is the one taken`() {
        val links = PendingLinks()
        links.deliverPlay("p-1")
        links.deliverPlay("p-2")
        assertEquals("p-2", links.takePlay(atHome = true))
        assertNull(links.takePlay(atHome = true))
    }

    @Test
    fun `a crew's link stands until it is answered, and the newest replaces it`() {
        val links = PendingLinks()
        val first = CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!
        val second = CrewToken.of("aaaaaaaaaaaaaaaaaaaaaa")!!
        links.deliverCrew(first)
        links.deliverInvite("AB23CD45")
        assertEquals(first, links.crew)
        links.deliverCrew(second)
        assertEquals(second, links.crew)
        links.closeCrew()
        assertNull(links.crew)
        assertEquals("AB23CD45", links.invite?.code)
    }

    @Test
    fun `a waiting room's link stands until it is answered, and leaves the others alone`() {
        val links = PendingLinks()
        val crew = CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!
        val token = SlopToken.of("aaaaaaaaaaaaaaaaaaaaaa")!!
        links.deliverCrew(crew)
        links.deliverSlop(token)
        assertEquals(token, links.slop)
        links.closeSlop()
        assertNull(links.slop)
        assertEquals(crew, links.crew)
    }

    @Test
    fun `a held invite is said wherever it cannot open at once, and nowhere else`() {
        fun on(screen: Screen) = InvitePlace.of("AB23CD45", screen)
        val room = Screen.Room(RoomScripts.demoPuzzle, "Loose Change", demo = false, inviteCode = "EF67GH89")

        assertEquals(InvitePlace.OPENS, on(Screen.Shell))
        for (screen in listOf(
            room, room.copy(inviteCode = null), Screen.Crew("sun"), Screen.Settings(), Screen.Create, Screen.SlopWait("w"),
        )) assertEquals(InvitePlace.SAID, on(screen), "$screen")
        // The gates lead home by themselves, and the invite opens there.
        for (gate in listOf(Screen.SignIn, Screen.Arrival, Screen.Onboarding(prefill = ""))) {
            assertEquals(InvitePlace.WAITS, on(gate), "$gate")
        }
        assertEquals(InvitePlace.HERE, on(room.copy(inviteCode = "AB23CD45")), "the person is in that room")
    }
}
