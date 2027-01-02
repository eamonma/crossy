package crossy.studio.ui

import androidx.compose.ui.geometry.Rect
import crossy.ui.DeckLayout
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.SlotTextSize
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import kotlin.math.max
import kotlin.math.min

/** What the system covers, in dp from each side. */
data class ScreenInsets(val left: Float = 0f, val top: Float = 0f, val right: Float = 0f, val bottom: Float = 0f)

/**
 * Where everything stands in the open puzzle, in dp from the screen's top left. There are three ways to stand:
 *
 * - **A phone.** The keys are the solving room's, in the room's places, so a hand that solves here finds them. The card takes
 *   the room of the clue over them, and the grid has what is left.
 * - **Wide**, such as a phone on its side or unfolded: the grid, and beside it what the step is worked on with.
 * - **Short and narrow**, such as half of a screen: as on a phone, with lower keys, and the grid moves to what is at hand.
 *
 * The grid has one place in every step, so that it never moves when a step is changed.
 */
data class StudioLayout(
    val bar: Rect,
    /** Under the bar, one line that says the account does not have the puzzle. Of no height when it does. */
    val sign: Rect,
    val grid: Rect,
    /** What is in hand and what can be done with it. */
    val card: Rect,
    /** How high the second of its two rows is, which is for things to press. */
    val cardRow: Float,
    /** In a step with no keys, what takes the place of the card and the keys. */
    val panel: Rect,
    val letters: Rect,
    val keyHeight: Float,
    /** A key and the space under it. */
    val rowPitch: Float,
    val black: Rect,
    val previous: Rect,
    val direction: Rect,
    val next: Rect,
    val autofill: Rect,
    /** The panel is beside the grid and not under it. */
    val isBeside: Boolean,
) {
    /** Where every word that fits is listed: over the card in a pane that has the height, and then always. Else where the keys are. */
    val wordsAreBeside: Boolean get() = isBeside && card.top - panel.top >= WORDS_LEAST
    val words: Rect
        get() = if (wordsAreBeside) Rect(panel.left, panel.top, panel.right, card.top - GAP) else Rect(panel.left, card.bottom + GAP, panel.right, panel.bottom)

    /** Beside a panel, a grid that is lower than its pane starts where the panel does. Under it there is only air. */
    fun gridAtTheTop(rows: Int, cols: Int): StudioLayout =
        if (!isBeside) this else copy(grid = grid.copy(bottom = min(grid.bottom, grid.top + grid.width * rows / cols)))

    /** The grid makes room for the line. With no bar there is none either: everything is for what is being written. */
    fun withSign(fontScale: Float): StudioLayout {
        if (bar.height <= 0) return this
        val line = Rect(bar.left, bar.bottom, if (isBeside) grid.right else bar.right, bar.bottom + SIGN * fontScale.coerceIn(1f, LARGEST_SIGN) + SIGN_SPACE)
        return copy(sign = line, grid = grid.copy(top = line.bottom))
    }

    /** Over a keyboard on a low screen the bar gives its place to what is being written, and is back once that is done. */
    fun overKeyboard(isLow: Boolean): StudioLayout =
        if (!isLow) this else copy(bar = bar.copy(bottom = bar.top), grid = grid.copy(top = bar.top), panel = panel.copy(top = if (isBeside) bar.top else panel.top))

    companion object {
        /** The card's row of things to press, or of a sentence in two lines. */
        private const val ROW = 42f
        private const val ROW_OF_WORDS = 36f

        /** Two short lines of words over it, at the person's text size. */
        private const val WORDS = 40f
        private const val LOW_WORDS = 24f
        private const val LARGEST_WORDS = 1.8f

        /** A line of the sign, and what is over and under that. Its words have to fit one line of a small phone. */
        private const val SIGN = 16f
        private const val SIGN_SPACE = 8f
        const val LARGEST_SIGN = 1.4f

        private const val BAR = 56f
        private const val LOW_BAR = 48f

        /** A window lower than this has no height to give away. */
        private const val LOW = 480f

        /** Under this there is no room for two things beside each other. */
        private const val WIDE = 600f
        private const val PANE_LEAST = 320f
        private const val PANE_MOST = 440f
        private const val PANE_SHARE = 0.46f

        /** Three words and the head over them. */
        private const val WORDS_LEAST = 210f

        private const val EDGE = 12f
        private const val GAP = 8f
        private const val KEY_PITCH_LEAST = 39f
        private const val KEY_PITCH_MOST = 57f
        private const val KEY_SPACE = 5f
        private const val ROWS = 4

        fun isLow(height: Float): Boolean = height < LOW

        fun of(width: Float, height: Float, insets: ScreenInsets, fontScale: Float): StudioLayout {
            val text = fontScale.coerceIn(1f, LARGEST_WORDS)
            val isLow = isLow(height)
            val barHeight = if (isLow) LOW_BAR else BAR
            val bar = Rect(insets.left, insets.top, width - insets.right, insets.top + barHeight)
            val foot = height - insets.bottom
            if (bar.width >= WIDE) return beside(bar, foot, text, isLow)
            val room = SolveLayout.make(width, height, SolveSafeArea(insets.top + barHeight, insets.bottom), SlotTextSize.LARGE)
            val keys = Keys(room.letterDeck, room.metrics.keyHeight, room.metrics.rowPitch)
            val card = Rect(room.clueSlot.left, room.clueSlot.bottom - (WORDS * text + row(text)), room.clueSlot.right, room.clueSlot.bottom)
            val grid = Rect(bar.left, bar.bottom, bar.right, card.top - GAP)
            // Lower keys, before the grid is a strip.
            if (!isLow && grid.height >= GRID_ROWS * GridCamera.legibilityFloorScale * GridModule.UNIT) return under(bar, grid, card, row(text), keys, foot)
            return low(bar, foot, if (isLow) 1f else text)
        }

        private const val GRID_ROWS = 5

        private fun row(text: Float) = max(ROW, ROW_OF_WORDS * text)

        private fun under(bar: Rect, grid: Rect, card: Rect, cardRow: Float, keys: Keys, foot: Float) =
            placed(bar, grid, card, cardRow, panel = Rect(bar.left, grid.bottom, bar.right, foot), keys, isBeside = false)

        private fun low(bar: Rect, foot: Float, text: Float): StudioLayout {
            val keys = Keys.standingOn(foot - GAP, bar.left + EDGE, bar.right - EDGE, KEY_PITCH_LEAST)
            val card = Rect(keys.letters.left, keys.letters.top - GAP - (LOW_WORDS * text + ROW), keys.letters.right, keys.letters.top - GAP)
            return under(bar, Rect(bar.left, bar.bottom, bar.right, card.top - GAP), card, ROW, keys, foot)
        }

        private fun beside(bar: Rect, foot: Float, text: Float, isLow: Boolean): StudioLayout {
            val pane = (bar.width * PANE_SHARE).coerceIn(PANE_LEAST, PANE_MOST)
            val panel = Rect(bar.right - pane, bar.bottom, bar.right, foot)
            val cardRow = if (isLow) ROW else row(text)
            val cardHeight = cardRow + if (isLow) LOW_WORDS * min(text, 1.2f) else WORDS * text
            val pitch = ((panel.height - cardHeight - GAP * 3) / ROWS).coerceIn(KEY_PITCH_LEAST, KEY_PITCH_MOST)
            val keys = Keys.standingOn(foot - GAP, panel.left + GAP, panel.right - EDGE, pitch)
            val card = Rect(keys.letters.left, keys.letters.top - GAP - cardHeight, keys.letters.right, keys.letters.top - GAP)
            val grid = Rect(bar.left + GAP, bar.bottom, panel.left, foot - GAP)
            return placed(bar, grid, card, cardRow, panel, keys, isBeside = true)
        }

        private const val ARROW = 1.35f
        private const val AUTOFILL = 1.75f

        /** Under the letters: what a maker does and a solver does not. */
        private fun placed(bar: Rect, grid: Rect, card: Rect, cardRow: Float, panel: Rect, keys: Keys, isBeside: Boolean): StudioLayout {
            val (letters, keyHeight, pitch) = keys
            val space = DeckLayout.KEY_SPACING
            val small = DeckLayout.specialKeyWidth(letters.width)
            val arrow = DeckLayout.keyWidth(letters.width) * ARROW
            val wide = small * AUTOFILL
            val top = letters.top + pitch * (ROWS - 1)
            var x = letters.left
            fun key(wide: Float) = Rect(x, top, x + wide, top + keyHeight).also { x += wide + space }
            return StudioLayout(
                bar, sign = Rect(bar.left, bar.bottom, bar.right, bar.bottom), grid, card, cardRow, panel, letters, keyHeight, pitch, black = key(small), previous = key(arrow),
                direction = key(letters.width - small - wide - arrow * 2 - space * 4), next = key(arrow), autofill = key(wide), isBeside,
            )
        }

        private data class Keys(val letters: Rect, val height: Float, val pitch: Float) {
            companion object {
                fun standingOn(foot: Float, left: Float, right: Float, pitch: Float): Keys {
                    val height = pitch - KEY_SPACE
                    val top = foot - pitch * (ROWS - 1) - height
                    return Keys(Rect(left, top, right, top + pitch * (ROWS - 2) + height), height, pitch)
                }
            }
        }
    }
}
