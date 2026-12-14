// Which link the share sheet's Share… row sends (iOS SolvedShareLinkTests). The invite link's
// preview is fixed generic copy ("You're invited") that never reads board state (PROTOCOL.md §12),
// so a solved room sends the solve's share link (`/s/{token}`) instead, and falls back to the
// invite only when that link can't be minted.

package crossy.ui

import crossy.protocol.GameStatus
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class SolvedShareLinkTests {
    private val room = "https://crossy.ing/ABCD2345"
    private val solved = "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

    private class Mint(private val answer: String) {
        var calls = 0
        var failing = false
        suspend operator fun invoke(): String {
            calls += 1
            if (failing) error("offline")
            return answer
        }
    }

    @Test
    fun `a room still solving sends the invite and mints nothing`() = runBlocking {
        val mint = Mint(solved)
        val link = SolvedShareLink { mint() }
        assertEquals(room, link.link(GameStatus.ONGOING, room))
        assertEquals(0, mint.calls)
    }

    @Test
    fun `a host-ended room sends the invite and mints nothing`() = runBlocking {
        val mint = Mint(solved)
        val link = SolvedShareLink { mint() }
        assertEquals(room, link.link(GameStatus.ABANDONED, room))
        assertEquals(0, mint.calls)
    }

    @Test
    fun `a solved room sends the solve's share link`() = runBlocking {
        val link = SolvedShareLink { Mint(solved)() }
        assertEquals(solved, link.link(GameStatus.COMPLETED, room))
    }

    @Test
    fun `a solved room mints once`() = runBlocking {
        val mint = Mint(solved)
        val link = SolvedShareLink { mint() }
        link.link(GameStatus.COMPLETED, room)
        assertEquals(solved, link.link(GameStatus.COMPLETED, room))
        assertEquals(1, mint.calls)
    }

    @Test
    fun `a failed mint sends the invite and the next tap tries again`() = runBlocking {
        val mint = Mint(solved).apply { failing = true }
        val link = SolvedShareLink { mint() }
        assertEquals(room, link.link(GameStatus.COMPLETED, room))
        mint.failing = false
        assertEquals(solved, link.link(GameStatus.COMPLETED, room))
        assertEquals(2, mint.calls)
    }
}
