// Which link the share sheet passes on (iOS SolvedShareLinkTests, ShareMenuLinkTests): Copy link
// copies it, Share… sends it, the QR holds it. The invite link's preview is fixed generic copy
// ("You're invited") that never reads board state (PROTOCOL.md §12), so a solved room passes on the
// solve's share link (`/s/{token}`) instead, and falls back to the invite only when that link can't
// be minted.

package crossy.ui

import crossy.protocol.GameStatus
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.BeforeEach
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

    // The title and the picture of the invite's own page, for the system's share sheet.
    @Test
    fun `an invite says its page's title in the share sheet, and a solved room does not`() {
        assertEquals("Saved you a seat", ShareSheetLink(room, GameStatus.ONGOING, null).previewTitle)
        assertEquals("Saved you a seat", ShareSheetLink(room, GameStatus.ABANDONED, null).previewTitle)
        assertEquals(null, ShareSheetLink(room, GameStatus.COMPLETED, null).previewTitle)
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

    @Test
    fun `rows asking at once share one mint`() = runBlocking {
        var calls = 0
        val link = SolvedShareLink {
            calls += 1
            yield()
            yield()
            solved
        }
        val both = listOf(
            async { link.link(GameStatus.COMPLETED, room) },
            async { link.link(GameStatus.COMPLETED, room) },
        ).awaitAll()
        assertEquals(listOf(solved, solved), both)
        assertEquals(1, calls)
    }
}

class ShareSheetLinkTests {
    private val invite = "https://crossy.ing/ABCD2345"
    private val solved = "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun counting(answer: String?): Pair<SolvedShareLink, () -> Int> {
        var calls = 0
        val link = SolvedShareLink {
            calls += 1
            answer ?: error("offline")
        }
        return link to { calls }
    }

    @Test
    fun `a solved room's copy link, share and QR all pass on the solve's share link`() = runBlocking {
        val (solvedLink, calls) = counting(solved)
        val link = ShareSheetLink(invite, GameStatus.COMPLETED, solvedLink)
        assertEquals(solved, link.url()) // Copy link
        assertEquals(solved, link.url()) // Share…
        assertEquals(solved, link.url()) // the QR
        assertEquals(1, calls())
    }

    @Test
    fun `an unsolved room's copy link and QR pass on the invite and mint nothing`() = runBlocking {
        val (solvedLink, calls) = counting(solved)
        val link = ShareSheetLink(invite, GameStatus.ONGOING, solvedLink)
        assertEquals(invite, link.url())
        assertEquals(0, calls())
    }

    @Test
    fun `a failed mint falls back to the invite for copy link and the QR`() = runBlocking {
        val (solvedLink, _) = counting(null)
        val link = ShareSheetLink(invite, GameStatus.COMPLETED, solvedLink)
        assertEquals(invite, link.url())
    }

    @Test
    fun `a room with no mint passes on the invite`() = runBlocking {
        assertEquals(invite, ShareSheetLink(invite, GameStatus.COMPLETED, null).url())
    }

    @Test
    fun `a solved room's sheet speaks of the finished puzzle, never of joining`() {
        val done = ShareSheetLink(invite, GameStatus.COMPLETED, null)
        assertEquals(Copy.room.share.solved.qr, done.qrLabel)
        assertEquals(Copy.room.share.solved.qrHint, done.qrHint)
        assertEquals(Copy.room.share.solved.clipboardLabel, done.clipboardLabel)
        for (words in listOf(done.qrLabel, done.qrHint, done.clipboardLabel)) {
            assertFalse(words.contains("join", ignoreCase = true), words)
            assertFalse(words.contains("invite", ignoreCase = true), words)
        }
    }

    @Test
    fun `an unsolved room's sheet keeps the invitation's words`() {
        val playing = ShareSheetLink(invite, GameStatus.ONGOING, null)
        assertEquals(Copy.room.share.qr, playing.qrLabel)
        assertEquals(Copy.room.share.qrHint, playing.qrHint)
        assertEquals(Copy.room.share.clipboardLabel, playing.clipboardLabel)
    }
}
