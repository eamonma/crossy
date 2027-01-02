package crossy.showsound

import crossy.stage.StageShow
import crossy.stage.StageSound
import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** All that is heard of one show, put together. The twin of iOS ShowScoreTests. */
class ShowScoreTests {
    /** A thousand samples a second, so a sample is a millisecond. */
    private val rate = 1000.0

    @Test
    fun `each is at its time, and the chord is under them`() {
        val click = ShowTone(listOf(floatArrayOf(1f, 0f, 0f, 0f)))
        val heard = listOf(StageShow.Heard(20, StageSound.POP, null), StageShow.Heard(900, null, null))
        val score = ShowScore.of(heard, rate) { click }
        val left = score.sound.left
        assertEquals(0.9f, left[20], 1e-5f)
        assertEquals(0.9f, score.sound.right[20], 1e-5f)
        assertEquals(0.9f * 0.631f, left[900], 1e-3f)
        assertEquals(0f, left[19], 1e-6f)
        // The room answers the one and not the chord.
        assertTrue((28 until 300).maxOf { abs(left[it]) } > 0.001f)
        assertEquals(904, left.size)
        assertEquals(0f, left[901], 1e-5f)
        assertEquals(20, score.beginsMs)
        assertEquals(900, score.homeMs)
    }

    /** Longer than one part that the quick way takes at a time. */
    @Test
    fun `the room is what addition says it is`() {
        val random = Dsp.Random(7)
        val sound = Dsp.noise(rate, 0.9, random)
        val room = Dsp.noise(rate, 0.07, random)
        val slow = FloatArray(sound.size + room.size - 1) { n ->
            room.indices.sumOf { k -> sound.getOrElse(n - k) { 0f }.toDouble() * room[k] }.toFloat()
        }
        assertArrayEquals(slow, ShowRoom.convolved(sound, room), 1e-5f)
    }

    @Test
    fun `the chord is the piece from its landing to its end, and comes in without a click`() {
        val piece = FloatArray(5200) { if (it < 1660) 0.1f else 0.8f }
        val chord = ShowScore.landing(ShowTone(listOf(piece, piece)), atMs = 1660, rate).left
        assertEquals(5200 - 1660 + 6, chord.size)
        assertEquals(0f, chord[0])
        assertEquals(0.8f, chord[6], 1e-6f)
    }

    @Test
    fun `a show with no sound of its own is silent until it is home`() {
        val show = StageShow(props = emptyList(), events = emptyList(), home = 2.0, still = 1.0)
        val score = ShowScore.of(show, rate, chord = ShowTone(listOf(floatArrayOf(1f))))
        assertEquals(2900, score.beginsMs)
        assertEquals(2901, score.sound.left.size)
        assertTrue(score.sound.left.take(2900).all { it == 0f })
    }
}
