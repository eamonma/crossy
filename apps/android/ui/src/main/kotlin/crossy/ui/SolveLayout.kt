// The solve screen's layout, Home Row (design/solve/UX.md, owner ruling 2026-12-05), twin of apps/ios
// SolveLayout.swift. One pure function of (screen size, safe area, text size) produces every band and
// every key frame, in screen dp; the views are thin readers of the result. The function takes no clue,
// no puzzle, no room state: that is how clue length can never move the board, the slot, a key, or the
// reaction key (rule L2). The text size is a setting, like the screen, never content: it sets the
// slot's height (design/solve/ACCESSIBILITY.md, A2), and the board band pays for it dp for dp.
//
// Construction runs from the bottom up: the safe area, the class's pad, the verb row, three letter rows
// on the class's pitch, the gap, the constant clue slot, the gap, and the board band reaching up to the
// toolbar's gap. Leftover height belongs to the band, and the board sits on the band's floor, so slack
// rises (L5).
//
// The class table is iOS's, unit for unit (dp for points). The one Android number is where the system
// keyboard's letters sit, which rule L1 reads: Gboard, measured on the emulator (SolveLayoutTests), puts
// its bottom letter row's centre 119 dp above the navigation bar and its space row's centre 60 dp above
// it. The pad under the verb row is set per class so the bottom letter row lands on Gboard's and the
// verb row stands in its space row, as iOS's pad puts them on the system keyboard's.

package crossy.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** The solve screen's device class, picked by width alone (design/solve/UX.md). */
enum class SolveDeviceClass {
    /** Under 380 dp. */
    COMPACT,

    /** 380 to 419 dp: most Android phones (360 is compact, 411 and 412 standard). */
    STANDARD,

    /** 420 dp and up. */
    LARGE;

    companion object {
        fun of(width: Float): SolveDeviceClass = when {
            width < 380f -> COMPACT
            width < 420f -> STANDARD
            else -> LARGE
        }
    }
}

/** The per-class constants (design/solve/UX.md, the device-class table). Every gap is 12 dp or less
 *  (L5). The clue slot's height is the one text-size-dependent value: three lines plus the class's
 *  air, the step's line on compact and standard, the clue's on large, clamped at AX1. */
data class SolveClassMetrics(
    val gapAboveBoard: Float,
    val gapBoardToClue: Float,
    /** The air the slot holds around its three lines: 10, 14, 22. */
    val clueAir: Float,
    /** 3 x line + air: 58, 62 and 76 at Large. */
    val clueHeight: Float,
    val gapClueToDeck: Float,
    val keyHeight: Float,
    /** Key height plus the vertical gap between rows. */
    val rowPitch: Float,
    /** The air under the verb row, above the safe area (Android's, from Gboard; see the header). */
    val bottomPad: Float,
) {
    companion object {
        fun of(deviceClass: SolveDeviceClass, textSize: SlotTextSize = SlotTextSize.LARGE): SolveClassMetrics {
            val scale = SlotTypeScale.of(textSize)
            fun make(gapAbove: Float, gapToClue: Float, air: Float, gapToDeck: Float, key: Float, pitch: Float, pad: Float, line: Float) =
                SolveClassMetrics(gapAbove, gapToClue, air, 3 * line + air, gapToDeck, key, pitch, pad)
            return when (deviceClass) {
                SolveDeviceClass.COMPACT -> make(4f, 8f, 10f, 8f, 44f, 50f, 47f, scale.stepLine)
                SolveDeviceClass.STANDARD -> make(4f, 6f, 14f, 8f, 50f, 57f, 37f, scale.stepLine)
                SolveDeviceClass.LARGE -> make(6f, 10f, 22f, 10f, 53f, 61f, 32f, scale.clueLine)
            }
        }
    }
}

/** The room's insets in dp: `top` is the status bar plus the room bar, `bottom` the navigation bar. */
data class SolveSafeArea(val top: Float, val bottom: Float)

/** One verb-row key (design/solve/UX.md), left to right: the reaction key at the system keyboard's
 *  emoji-key position, previous clue, the direction bar in the space bar's place, next clue, and the
 *  pencil key at the row's trailing end (D33), under backspace. */
