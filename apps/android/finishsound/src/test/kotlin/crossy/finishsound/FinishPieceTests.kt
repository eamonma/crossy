package crossy.finishsound

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** The piece as it is put together, in numbers small enough to read. The Kotlin of
 *  apps/web/src/finishSound/piece.test.ts. */
class FinishPieceTests {
    private fun flat(length: Int, left: Float, right: Float) = FinishStereo(FloatArray(length) { left }, FloatArray(length) { right })

    /** A thousand samples a second, so a sample is a millisecond. */
    private val files = FinishFiles(1000, flat(5200, 0.25f, 0.25f), FinishNotes.all.associateWith { flat(4, 1f, 0.5f) })

    private fun FinishPiece.whole(part: Int = frames): FloatArray {
        val all = FloatArray(frames * 2)
        val out = FloatArray(part * 2)
        for (from in 0 until frames step part) {
            val count = minOf(part, frames - from)
            read(from, count, out)
            out.copyInto(all, from * 2, 0, count * 2)
        }
        return all
    }
    private fun FloatArray.ear(side: Int, frames: IntRange) = frames.map { this[it * 2 + side] }

    private val two = FinishPiece(files, listOf(FinishNote(74, 10, 0.5, 0.25, listOf(0)), FinishNote(76, 12, 0.25, 0.5, listOf(1))))

    @Test
    fun `each note's file starts at its time, as loud in each ear as the rule says, over the chords`() {
        val made = two.whole()
        assertEquals(listOf(0.25f, 0.75f, 0.75f, 1f, 1f, 0.5f, 0.5f, 0.25f), made.ear(0, 9..16))
        assertEquals(listOf(0.25f, 0.375f, 0.375f, 0.625f, 0.625f, 0.5f, 0.5f, 0.25f), made.ear(1, 9..16))
        assertEquals(5200, two.frames)
    }

    @Test
    fun `it is the same piece however it is cut`() {
        for (part in listOf(1, 3, 11, 1024)) assertArrayEquals(two.whole(), two.whole(part))
    }

    @Test
    fun `a note that runs past the end is cut there`() {
        val made = FinishPiece(files, listOf(FinishNote(74, 5198, 1.0, 1.0, listOf(0)))).whole()
        assertEquals(listOf(0.25f, 1.25f, 1.25f), made.ear(0, 5197..5199))
    }

    @Test
    fun `it is the chords alone for a puzzle that is all black`() {
        assertEquals(setOf(0.25f), FinishPiece(FinishGrid(2, 1, setOf(0, 1)), files).whole().toSet())
    }
}
