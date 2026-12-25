package crossy.slop

import crossy.protocol.SlopAsk
import crossy.protocol.SlopTry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// How the patterns tried are played: at the screen's pace, each once and in order, with every black square
// keeping its identity. The twin of apps/web/src/slop/patterns.test.ts.
class PatternTests {
    private val a = listOf("#..", "...", "..#")
    private val b = listOf(".#.", "...", ".#.")
    private val c = listOf("...", ".#.", "...")

    private fun ask(tries: List<List<String>> = emptyList(), mask: List<String>? = null, id: String = "a1") =
        SlopAsk(askId = id, tries = tries.mapIndexed { n, it -> SlopTry(n + 1, it) }, mask = mask)

    private fun drawn(blocks: List<SlopBlock>): List<String> {
        val rows = List(3) { CharArray(3) { '.' } }
        blocks.filter { it.isOn }.forEach { rows[it.cell / 3][it.cell % 3] = '#' }
        return rows.map { it.concatToString() }
    }

    private fun all(played: PlayedPatterns) = generateSequence(played) { if (it.hasNext) it.step() else null }.map { it.mask }.toList()

    @Test
    fun `the pattern given is drawn, and the nearest square moves to each place`() {
        val first = SlopBlock.moved(emptyList(), a)
        val next = SlopBlock.moved(first, b)
        assertEquals(a, drawn(first))
        assertEquals(b, drawn(next))
        assertEquals(2, next.size)
        assertEquals(1, next[0].cell)
    }

    @Test
    fun `a square with nowhere to go is put away, and comes back`() {
        val fewer = SlopBlock.moved(SlopBlock.moved(emptyList(), a), c)
        assertEquals(c, drawn(fewer))
        assertEquals(1, fewer.count { !it.isOn })
        val more = SlopBlock.moved(fewer, b)
        assertEquals(2, more.size)
        assertEquals(b, drawn(more))
    }

    @Test
    fun `the first try shows at once, and each of the others once, though every answer repeats them`() {
        var played = PlayedPatterns.of(ask(listOf(a, b)))
        assertEquals(a, played.mask)
        assertEquals(1, played.n)
        assertFalse(played.isSettled)
        played = played.hear(ask(listOf(a, b, c)))
        assertEquals(listOf(a, b, c), all(played))
        assertEquals(played, played.hear(ask(listOf(a, b, c))))
    }

    @Test
    fun `nobody waits through old tries once the pattern is settled`() {
        val played = PlayedPatterns.of(ask(List(8) { a })).hear(ask(mask = b))
        assertFalse(played.isSettled)
        assertEquals(listOf(a, a, b), all(played))
        assertTrue(played.finish().isSettled)
        assertEquals(b, played.finish().mask)
    }

    @Test
    fun `somebody who comes in after has nothing to watch`() {
        val played = PlayedPatterns.of(ask(mask = b))
        assertTrue(played.isSettled)
        assertEquals(b, played.mask)
        assertNull(played.n)
        assertFalse(played.hasNext)
    }

    @Test
    fun `a new ask starts again`() {
        val played = PlayedPatterns.of(ask(mask = b)).hear(ask(id = "a2"))
        assertNull(played.mask)
        assertFalse(played.isSettled)
    }

    @Test
    fun `a pattern's numbers and entries`() {
        val pattern = SlopPattern(listOf("..#", "...", "#.."))
        assertEquals(mapOf(0 to 1, 1 to 2, 3 to 3, 5 to 4, 7 to 5), pattern.numbers)
        assertEquals(listOf("1A", "1D", "2D", "3A", "4D", "5A"), pattern.entries.map { "${it.number}${if (it.isAcross) "A" else "D"}" })
        assertEquals(5, pattern.entryAt(7)?.number)
        assertNull(pattern.entryAt(2))
        assertFalse(pattern.isOpen(2))
        assertFalse(pattern.isOpen(9))
    }
}
