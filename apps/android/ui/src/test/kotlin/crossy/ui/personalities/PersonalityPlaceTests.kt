// Where the sentence stands (design/post-game/PERSONALITIES.md, Where they show): in the log's place under
// the play's controls, and where the finish's offer or large text leaves too little there, straight under
// the board. The largest size that fits, one drag for the sentence and then the log, and the part a press
// lands on.

package crossy.ui.personalities

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PersonalityPlaceTests {
    @Test
    fun itStandsInTheLogsPlaceWhereItFits_andTheControlsKeepTheirs() {
        val p = PersonalityPlace.of(bay = 251f, strip = 48f, head = 58f, least = 70f)
        assertFalse(p.overControls)
        assertEquals(251f - 48f - 58f - PersonalityPlace.AIR, p.room)
    }

    @Test
    fun withTheOfferUpItTakesTheEmptyStripsPlaceOverTheControls() {
        val p = PersonalityPlace.of(bay = 129f, strip = 48f, head = 58f, least = 66f)
        assertTrue(p.overControls)
        assertEquals(129f - 58f, p.room)
    }

    @Test
    fun creditsThatStackTakeTheirSpaceFirst() {
        assertTrue(PersonalityPlace.of(bay = 251f, strip = 48f + 60f, head = 58f, least = 90f).overControls)
    }

    @Test
    fun creditsInTheStripStepAsideForAnOfferAlone() {
        fun place(offer: Boolean) = PersonalityPlace.of(bay = 180f, strip = 48f, head = 58f, least = 90f, credits = true, offer = offer)
        assertTrue(place(offer = true).overControls)
        assertFalse(place(offer = false).overControls, "large text alone never takes them away: the sentence is drawn along")
    }

    @Test
    fun theLargestSizeThatFits_andTheSmallestWhereNoneDoes() {
        assertEquals(0, PersonalityPlace.size(listOf(120f, 100f, 80f), room = 130f))
        assertEquals(1, PersonalityPlace.size(listOf(120f, 100f, 80f), room = 100f))
        assertEquals(2, PersonalityPlace.size(listOf(120f, 100f, 80f), room = 40f))
    }

    @Test
    fun aDragDownBringsTheLogBackAtOnce_whereTheSentenceFits() =
        assertEquals(PersonalityPlace.Drag(pan = 0f, log = 30f), PersonalityPlace.drag(30f, from = 0f, over = 0f))

    @Test
    fun aLongSentenceIsDrawnAlongFirst_andTheLogTakesWhatIsLeft() {
        assertEquals(PersonalityPlace.Drag(50f, 0f), PersonalityPlace.drag(-50f, from = 0f, over = 120f))
        // It stops at its end, and there is no log past the finish.
        assertEquals(PersonalityPlace.Drag(120f, 0f), PersonalityPlace.drag(-500f, from = 0f, over = 120f))
        assertEquals(PersonalityPlace.Drag(0f, 20f), PersonalityPlace.drag(70f, from = 50f, over = 120f))
    }

    @Test
    fun aPressTakesTheNearestPart_withinAFingersReach() {
        val a = PersonalityTarget.Person("a")
        val b = PersonalityTarget.Person("b")
        val targets = mapOf(
            a to listOf(Rect(0f, 0f, 100f, 20f), Rect(0f, 30f, 40f, 50f)),
            b to listOf(Rect(50f, 30f, 110f, 50f)),
            PersonalityTarget.Everyone to listOf(Rect(0f, 60f, 80f, 80f)),
        )
        fun hit(x: Float, y: Float) = PersonalityTarget.hit(Offset(x, y), targets, reach = 16f)
        assertEquals(a, hit(10f, 10f))
        assertEquals(a, hit(20f, 40f), "a part that runs onto a second line is one part")
        assertEquals(b, hit(60f, 27f), "between two lines, the nearer")
        assertEquals(PersonalityTarget.Everyone, hit(40f, 90f), "a finger's reach past the words")
        assertNull(hit(300f, 10f))
    }
}