enum class VerbKey { REACT, PREVIOUS_CLUE, DIRECTION, NEXT_CLUE, PENCIL }

data class SolveLayout(
    val screenWidth: Float,
    val screenHeight: Float,
    val safeArea: SolveSafeArea,
    val deviceClass: SolveDeviceClass,
    /** The slot's type at the layout's text size, already clamped at AX1. */
    val slotType: SlotTypeScale,
    val metrics: SolveClassMetrics,
    /** The largest rectangle the board may take: full width, from the toolbar's gap to the clue slot's
     *  gap. The board itself is [boardFrame]. */
    val boardBand: Rect,
    val clueSlot: Rect,
    /** The three letter rows, top to bottom, each the deck's full width at key height. */
    val letterRows: List<Rect>,
    val verbRow: Rect,
    val reactionKey: Rect,
    val previousKey: Rect,
    val directionBar: Rect,
    val nextKey: Rect,
    /** The pencil key (D33): the verb row's trailing end, under backspace. */
    val pencilKey: Rect,
    /** How far the full-width snap lowered the deck (and the clue slot on it): 0, or the board's
     *  shortfall of 8 dp or less. */
    val deckDrop: Float,
    /** The layout's estimate of the system keyboard's bottom letter-row centre (L1). */
    val systemBottomLetterRowEstimate: Float,
) {
    /** One horizontal band of the screen, for the tiling check (L6). */
    data class Band(val name: String, val start: Float, val end: Float)

    /** The verb row's frames in one fan state (17.1b): the reaction key, identical in both, and the
     *  row's glass pieces. */
    data class VerbRowFrames(val reactionKey: Rect, val pieces: List<Rect>)

    /** The whole deck: the letter rows through the verb row. */
    val deck: Rect get() = letterRows[0].spanning(verbRow)

    /** The open clue list (17.4): from the clue slot's foot over the whole deck to the safe area's, at the slot's
     *  width, so the board stays whole while somebody chooses a clue. */
    val clueList: Rect get() = Rect(clueSlot.left, clueSlot.bottom, clueSlot.right, max(clueSlot.bottom, screenHeight - safeArea.bottom))

    /** The letter rows alone: where a deck-less state (Watching, the abandoned notice) stands. */
    val letterDeck: Rect get() = letterRows[0].spanning(letterRows[2])

    /** The deck's entrance travel (17.1b): the instrument rises from just below the screen's bottom
     *  edge, so its first frame puts the deck's top exactly at the screen's bottom. */
    val deckRise: Float get() = screenHeight - letterRows[0].top

    /** The board's frame for a grid: as large as fits in the band, sitting on the band's floor
     *  (width-bound boards put the slack above them) and centred horizontally (height-bound boards
     *  split it into side margins), L5. A grid whose fit would put cells under the legibility floor
     *  takes the whole band and pans in it. */
    fun boardFrame(rows: Int, cols: Int, minimumCell: Float = GridCamera.legibilityFloorScale * GridModule.UNIT): Rect {
        if (rows <= 0 || cols <= 0 || boardBand.width <= 0f || boardBand.height <= 0f) return boardBand
        val cell = min(boardBand.width / cols, boardBand.height / rows)
        if (cell < minimumCell) return boardBand
        val width = cell * cols
        val height = cell * rows
        val left = boardBand.center.x - width / 2
        return Rect(left, boardBand.bottom - height, left + width, boardBand.bottom)
    }

    /** The call key (design/solve/FLARE.md F1): the pencil's frame, at the end of the reaction row,
     *  shown while the fan stands for a seated player in a live room. The pencil steps aside then. */
    val callKey: Rect get() = pencilKey

    /** The open fan's emoji keys: the span of previous, the bar, next and the pencil key (which steps
     *  aside while the fan stands, D33), split into `count` equal keys at the deck's spacing. Never the
     *  reaction key's frame and never above the verb row. With [call] the span ends [CALL_GAP] short of
     *  the call key, so the call stands apart from the emoji (F1). */
    fun fanSlots(count: Int, call: Boolean = false): List<Rect> {
        if (count <= 0) return emptyList()
        val minX = previousKey.left
        val maxX = if (call) callKey.left - CALL_GAP else verbRow.right
        val span = maxX - minX
        val spacing = DeckLayout.KEY_SPACING
        val width = (span - spacing * (count - 1)) / count
        return (0 until count).map { i ->
            val x = minX + i * (width + spacing)
            Rect(x, verbRow.top, x + width, verbRow.bottom)
        }
    }

    fun verbRowFrames(fanOpen: Boolean, count: Int, call: Boolean = false): VerbRowFrames {
        if (count <= 0) return VerbRowFrames(reactionKey, emptyList())
        val pieces = if (fanOpen) {
            fanSlots(count, call)
        } else {
            (0 until count).map { piece ->
                when (closedVerbKey(piece, count)) {
                    VerbKey.PREVIOUS_CLUE -> previousKey
                    VerbKey.NEXT_CLUE -> nextKey
                    else -> directionBar
                }
            }
        }
        return VerbRowFrames(reactionKey, pieces)
    }

    /** The fan slot under a finger (screen dp), with [FAN_HOLD_SLACK] of grace above, below and past
     *  the trailing edge; null on the reaction key, left of the span, or off the row. With [call] the
     *  grace past the last emoji is half the gap, and the call key chooses no emoji. */
    fun fanSlot(point: Offset, count: Int, call: Boolean = false): Int? {
        if (count <= 0) return null
        val slack = FAN_HOLD_SLACK
        if (point.y < verbRow.top - slack || point.y > verbRow.bottom + slack) return null
        val minX = previousKey.left
        val maxX = if (call) callKey.left - CALL_GAP / 2 else verbRow.right + slack
        if (point.x < minX - DeckLayout.KEY_SPACING || point.x > maxX) return null
        val slots = fanSlots(count, call)
        val pitch = slots[0].width + DeckLayout.KEY_SPACING
        val index = floor((point.x - minX) / pitch).toInt()
        return index.coerceIn(0, count - 1)
    }

    /** Whether a release lands on the reaction key (with a small slack): the tap fallback that stands
     *  the fan open, or closes a standing one. */
    fun isOnReactionKey(point: Offset): Boolean =
        reactionKey.inflate(REACTION_KEY_SLACK).contains(point)

    /** The screen, top to bottom, as abutting bands. */
    val bands: List<Band>
        get() {
            val top = max(0f, safeArea.top)
            val safeBottom = screenHeight - max(0f, safeArea.bottom)
            val edges = listOf(
                "status bar and toolbar" to 0f,
                "gap above the board" to top,
                "board band" to boardBand.top,
                "gap under the board" to boardBand.bottom,
                "clue slot" to clueSlot.top,
                "gap under the clue" to clueSlot.bottom,
                "deck" to letterRows[0].top,
                "pad under the deck" to verbRow.bottom,
                "safe area" to safeBottom,
            )
            return edges.mapIndexed { i, (name, start) ->
                val end = if (i + 1 < edges.size) edges[i + 1].second else screenHeight
                Band(name, min(start, end), max(start, end))
            }
        }

    companion object {
        /** How far past the verb row a held finger still counts as on the fan. */
        const val FAN_HOLD_SLACK: Float = 18f

        /** The gap that sets the call key apart from the emoji (FLARE.md F1): two of the deck's
         *  spacings, so the call never reads as a sixth reaction. */
        const val CALL_GAP: Float = 12f

        /** How far past the reaction key a release still reads as on the key. */
        const val REACTION_KEY_SLACK: Float = 10f

        /** The largest shortfall the full-width snap absorbs (design/solve/UX.md). */
        const val FULL_WIDTH_SNAP_LIMIT: Float = 8f

        /** Rule L1's tolerance: the bottom letter row within this of the system's. */
        const val HOME_ROW_TOLERANCE: Float = 10f

        /** The deck's side inset (iOS ChromeLayout.inset). */
        const val INSET: Float = 12f

        /** Gboard's bottom letter-row centre above the navigation bar, in dp: 119.2, read off the
         *  emulator (1080x2400 at 420 dpi, gesture navigation). Gboard keeps its rows' dp height across
         *  phone widths, so one number serves every class. */
        const val SYSTEM_BOTTOM_LETTER_ROW_OFFSET: Float = 119f

        fun systemBottomLetterRow(screenHeight: Float, safeBottom: Float): Float =
            screenHeight - safeBottom - SYSTEM_BOTTOM_LETTER_ROW_OFFSET

        /** The verb key a piece IS while the fan is closed: previous on the first, next on the last,
         *  the direction bar's face on the centre piece, null for the pieces riding hidden inside the
         *  bar until it divides. */
        fun closedVerbKey(piece: Int, count: Int): VerbKey? {
            if (count < 3) return if (piece == 0) VerbKey.DIRECTION else null
            if (piece == 0) return VerbKey.PREVIOUS_CLUE
            if (piece == count - 1) return VerbKey.NEXT_CLUE
            return if (piece == count / 2) VerbKey.DIRECTION else null
        }

        fun make(
            screenWidth: Float,
            screenHeight: Float,
            safeArea: SolveSafeArea,
            textSize: SlotTextSize = SlotTextSize.LARGE,
        ): SolveLayout {
            val deviceClass = SolveDeviceClass.of(screenWidth)
            val m = SolveClassMetrics.of(deviceClass, textSize)
            val deckWidth = max(0f, screenWidth - INSET * 2)
            val top = max(0f, safeArea.top)
            val bottom = max(0f, safeArea.bottom)
            val estimate = systemBottomLetterRow(screenHeight, bottom)

            // The full-width snap: a height-bound board falling 8 dp or less short of the width reads as
            // a sliver of canvas, a mistake. The deck drops by exactly the shortfall (out of the pad, the
            // clue slot riding on it) and the board runs the full width, unless that would break L1.
            val restingVerbTop = screenHeight - bottom - m.bottomPad - m.keyHeight
            val restingBand = restingVerbTop - m.rowPitch * 3 - m.gapClueToDeck - m.clueHeight -
                m.gapBoardToClue - (top + m.gapAboveBoard)
            val shortfall = screenWidth - restingBand
            val restingBottomRow = restingVerbTop - m.rowPitch + m.keyHeight / 2
            val snaps = shortfall > 0f && shortfall <= FULL_WIDTH_SNAP_LIMIT && shortfall <= m.bottomPad &&
                abs(restingBottomRow + shortfall - estimate) <= HOME_ROW_TOLERANCE
            val deckDrop = if (snaps) shortfall else 0f

            val verbTop = restingVerbTop + deckDrop
            val verbRow = Rect(INSET, verbTop, INSET + deckWidth, verbTop + m.keyHeight)
            val letterRows = (0 until 3).map { row ->
                val y = verbTop - m.rowPitch * (3 - row)
                Rect(INSET, y, INSET + deckWidth, y + m.keyHeight)
            }
            val clueBottom = letterRows[0].top - m.gapClueToDeck
            val clueSlot = Rect(INSET, clueBottom - m.clueHeight, INSET + deckWidth, clueBottom)
            val bandTop = top + m.gapAboveBoard
            val bandBottom = max(bandTop, clueSlot.top - m.gapBoardToClue)
            val boardBand = Rect(0f, bandTop, screenWidth, bandBottom)

            // The verb row: the reaction key as wide as REBUS, previous and next 1.7 of it, the bar
            // between, the pencil key as wide as backspace at the trailing end (D33).
            val spacing = DeckLayout.KEY_SPACING
            fun key(x: Float, w: Float) = Rect(x, verbTop, x + w, verbTop + m.keyHeight)
            val reactionKey = key(INSET, DeckLayout.verbKeyWidth(deckWidth))
            val previousKey = key(reactionKey.right + spacing, DeckLayout.verbArrowWidth(deckWidth))
            val directionBar = key(previousKey.right + spacing, DeckLayout.directionBarWidth(deckWidth))
            val nextKey = key(directionBar.right + spacing, DeckLayout.verbArrowWidth(deckWidth))
            val pencilKey = key(nextKey.right + spacing, DeckLayout.pencilKeyWidth(deckWidth))

            return SolveLayout(
                screenWidth = screenWidth,
                screenHeight = screenHeight,
                safeArea = safeArea,
                deviceClass = deviceClass,
                slotType = SlotTypeScale.of(textSize),
                metrics = m,
                boardBand = boardBand,
                clueSlot = clueSlot,
                letterRows = letterRows,
                verbRow = verbRow,
                reactionKey = reactionKey,
                previousKey = previousKey,
                directionBar = directionBar,
                nextKey = nextKey,
                pencilKey = pencilKey,
                deckDrop = deckDrop,
                systemBottomLetterRowEstimate = estimate,
            )
        }
    }
}

