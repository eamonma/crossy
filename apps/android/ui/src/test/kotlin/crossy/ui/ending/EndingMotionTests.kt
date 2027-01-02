package crossy.ui.ending

import androidx.compose.ui.geometry.Rect
import crossy.ui.GridCamera
import crossy.ui.ending.EndingPiece.Leaves
import crossy.ui.pictures.BoardReach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EndingMotionTests {
    private val passes = BoardReach(top = 108f, bottom = 36f)

    private fun motion(reach: BoardReach = passes, leaves: Leaves = Leaves.IN_A_WAVE, isStill: Boolean = false, left: Double? = null) =
        EndingMotion(EndingPlay(startedAt = 100.0, again = false, isStill = isStill), length = 5000.0, reach, leaves, left)

    @Test
    fun theBoardStepsBack_andIsAtItsPlaceAsTheFinishBegins() {
        val plays = motion()
        assertEquals(0.0, plays.stepped(100.0))
        assertEquals(1.0, plays.stepped(102.0), 1e-6)
        assertEquals(0.0, plays.stepped(105.7), 1e-6)
        assertEquals(0.0, motion(reach = BoardReach.NONE).stepped(102.0))
        assertEquals(0.0, motion(reach = BoardReach(1f, 1f, 1f, 1f)).stepped(102.0), "a grid's own line is no reason to")
        // Skipped on the way, it goes home from where it was.
        val skipped = motion(left = 102.0)
        assertEquals(1.0, skipped.stepped(102.0), 1e-6)
        assertEquals(0.0, skipped.stepped(102.4), 1e-6)
    }

    @Test
    fun aBoardGoesCornerToCorner_andWhatWasLaidOnOneFades() {
        val strip = motion(left = 105.0)
        assertEquals(1.0, strip.opacity(106.0))
        assertTrue(strip.edge(105.0)!!.endInclusive <= 0, "none of it has gone")
        assertTrue(strip.edge(105 + strip.goes)!!.start > 1, "all of it has")
        val picture = motion(leaves = Leaves.FADING, left = 105.0)
        assertNull(picture.edge(105.1))
        assertEquals(0.0, picture.opacity(105 + picture.goes), 1e-6)
    }

    /** Its squares are awake, and are to be gone before Crosstopher opens his eyes. */
    @Test
    fun oneThatMovesTheBoardsOwnSquaresGoesAtOnceWhenItIsSkipped() {
        assertNotNull(motion(leaves = Leaves.IN_A_WAVE_IF_WHOLE, left = 105.01).edge(105.1))
        val skipped = motion(leaves = Leaves.IN_A_WAVE_IF_WHOLE, left = 103.0)
        assertNull(skipped.edge(103.1))
        assertEquals(0.16, skipped.goes)
        assertEquals(0.0, skipped.opacity(103.16), 1e-6)
    }

    @Test
    fun withLessMotionNothingMoves_PROTOCOL12() {
        val still = motion(isStill = true)
        assertEquals(listOf(1.0, 1.0, 1.0), listOf(100.0, 101.0, 104.0).map(still::stepped))
        assertEquals(0.5, still.opacity(100.3), 0.01)
        assertEquals(1.0, still.opacity(100.6), 1e-9)
        assertNull(motion(isStill = true, left = 102.0).edge(102.1), "it is taken away whole")
    }

    @Test
    fun steppedBackAllThatPassesTheGridIsInTheRoomThereIs() {
        val home = GridCamera(390f / 540, 0f, 100f)
        val room = Rect(0f, 60f, 390f, 560f)
        val away = EndingMotion.steppedBack(home, rows = 15, cols = 15, passes, room)
        val all = Rect(away.offsetX, away.offsetY - 108 * away.scale, away.offsetX + 540 * away.scale, away.offsetY + 576 * away.scale)
        assertTrue(all.left >= room.left && all.top >= room.top && all.right <= room.right && all.bottom <= room.bottom, "$all")
        assertTrue(away.scale <= home.scale)
        assertEquals(195f, all.center.x, 0.5f)
    }
}
