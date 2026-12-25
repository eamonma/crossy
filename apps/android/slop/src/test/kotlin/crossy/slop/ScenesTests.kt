package crossy.slop

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ScenesTests {
    /** Friends in one room get the same jokes on the web and on a phone. The numbers are what
     *  apps/web/src/slop/looks/pick.ts and kit/deal.ts give. */
    @Test
    fun `a deck is dealt as on the web`() {
        val deck = "abcdefghi".map { "$it" }
        fun dealt(id: String) = (0 until 12).joinToString("") { SlopDeal.card(deck, SlopDeal.seed(id), it) }
        assertEquals(2_359_132_431u, SlopDeal.seed("a1"))
        assertEquals("fagbihecdfag", dealt("a1"))
        assertEquals("eacfbdihgeac", dealt("6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"))
    }

    @Test
    fun `a step that goes on long turns to its quiet cards`() {
        val scenes = generateSequence(SlopScenes.of(SlopSuit.FINDING)) { it.next(SlopSuit.FINDING) }.take(7).toList()
        val f = SlopSuit.FINDING
        assertEquals(listOf(f, f, f, SlopSuit.QUIET, f, SlopSuit.QUIET, f), scenes.map { it.now.suit })
        assertEquals(4, scenes.last().now.n)
        val ready = scenes.last().next(SlopSuit.READY)
        assertEquals(SlopSuit.READY, ready.now.suit)
        assertEquals(7, ready.now.id)
    }

    /** A refusal is between Slop and whoever typed the words, so the art never tells one end from another. */
    @Test
    fun `how a puzzle came to nothing is one step`() {
        val ends = WaitScreen.Line.entries.filter { it.isOver }
        assertEquals(4, ends.size)
        assertEquals(setOf(SlopSuit.OVER), ends.map(SlopSuit::of).toSet())
    }
}