/** The smallest rectangle holding both (CGRect.union). */
internal fun Rect.spanning(other: Rect): Rect =
    Rect(min(left, other.left), min(top, other.top), max(right, other.right), max(bottom, other.bottom))

/** Key deck geometry (ID-4; design/solve/UX.md), twin of apps/ios DeckLayout. Pure math so the layout
 *  is testable without a view: spacing 6, specials at one and a half letter units, the rebus key
 *  opposite backspace, and the verb row's proportions (owner, 2026-12-06). */
object DeckLayout {
    /** The three letter rows, QWERTY order. */
    val LETTER_ROWS: List<String> = listOf("QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM")

    /** The verb row, left to right. */
    val VERB_KEYS: List<VerbKey> = listOf(VerbKey.REACT, VerbKey.PREVIOUS_CLUE, VerbKey.DIRECTION, VerbKey.NEXT_CLUE, VerbKey.PENCIL)

    const val KEY_SPACING: Float = 6f
    const val KEY_CORNER_RADIUS: Float = 10f

    /** Special keys (rebus, backspace) span one and a half letter units plus half a spacing. */
    const val SPECIAL_KEY_RATIO: Float = 1.5f

    /** Previous and next clue, as a multiple of the reaction key's width (owner, 2026-12-06: "make the
     *  left and right arrows wider, and shrink the space bar"). */
    const val VERB_ARROW_RATIO: Float = 1.7f

