package crossy.ui

import crossy.protocol.GameSummary
import crossy.protocol.Role
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// The Rooms home's shelves and its card actions. Twin of iOS RoomCardTests.testHomeShelves_INV4 and
// the Copy invite cases (test_copyInvite*): recent solves lead a rail (the last seven days, newest
// first, at most four), older solves fold into a list, ended rooms gather behind one disclosure, and
// Copy invite stands only on a live room you are alone in that has a link.

class HomeShelvesTests {
    private var next = 0

    private fun game(
        members: Int = 1,
        completedAt: String? = null,
        abandonedAt: String? = null,
        lastActivityAt: String? = null,
        inviteCode: String? = null,
    ): GameSummary = GameSummary(
        gameId = "g${next++}",
        name = null,
        role = Role.HOST,
        createdAt = "2026-07-01T00:00:00.000Z",
        createdBy = "u1",
        memberCount = members,
        puzzle = GameSummary.PuzzleRef(puzzleId = "p1", rows = 15, cols = 15, title = null),
        inviteCode = inviteCode,
        completedAt = completedAt,
        abandonedAt = abandonedAt,
        lastActivityAt = lastActivityAt,
    )

    @Test
    fun recentSolvesLeadAndOlderOnesFold_INV4() {
        val now = Instant.parse("2026-07-08T00:00:00Z")
        val fresh = game(completedAt = "2026-07-07T23:59:00.000Z")
        val edge = game(completedAt = "2026-07-01T00:00:00Z")
        val old = game(completedAt = "2026-06-30T23:59:59Z")
        val empty = game(members = 0)
        val ended = game(abandonedAt = "2026-07-07T00:00:00Z")
        val rooms = listOf(edge, old, fresh, empty, ended)
        val shelf = homeShelves(rooms, now)
        assertEquals(listOf(empty), shelf.live)
        assertEquals(listOf(fresh, edge), shelf.recent, "newest solve first, the seven-day edge kept")
        assertEquals(listOf(old), shelf.archive)
        assertEquals(listOf(ended), shelf.ended)
        assertEquals(1, homeShelves(List(5) { fresh }, now).archive.size, "the rail holds four")
    }

    @Test
    fun theLiveWallLeavesItsSecondRowToTheRail() {
        val live = List(6) { game() }
        assertEquals(2, featuredSplit(live, hasRecent = true).first.size)
        assertEquals(4, featuredSplit(live, hasRecent = false).first.size)
        assertEquals(2, featuredSplit(live, hasRecent = false).second.size)
    }

    @Test
    fun copyInviteStandsOnALiveRoomYouAreAloneIn() {
        val code = "ABCDEFGH"
        assertEquals("https://crossy.ing/ABCDEFGH", game(members = 1, inviteCode = code).inviteLink("crossy.ing"))
        assertNotNull(
            game(members = 1, lastActivityAt = "2026-07-01T00:05:00.000Z", inviteCode = code).inviteLink("crossy.ing"),
            "letters on the board do not change that you are alone",
        )
        assertNull(game(members = 2, inviteCode = code).inviteLink("crossy.ing"), "the room has its people")
        assertNull(game(members = 0, inviteCode = code).inviteLink("crossy.ing"), "no member, no invite")
    }

    @Test
    fun copyInviteNeedsALink() {
        assertNull(game(members = 1).inviteLink("crossy.ing"), "an older server sends no code")
        assertNull(game(members = 1, inviteCode = "").inviteLink("crossy.ing"))
    }

    @Test
    fun copyInviteNeverStandsOnAFinishedRoom_INV4() {
        val code = "ABCDEFGH"
        assertNull(game(members = 1, abandonedAt = "2026-07-07T00:00:00Z", inviteCode = code).inviteLink("crossy.ing"))
        assertNull(game(members = 1, completedAt = "2026-07-07T00:00:00Z", inviteCode = code).inviteLink("crossy.ing"))
    }
}
