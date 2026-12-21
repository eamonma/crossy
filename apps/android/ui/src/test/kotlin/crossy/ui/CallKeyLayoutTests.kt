// The call key's place in the verb row (design/solve/FLARE.md F1): at the end of the reaction row, set
// apart from the emoji. While the fan stands for a seated player in a live room, the row re-divides
// once more: the emoji take the span from previous to just short of the pencil's place, and the call
// key takes the pencil's frame, so the row's two ends are the two keys that are "you" (the reaction
// key under REBUS, the call key under backspace). The pencil already steps aside while the fan stands.

package crossy.ui

import androidx.compose.ui.geometry.Offset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class CallKeyLayoutTests {
    private val phones = listOf(360f to 800f, 384f to 854f, 412f to 914.3f, 448f to 998f)

    private fun layout(width: Float, height: Float) = SolveLayout.make(width, height, SolveSafeArea(100f, 24f))

    @Test
    fun theCallKeyTakesThePencilsFrame_atTheEndOfTheRow_F1() {
        for ((w, h) in phones) {
            val l = layout(w, h)
            assertEquals(l.pencilKey, l.callKey)
            assertEquals(l.verbRow.right, l.callKey.right, 0.001f)
        }
    }

    @Test
    fun withTheCallKeyTheEmojiEndShortOfIt_setApartByAWiderGap_F1() {
        for ((w, h) in phones) {
            val l = layout(w, h)
            val slots = l.fanSlots(5, call = true)
            assertEquals(5, slots.size)
            assertEquals(l.previousKey.left, slots.first().left, 0.001f)
            assertEquals(SolveLayout.CALL_GAP, l.callKey.left - slots.last().right, 0.001f)
            assertTrue(SolveLayout.CALL_GAP > DeckLayout.KEY_SPACING, "set apart, never a sixth reaction")
            for ((left, right) in slots.zipWithNext()) assertEquals(DeckLayout.KEY_SPACING, right.left - left.right, 0.001f)
            for (slot in slots) {
                assertFalse(slot.overlaps(l.callKey))
                assertFalse(slot.overlaps(l.reactionKey))
                // The finger's target is the slot and its gap (fanSlot reads the pitch).
                assertTrue(slot.width + DeckLayout.KEY_SPACING >= 44f, "${w}dp: the touch floor")
            }
            if (w >= 380f) for (slot in slots) assertTrue(slot.width >= 44f, "${w}dp: the drawn slot keeps the floor")
        }
    }

    @Test
    fun withoutTheCallKeyTheFanIsUnchanged_F2() {
        for ((w, h) in phones) {
            val l = layout(w, h)
            assertEquals(l.fanSlots(5), l.fanSlots(5, call = false))
            assertEquals(l.verbRowFrames(fanOpen = true, count = 5), l.verbRowFrames(fanOpen = true, count = 5, call = false))
        }
    }

    @Test
    fun aHeldFingerOverTheCallKeyChoosesNoEmoji_F1() {
        val l = layout(412f, 914.3f)
        val slots = l.fanSlots(5, call = true)
        slots.forEachIndexed { index, slot -> assertEquals(index, l.fanSlot(slot.center, 5, call = true)) }
        assertNull(l.fanSlot(l.callKey.center, 5, call = true))
        assertNull(l.fanSlot(Offset(l.callKey.right + 6f, l.verbRow.center.y), 5, call = true))
        assertEquals(4, l.fanSlot(Offset(slots.last().right + 2f, l.verbRow.center.y), 5, call = true))
    }

    @Test
    fun theOpenRowsPiecesAreTheCallBearingSlots_F1() {
        val l = layout(412f, 914.3f)
        assertEquals(l.fanSlots(5, call = true), l.verbRowFrames(fanOpen = true, count = 5, call = true).pieces)
    }
}