    /** The letter unit: ten keys and nine gaps fill the deck width exactly. */
    fun keyWidth(deckWidth: Float): Float = (deckWidth - KEY_SPACING * 9) / 10

    fun specialKeyWidth(deckWidth: Float): Float = keyWidth(deckWidth) * SPECIAL_KEY_RATIO + KEY_SPACING * 0.5f

    /** The reaction key: the specials' width, so it stacks under REBUS. */
    fun verbKeyWidth(deckWidth: Float): Float = specialKeyWidth(deckWidth)

    fun verbArrowWidth(deckWidth: Float): Float = verbKeyWidth(deckWidth) * VERB_ARROW_RATIO

    /** The pencil key: the specials' width, so it stacks under backspace (D33). */
    fun pencilKeyWidth(deckWidth: Float): Float = specialKeyWidth(deckWidth)

    /** The direction bar takes what the other verb keys and their gaps leave. */
    fun directionBarWidth(deckWidth: Float): Float = max(
        0f,
        deckWidth - verbKeyWidth(deckWidth) - verbArrowWidth(deckWidth) * 2 - pencilKeyWidth(deckWidth) - KEY_SPACING * 4,
    )

    /** Three letter rows and the verb row on the class's pitch. */
    fun deckHeight(metrics: SolveClassMetrics): Float = metrics.rowPitch * 3 + metrics.keyHeight

    /** The keys of one row, specials included (row 2 is rebus + ZXCVBNM + backspace). */
    fun keys(row: Int): List<DeckKey> {
        val letters = LETTER_ROWS[row].map { DeckKey.Letter(it) }
        if (row != LETTER_ROWS.size - 1) return letters
        return listOf(DeckKey.Rebus) + letters + DeckKey.Backspace
    }

    /** The occupied width of one row, for the centring the view applies to the middle row. */
    fun rowWidth(row: Int, deckWidth: Float): Float {
        val keys = keys(row)
        val widths = keys.sumOf { key ->
            when (key) {
                is DeckKey.Letter -> keyWidth(deckWidth).toDouble()
                DeckKey.Backspace, DeckKey.Rebus -> specialKeyWidth(deckWidth).toDouble()
            }
        }
        return widths.toFloat() + KEY_SPACING * (keys.size - 1)
    }
}
