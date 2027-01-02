// The clue slot's type (design/solve/UX.md, Home Row), twin of apps/ios ClueSlotType.swift and
// SlotTypeScale.swift. The slot's frame is constant per device class and text size, so a long clue
// changes the TYPE, never the frame. Large phones hold three lines at the clue size and never step;
// compact and standard phones show two lines at the clue size and step once to the step size, three
// lines, for a longer clue; past that the tail fades. The step is chosen from real line counts at the
// slot's text width (Compose's text measurer, in ClueSlot), never from character counts; this file is
// the pure choice over those counts.
//
// The sizes follow the system font scale through the twelve text sizes iOS publishes, clamped at AX1
// (design/solve/ACCESSIBILITY.md, A1), so the layout function stays pure: it takes the size as data.
// The numbers are dp, drawn at those dp whatever the font scale (the scale has already chosen them).

package crossy.ui

import kotlin.math.max
import kotlin.math.min

/** The twelve text sizes, smallest first. The setting, never content. */
enum class SlotTextSize {
    X_SMALL, SMALL, MEDIUM, LARGE, X_LARGE, XX_LARGE, XXX_LARGE,
    ACCESSIBILITY_1, ACCESSIBILITY_2, ACCESSIBILITY_3, ACCESSIBILITY_4, ACCESSIBILITY_5;

    companion object {
        /** The size for Android's font scale: the largest whose clue is no bigger than the default
         *  clue at that scale (15 dp times the scale). 1.0 is LARGE, the default. */
        fun fromFontScale(fontScale: Float): SlotTextSize {
            val want = SlotTypeScale.published(LARGE).clue * fontScale + 0.001f
            return entries.lastOrNull { SlotTypeScale.published(it).clue <= want } ?: X_SMALL
        }
    }
}

/** The slot's type at a text size, clamped at [CLAMP]. */
data class SlotTypeScale(
    /** The clue at rest. */
    val clue: Float,
    /** The clue's one step down on compact and standard phones. */
    val step: Float,
    /** The run-in tag, `16A`. */
    val tag: Float,
    /** One line at the clue size and at the step size. */
    val clueLine: Float,
    val stepLine: Float,
) {
    /** Air between the label column and the clue's first glyph: 7 at Large, growing with the tag. */
    val labelGap: Float get() = Math.round(7 * tag / 12).toFloat()

    companion object {
        /** Where the in-place slot stops growing: the first accessibility size. */
        val CLAMP: SlotTextSize = SlotTextSize.ACCESSIBILITY_1

        fun of(size: SlotTextSize): SlotTypeScale = published(minOf(size, CLAMP))

        /** iOS's published scale, unclamped: the clue on Subheadline, its step on Footnote, the tag on
         *  Caption 1. Line heights are the slot's own (the views set them). */
        fun published(size: SlotTextSize): SlotTypeScale {
            val i = size.ordinal
            val clue = floatArrayOf(12f, 13f, 14f, 15f, 17f, 19f, 21f, 25f, 30f, 36f, 42f, 49f)
            val step = floatArrayOf(12f, 12f, 12f, 13f, 15f, 17f, 19f, 23f, 27f, 33f, 38f, 44f)
            val tag = floatArrayOf(11f, 11f, 11f, 12f, 14f, 16f, 18f, 22f, 26f, 32f, 37f, 43f)
            val clueLine = floatArrayOf(15f, 16f, 17f, 18f, 21f, 23f, 25f, 30f, 36f, 43f, 50f, 58f)
            val stepLine = floatArrayOf(15f, 15f, 15f, 16f, 18f, 21f, 23f, 28f, 32f, 39f, 45f, 52f)
            return SlotTypeScale(clue[i], step[i], tag[i], clueLine[i], stepLine[i])
        }
    }
}

object ClueSlotType {
    data class Step(
        val fontSize: Float,
        val lineLimit: Int,
        /** The clue does not fit even at this step: its last line fades at the tail. */
        val overflows: Boolean,
    )

    /** The step for a clue, from its measured line counts at the scale's clue and step sizes (both at
     *  the slot's text width and run-in indent). */
    fun step(deviceClass: SolveDeviceClass, scale: SlotTypeScale, linesAtRegular: Int, linesAtSmall: Int): Step =
        when (deviceClass) {
            SolveDeviceClass.LARGE -> Step(scale.clue, 3, linesAtRegular > 3)
            SolveDeviceClass.COMPACT, SolveDeviceClass.STANDARD ->
                if (linesAtRegular <= 2) Step(scale.clue, 2, false)
                else Step(scale.step, 3, linesAtSmall > 3)
        }

    /** The lines the slot may take while it is the list's header. */
    private const val OPEN_LINES = 4

    /** The air over and under the header's lines. */
    const val OPEN_PADDING: Float = 12f

    /** The step of a clue shown in full, as the list's header: up to four lines at the clue size, then four at
     *  the step size, and only past those does the tail fade. The same on every device class, since the header may
     *  grow where the slot may not. */
    fun openStep(scale: SlotTypeScale, linesAtRegular: Int, linesAtSmall: Int): Step =
        if (linesAtRegular <= OPEN_LINES) Step(scale.clue, OPEN_LINES, false)
        else Step(scale.step, OPEN_LINES, linesAtSmall > OPEN_LINES)

    /** The header's height: the slot's own while the clue fits it. It grows downward alone. */
    fun openHeight(slotHeight: Float, lineHeight: Float, lines: Int): Float =
        max(slotHeight, lineHeight * max(1, lines) + OPEN_PADDING * 2)

    /** The lines the slot shows for a clue at its step: the measured count at the step's size, capped
     *  by the step's limit. */
    fun shownLines(step: Step, scale: SlotTypeScale, linesAtRegular: Int, linesAtSmall: Int): Int {
        val measured = if (step.fontSize == scale.clue) linesAtRegular else linesAtSmall
        return max(1, min(measured, step.lineLimit))
    }

    /** The line height the slot lays a step's lines on. */
    fun lineHeight(step: Step, scale: SlotTypeScale): Float =
        if (step.fontSize == scale.clue) scale.clueLine else scale.stepLine

    /** The text block's top inset: the shown lines centred in the slot's constant height. */
    fun topInset(slotHeight: Float, lineHeight: Float, lines: Int): Float =
        max(0f, (slotHeight - lineHeight * max(1, lines)) / 2)

    /** The slot's side air: the text column is the slot's width less this twice. */
    const val HORIZONTAL_PADDING: Float = 16f

    /** The tag's tracking (DESIGN.md §6), in em: a touch, like iOS's 0.8 pt at 12. */
    const val LABEL_TRACKING_EM: Float = 0.066f
}
