// Who has the clue bar's words (ClueBarSays.kt), the twin of iOS DynamicClueBarTests by name.

package crossy.ui.inplace

import androidx.compose.ui.unit.dp
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DynamicClueBarTests {
    private val bar = DynamicClueBar()

    private fun said(id: Int = 1, undo: Boolean = false, fails: Boolean = false, way: String? = null) = PlaceMessage(id, "Said", hasUndo = undo, isFailure = fails, way = way)

    @Test
    fun theNextKeyGivesTheClueBack_andWordsWithNothingToPressAreOver() {
        bar.stand(said())
        assertTrue(bar.isSaying)
        assertTrue(bar.goOn(said()))
    }

    @Test
    fun anUndoAndAFailureStaySmallAtTheEnd() {
        for (one in listOf(said(undo = true), said(fails = true), said(way = "Join a room"))) {
            bar.stand(one)
            assertFalse(bar.goOn(one))
            assertFalse(bar.isSaying, "whoever types has their clue")
            assertTrue(bar.tile > 48.dp)
            assertFalse(bar.goOn(one), "another key takes nothing more")
            bar.open(one)
            assertTrue(bar.isSaying)
            assertEquals(0.dp, bar.tile)
        }
    }

    /** The person pressed a × to read their clue. */
    @Test
    fun whatIsOverAndDoneWithNeverHasTheWords_andItsUndoIsSmallFromTheStart() {
        val one = PlaceMessage(1, "Dismissed", hasUndo = true, standsAside = true)
        bar.stand(one)
        assertFalse(bar.isSaying)
        assertTrue(bar.isSmall(one))
        assertTrue(bar.tile > 48.dp)
        assertFalse(bar.goOn(one), "a key does not end it")
        bar.stand(said(2))
        assertTrue(bar.isSaying)
        bar.stand(one)
        assertFalse(bar.isSaying, "and it comes back as it was")
    }

    @Test
    fun aNewerMessageHasTheWords_andNoMessageGivesThemBack() {
        val one = said(undo = true)
        bar.stand(one)
        bar.goOn(one)
        bar.stand(said(2))
        assertTrue(bar.isSaying)
        assertEquals(0.dp, bar.tile)
        bar.stand(null)
        assertFalse(bar.isSaying)
    }

    /** The clue is under the words as a finger takes them away, and stays if they go. */
    @Test
    fun theClueComesBackAsAFingerTakesTheWordsAway() {
        val one = said(undo = true)
        bar.stand(one)
        bar.take(one, 40f)
        assertTrue(bar.isSaying)
        bar.take(one, -90f)
        assertFalse(bar.isSaying)
        bar.take(one, 0f)
        assertTrue(bar.isSaying)
    }

    // MARK: A check vote (vote/VoteLayer.kt)

    /** What a vote came to has the words when no message has, and one that comes after it passes over it. */
    @Test
    fun aMessagePassesOverWhatAVoteCameTo_whichIsThereAfterIt() {
        bar.sayResult(true)
        assertTrue(bar.isSaying)
        assertFalse(bar.hasMessage)
        bar.stand(said())
        assertTrue(bar.hasMessage)
        bar.stand(null)
        assertTrue(bar.isSaying)
        assertFalse(bar.hasMessage)
        bar.sayResult(false)
        assertFalse(bar.isSaying)
    }

    /** Whoever wants the words, one of them has them: a person pressed round the board, a message, what a vote came to. */
    @Test
    fun aPersonGoesBeforeAMessage_andBothBeforeWhatAVoteCameTo() {
        assertNull(bar.guest(isSomebodyPressed = false))
        bar.sayResult(true)
        assertEquals(DynamicClueBar.Guest.RESULT, bar.guest(isSomebodyPressed = false))
        assertEquals(DynamicClueBar.Guest.PERSON, bar.guest(isSomebodyPressed = true))
        bar.stand(said(undo = true))
        assertEquals(DynamicClueBar.Guest.MESSAGE, bar.guest(isSomebodyPressed = false))
        assertEquals(DynamicClueBar.Guest.PERSON, bar.guest(isSomebodyPressed = true))
        bar.goOn(said(undo = true))
        assertEquals(DynamicClueBar.Guest.RESULT, bar.guest(isSomebodyPressed = false), "an Undo is small beside it")
    }

    @Test
    fun theSmallPairKeepsItsEnd_besideASmallUndo() {
        val one = said(undo = true)
        bar.standPair(70.dp)
        bar.stand(one)
        bar.goOn(one)
        assertEquals(70.dp, bar.pair)
        assertTrue(bar.tile > 48.dp)
        assertFalse(bar.isSaying)
    }
}
