// The clue slot's type (design/solve/UX.md, the clue slot), twin of apps/ios ClueSlotTypeTests: the
// slot's frame is constant, so a long clue changes the TYPE, never the frame. Large phones hold three
// lines at the clue size and never step; compact and standard show two lines at the clue size and
// step once to the step size, three lines; past that the tail fades. The text size moves only the two
// sizes (design/solve/ACCESSIBILITY.md, A1), clamped at AX1.
package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ClueSlotTypeTests {
    private val large = SlotTypeScale.of(SlotTextSize.LARGE)

    @Test
    fun `large phones hold three lines at 15 and never step`() {
        for (lines in 1..3) {
            assertEquals(ClueSlotType.Step(15f, 3, false), ClueSlotType.step(SolveDeviceClass.LARGE, large, lines, 1))
        }
        assertEquals(ClueSlotType.Step(15f, 3, true), ClueSlotType.step(SolveDeviceClass.LARGE, large, 4, 3))
    }

    @Test
    fun `compact and standard show two lines at 15 when the clue fits`() {
        for (c in listOf(SolveDeviceClass.COMPACT, SolveDeviceClass.STANDARD)) {
            for (lines in 1..2) assertEquals(ClueSlotType.Step(15f, 2, false), ClueSlotType.step(c, large, lines, 1))
        }
    }

    @Test
    fun `compact and standard step once to 13, three lines, for a longer clue`() {
        for (c in listOf(SolveDeviceClass.COMPACT, SolveDeviceClass.STANDARD)) {
            assertEquals(ClueSlotType.Step(13f, 3, false), ClueSlotType.step(c, large, 3, 3))
            assertEquals(ClueSlotType.Step(13f, 3, true), ClueSlotType.step(c, large, 5, 4))
        }
    }

    @Test
    fun `the step follows the text size, A1`() {
        val xxxL = SlotTypeScale.of(SlotTextSize.XXX_LARGE)
        assertEquals(ClueSlotType.Step(21f, 3, false), ClueSlotType.step(SolveDeviceClass.LARGE, xxxL, 2, 2))
        assertEquals(ClueSlotType.Step(21f, 2, false), ClueSlotType.step(SolveDeviceClass.STANDARD, xxxL, 2, 2))
        assertEquals(ClueSlotType.Step(19f, 3, true), ClueSlotType.step(SolveDeviceClass.COMPACT, xxxL, 3, 4))
    }

    @Test
    fun `the slot's type clamps at AX1, A1`() {
        val ax5 = SlotTypeScale.of(SlotTextSize.ACCESSIBILITY_5)
        assertEquals(25f, ClueSlotType.step(SolveDeviceClass.LARGE, ax5, 1, 1).fontSize)
        assertEquals(23f, ClueSlotType.step(SolveDeviceClass.COMPACT, ax5, 3, 3).fontSize)
    }

    @Test
    fun `where the sizes meet, the third line comes with no type change, A1`() {
        val xS = SlotTypeScale.of(SlotTextSize.X_SMALL)
        val step = ClueSlotType.step(SolveDeviceClass.COMPACT, xS, 3, 3)
        assertEquals(ClueSlotType.Step(12f, 3, false), step)
        assertEquals(3, ClueSlotType.shownLines(step, xS, 3, 3))
    }

    @Test
    fun `the shown lines are the measured count at the step, capped by its limit`() {
        assertEquals(1, ClueSlotType.shownLines(ClueSlotType.Step(15f, 2, false), large, 1, 1))
        assertEquals(2, ClueSlotType.shownLines(ClueSlotType.Step(15f, 2, false), large, 2, 2))
        assertEquals(3, ClueSlotType.shownLines(ClueSlotType.Step(13f, 3, true), large, 5, 4))
    }

    @Test
    fun `the top inset centres the shown lines in the constant slot`() {
        assertEquals(22f, ClueSlotType.topInset(62f, 18f, 1))
        assertEquals(13f, ClueSlotType.topInset(62f, 18f, 2))
        assertEquals(5f, ClueSlotType.topInset(58f, 16f, 3))
        assertEquals(0f, ClueSlotType.topInset(20f, 18f, 3))
    }

    /** The slot while it is the list's header (17.4). */
    @Test
    fun `the header shows the clue in full up to four lines, and fades only past four at the step`() {
        val scale = SlotTypeScale.of(SlotTextSize.LARGE)
        assertEquals(ClueSlotType.Step(15f, 4, overflows = false), ClueSlotType.openStep(scale, 4, 3))
        assertEquals(ClueSlotType.Step(13f, 4, overflows = false), ClueSlotType.openStep(scale, 5, 4))
        assertEquals(ClueSlotType.Step(13f, 4, overflows = true), ClueSlotType.openStep(scale, 6, 5))
    }

    @Test
    fun `the header grows only where the clue needs more than the slot`() {
        assertEquals(62f, ClueSlotType.openHeight(62f, 18f, 2))
        assertEquals(18f * 4 + ClueSlotType.OPEN_PADDING * 2, ClueSlotType.openHeight(62f, 18f, 4))
    }

    /** The system font scale maps onto the twelve sizes by the clue's own ratio: the largest size
     *  whose clue is no bigger than 15 dp at that scale. */
    @Test
    fun `the font scale picks the text size, A1`() {
        assertEquals(SlotTextSize.LARGE, SlotTextSize.fromFontScale(1f))
        assertEquals(SlotTextSize.X_SMALL, SlotTextSize.fromFontScale(0.85f))
        assertEquals(SlotTextSize.X_LARGE, SlotTextSize.fromFontScale(1.15f))
        assertEquals(SlotTextSize.XX_LARGE, SlotTextSize.fromFontScale(1.3f))
        assertEquals(SlotTextSize.XXX_LARGE, SlotTextSize.fromFontScale(1.5f))
        assertEquals(SlotTextSize.ACCESSIBILITY_1, SlotTextSize.fromFontScale(1.8f))
        assertEquals(SlotTextSize.ACCESSIBILITY_2, SlotTextSize.fromFontScale(2f))
        // Past the clamp the slot's type is AX1's.
        assertEquals(SlotTypeScale.of(SlotTextSize.ACCESSIBILITY_1), SlotTypeScale.of(SlotTextSize.fromFontScale(2f)))
    }

    @Test
    fun `the slot's height is three lines plus the class's air`() {
        assertEquals(58f, SolveClassMetrics.of(SolveDeviceClass.COMPACT, SlotTextSize.LARGE).clueHeight)
        assertEquals(62f, SolveClassMetrics.of(SolveDeviceClass.STANDARD, SlotTextSize.LARGE).clueHeight)
        assertEquals(76f, SolveClassMetrics.of(SolveDeviceClass.LARGE, SlotTextSize.LARGE).clueHeight)
        assertEquals(3 * 28f + 14f, SolveClassMetrics.of(SolveDeviceClass.STANDARD, SlotTextSize.ACCESSIBILITY_3).clueHeight)
    }
}
