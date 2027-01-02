package crossy.studio.ui

import androidx.compose.ui.geometry.Rect
import crossy.ui.DeckLayout
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import crossy.ui.SlotTextSize

/**
 * Where everything stands in the open puzzle, in dp from the screen's top left. The keys are the solving room's, in the room's
 * places, so a hand that solves here finds them. The card takes the room of the clue over them, and the grid has what is left:
 * the same in every step, so that it never moves when a step is changed.
 */
data class StudioLayout(
    /** The room's own layout of this screen, for its letters. */
    val room: SolveLayout,
    val bar: Rect,
    val grid: Rect,
    /** What is in hand and what can be done with it. In a step with no keys a panel starts here and goes to the foot. */
    val card: Rect,
    val black: Rect,
    val previous: Rect,
    val direction: Rect,
    val next: Rect,
    val autofill: Rect,
) {
    companion object {
        const val BAR = 56f
        private const val GRID_TO_CARD = 8f

        /** The card: two short lines of words at the person's text size, and a row of things to press. */
        fun cardHeight(fontScale: Float): Float = WORDS * fontScale.coerceIn(1f, 1.8f) + ROW
        private const val WORDS = 36f
        const val ROW = 48f

        fun of(width: Float, height: Float, top: Float, bottom: Float, fontScale: Float): StudioLayout {
            val room = SolveLayout.make(width, height, SolveSafeArea(top + BAR, bottom), SlotTextSize.LARGE)
            val cardBottom = room.clueSlot.bottom
            val card = Rect(room.clueSlot.left, cardBottom - cardHeight(fontScale), room.clueSlot.right, cardBottom)
            val gridTop = top + BAR

            val row = room.verbRow
            val space = DeckLayout.KEY_SPACING
            val small = DeckLayout.specialKeyWidth(row.width)
            val arrow = DeckLayout.keyWidth(row.width) * ARROW
            val wide = small * AUTOFILL
            var x = row.left
            fun key(wide: Float) = Rect(x, row.top, x + wide, row.bottom).also { x += wide + space }
            val black = key(small)
            val previous = key(arrow)
            val direction = key(row.width - small - wide - arrow * 2 - space * 4)
            return StudioLayout(
                room, Rect(0f, top, width, gridTop), Rect(0f, gridTop, width, maxOf(gridTop, card.top - GRID_TO_CARD)), card,
                black, previous, direction, next = key(arrow), autofill = key(wide),
            )
        }

        private const val ARROW = 1.35f
        private const val AUTOFILL = 1.75f
    }
}
