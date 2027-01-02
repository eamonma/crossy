// The Home Row layout contract (design/solve/UX.md, owner ruling 2026-12-05), on Android. One pure
// function of (screen size, safe area, text size) produces every band of the solve screen; these
// tests pin the rules the iOS SolveLayoutTests pin, L1 (hands know the keys), L2 (clue length moves
// nothing), L4 (chrome never covers its subject), L5 (slack rises) and L6 (truth by construction),
// over Android phones in dp. The class table, the verb row and the fan's slots are iOS's numbers
// unit for unit (dp for points); the one Android number is the system keyboard's bottom letter row,
// read off Gboard on the emulator.
package crossy.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

class SolveLayoutTests {
    /** One phone the rules are checked on, in dp. `top` is the status bar plus the room bar; `bottom`
     *  the navigation bar's inset (24 dp under gesture navigation). `systemBottomLetterRow` is Gboard's
     *  bottom letter-row centre from the top; `measured` says whether it was read off a screenshot. */
    private data class Device(
        val name: String,
        val width: Float,
        val height: Float,
        val top: Float,
        val bottom: Float,
        val systemBottomLetterRow: Float,
        val measured: Boolean,
    )

    private val devices = listOf(
        // Derived: Gboard's rows keep their dp height across phone widths, so its bottom letter row
        // sits 119 dp above the navigation bar as on the measured phone.
        Device("360x800", 360f, 800f, top = 88f, bottom = 24f, systemBottomLetterRow = 800f - 24f - 119f, measured = false),
        // Derived, as above.
        Device("384x854", 384f, 854f, top = 100f, bottom = 24f, systemBottomLetterRow = 854f - 24f - 119f, measured = false),
        // Measured (Android 16, Gboard, 1080x2400 at 420 dpi, gesture navigation): letter rows at
        // 1715, 1869 and 2024 px, the space row at 2180; 2024 px is 771.0 dp, 119.2 dp above the
        // 24 dp navigation bar. 2400 px is 914.3 dp.
        Device("412x914", 412f, 914.3f, top = 116f, bottom = 24f, systemBottomLetterRow = 771f, measured = true),
        // Derived, as above.
        Device("448x998", 448f, 998f, top = 116f, bottom = 24f, systemBottomLetterRow = 998f - 24f - 119f, measured = false),
    )

    private fun layout(d: Device) = SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom))

    private fun board(l: SolveLayout, rows: Int = 15, cols: Int = 15) = l.boardFrame(rows, cols)

    // MARK: The device class

    @Test
    fun `the device class is picked by width alone`() {
        assertEquals(SolveDeviceClass.COMPACT, SolveDeviceClass.of(320f))
        assertEquals(SolveDeviceClass.COMPACT, SolveDeviceClass.of(379.9f))
        assertEquals(SolveDeviceClass.STANDARD, SolveDeviceClass.of(380f))
        assertEquals(SolveDeviceClass.STANDARD, SolveDeviceClass.of(419.9f))
        assertEquals(SolveDeviceClass.LARGE, SolveDeviceClass.of(420f))
        assertEquals(SolveDeviceClass.LARGE, SolveDeviceClass.of(448f))
    }

    @Test
    fun `the class constants are iOS's, key heights and pitches included`() {
        val compact = SolveClassMetrics.of(SolveDeviceClass.COMPACT)
        val standard = SolveClassMetrics.of(SolveDeviceClass.STANDARD)
        val large = SolveClassMetrics.of(SolveDeviceClass.LARGE)
        assertEquals(listOf(4f, 8f, 58f, 8f, 44f, 50f), listOf(compact.gapAboveBoard, compact.gapBoardToClue, compact.clueHeight, compact.gapClueToDeck, compact.keyHeight, compact.rowPitch))
        assertEquals(listOf(4f, 6f, 62f, 8f, 50f, 57f), listOf(standard.gapAboveBoard, standard.gapBoardToClue, standard.clueHeight, standard.gapClueToDeck, standard.keyHeight, standard.rowPitch))
        assertEquals(listOf(6f, 10f, 76f, 10f, 53f, 61f), listOf(large.gapAboveBoard, large.gapBoardToClue, large.clueHeight, large.gapClueToDeck, large.keyHeight, large.rowPitch))
    }

    // MARK: The measured phone, exact

    /** A 412x915 phone, the emulator's class: a width-bound board (the band is taller than the screen
     *  is wide), so the slack rises above it and the board runs the full width. */
    @Test
    fun `a standard phone's bands, exact`() {
        val l = SolveLayout.make(412f, 915f, SolveSafeArea(top = 116f, bottom = 24f))
        assertEquals(SolveDeviceClass.STANDARD, l.deviceClass)
        assertEquals(0f, l.deckDrop)
        // Bottom up from 891: pad 37, verb row 50, three rows on a 57 pitch, gap 8, slot 62, gap 6.
        assertRect(l.verbRow, 12f, 804f, 388f, 50f, "verb row")
        assertRect(l.letterRows[2], 12f, 747f, 388f, 50f, "letter row 3")
        assertRect(l.letterRows[1], 12f, 690f, 388f, 50f, "letter row 2")
        assertRect(l.letterRows[0], 12f, 633f, 388f, 50f, "letter row 1")
        assertRect(l.clueSlot, 12f, 563f, 388f, 62f, "clue slot")
        assertRect(l.boardBand, 0f, 120f, 412f, 437f, "board band")
        assertRect(board(l), 0f, 145f, 412f, 412f, "board")
    }

    // MARK: The clue list over the keys (17.4)

    @Test
    fun `the clue list hangs from the slot over the whole deck, and never over the board, L4`() {
        for (d in devices) {
            val l = layout(d)
            assertEquals(l.clueSlot.bottom, l.clueList.top, d.name)
            assertEquals(l.clueSlot.left to l.clueSlot.right, l.clueList.left to l.clueList.right, d.name)
            assertEquals(d.height - d.bottom, l.clueList.bottom, d.name)
            for (part in listOf(l.deck, l.verbRow, l.reactionKey)) assertEquals(part, l.clueList.intersect(part), d.name)
            for (size in listOf(5, 15, 21, 25)) assertFalse(l.clueList.overlaps(board(l, size, size)), "${d.name} $size")
        }
    }

    // MARK: L1: hands know the keys

    @Test
    fun `the bottom letter row sits within 10 dp of the system keyboard's, L1`() {
        for (d in devices) {
            val l = layout(d)
            val distance = abs(l.letterRows[2].center.y - d.systemBottomLetterRow)
            assertTrue(distance <= 10f, "${d.name} (${if (d.measured) "measured" else "derived"}): $distance")
        }
    }

    @Test
    fun `the layout's own keyboard estimate agrees with the references, L1`() {
        for (d in devices) {
            assertEquals(d.systemBottomLetterRow, layout(d).systemBottomLetterRowEstimate, 0.5f, d.name)
        }
    }

    /** The verb row stands where Gboard's space row does (its centre 60 dp above the navigation bar on
     *  the measured phone), as iOS's stands in the space bar's place. */
    @Test
    fun `the verb row sits in the system keyboard's space row, L1`() {
        val l = layout(devices[2])
        assertEquals(914.3f - 24f - 60f, l.verbRow.center.y, 10f)
    }

    // MARK: L2: clue length moves nothing

    @Test
    fun `frames are a function of screen, safe area and text size only, L2`() {
        for (d in devices) {
            assertEquals(layout(d), layout(d), d.name)
            for (size in SlotTextSize.entries) {
                val a = SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom), size)
                val b = SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom), size)
                assertEquals(a, b, "${d.name} $size")
            }
        }
    }

    /** The text size sets the slot's height alone, and the board band pays for it; no key moves. */
    @Test
    fun `a larger text size grows the slot and takes it from the band, never a key, L2`() {
        val d = devices[2]
        val base = SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom), SlotTextSize.LARGE)
        val big = SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom), SlotTextSize.ACCESSIBILITY_1)
        assertEquals(base.letterRows, big.letterRows)
        assertEquals(base.verbRow, big.verbRow)
        assertEquals(base.reactionKey, big.reactionKey)
        assertTrue(big.clueSlot.height > base.clueSlot.height)
        assertEquals(base.clueSlot.bottom, big.clueSlot.bottom)
        assertEquals(big.clueSlot.height - base.clueSlot.height, base.boardBand.height - big.boardBand.height, 0.001f)
        // Past the clamp nothing grows further.
        assertEquals(big, SolveLayout.make(d.width, d.height, SolveSafeArea(d.top, d.bottom), SlotTextSize.ACCESSIBILITY_5))
    }

    // MARK: L4: chrome never covers its subject

    @Test
    fun `no chrome frame intersects the board, L4`() {
        for (d in devices) {
            val l = layout(d)
            for ((rows, cols) in listOf(5 to 5, 15 to 15, 21 to 21, 15 to 16)) {
                val b = l.boardFrame(rows, cols)
                assertTrue(b.top >= d.top, d.name)
                val chrome = listOf(l.clueSlot, l.verbRow, l.reactionKey, l.previousKey, l.directionBar, l.nextKey, l.pencilKey) + l.letterRows
                for (frame in chrome) {
                    assertFalse(b.overlaps(frame), "${d.name} ${rows}x$cols $frame")
                }
            }
        }
    }

    // MARK: L5: slack rises

    @Test
    fun `gaps are constants of 12 dp or less and the board sits on its band's floor, L5`() {
        for (d in devices) {
            val l = layout(d)
            val boardToClue = l.clueSlot.top - l.boardBand.bottom
            val clueToDeck = l.letterRows[0].top - l.clueSlot.bottom
            assertTrue(boardToClue in 0.001f..12f, d.name)
            assertTrue(clueToDeck in 0.001f..12f, d.name)
            assertEquals(l.boardBand.bottom, board(l).bottom, 0.001f, d.name)
        }
    }

    /** Android phones are tall: the band runs taller than the screen is wide, so the board is
     *  width-bound and its leftover height goes ABOVE it. */
    @Test
    fun `a width-bound board puts the slack above it, L5`() {
        for (d in devices) {
            val l = layout(d)
            val b = board(l)
            assertEquals(d.width, b.width, 0.001f, d.name)
            assertEquals(0f, b.left, 0.001f, d.name)
            assertTrue(b.top > l.boardBand.top, "${d.name}: the slack rises above the board")
        }
    }

    /** A short window (split screen, a landscape-ish tablet pane) makes the band height-bound: the
     *  leftover goes into equal side margins. */
    @Test
    fun `a height-bound board centres with equal side margins, L5`() {
        val l = SolveLayout.make(400f, 800f, SolveSafeArea(top = 100f, bottom = 24f))
        val b = board(l)
        assertTrue(b.width < 400f)
        assertEquals(b.left, 400f - b.right, 0.001f)
    }

    @Test
    fun `a board below the legibility floor fills the band`() {
        val l = layout(devices[0])
        // 360 dp over 25 columns is 14.4 dp a cell, under the 15 dp floor.
        assertEquals(l.boardBand, l.boardFrame(rows = 25, cols = 25))
    }

    // MARK: The full-width snap

    /** A height-bound board falling 8 dp or less short of the width reads as a sliver of canvas: the
     *  deck drops by the shortfall, out of the pad under the verb row, and the board runs full width. */
    @Test
    fun `a small shortfall snaps the board to full width`() {
        // 412 wide, band 406 tall at rest: 6 dp short.
        val l = SolveLayout.make(412f, 884f, SolveSafeArea(top = 116f, bottom = 24f))
        assertEquals(6f, l.deckDrop, 0.001f)
        assertEquals(412f, board(l).width, 0.001f)
        assertEquals(0f, board(l).left, 0.001f)
        assertTrue(abs(l.letterRows[2].center.y - l.systemBottomLetterRowEstimate) <= 10f)
    }

    @Test
    fun `a shortfall past 8 dp keeps the inset centred board`() {
        val l = SolveLayout.make(412f, 876f, SolveSafeArea(top = 116f, bottom = 24f))
        assertEquals(0f, l.deckDrop)
        assertTrue(board(l).width < 412f)
    }

    // MARK: L6: truth by construction

    @Test
    fun `the bands tile the screen height, L6`() {
        for (d in devices) {
            val bands = layout(d).bands
            assertEquals(0f, bands.first().start, 0.001f)
            assertEquals(d.height, bands.last().end, 0.001f)
            for ((above, below) in bands.zipWithNext()) {
                assertEquals(above.end, below.start, 0.001f, "${d.name}: ${above.name} meets ${below.name}")
                assertTrue(above.end >= above.start, "${d.name}: ${above.name}")
            }
        }
    }

    // MARK: The verb row

    @Test
    fun `the verb row's keys tile it, reaction under rebus, pencil under backspace, D33`() {
        for (d in devices) {
            val l = layout(d)
            val keys = listOf(l.reactionKey, l.previousKey, l.directionBar, l.nextKey, l.pencilKey)
            assertEquals(l.verbRow.left, keys.first().left, 0.001f)
            assertEquals(l.verbRow.right, keys.last().right, 0.001f)
            for ((left, right) in keys.zipWithNext()) assertEquals(DeckLayout.KEY_SPACING, right.left - left.right, 0.001f)
            for (key in keys) {
                assertEquals(l.verbRow.top, key.top)
                assertEquals(l.verbRow.height, key.height)
            }
            val special = DeckLayout.specialKeyWidth(l.verbRow.width)
            assertEquals(special, l.reactionKey.width, 0.001f, "under REBUS")
            assertEquals(special * DeckLayout.VERB_ARROW_RATIO, l.previousKey.width, 0.001f)
            assertEquals(l.previousKey.width, l.nextKey.width, 0.001f)
            assertEquals(special, l.pencilKey.width, 0.001f, "under backspace")
            assertEquals(l.letterRows[2].right, l.pencilKey.right, 0.001f)
        }
    }

    /** The open fan takes the row from previous to the trailing edge, the pencil key's place
     *  included, never the reaction key's and never above the verb row. */
    @Test
    fun `the fan's slots fill the verb keys' span in place, D33`() {
        for (d in devices) {
            val l = layout(d)
            val slots = l.fanSlots(5)
            assertEquals(5, slots.size)
            assertEquals(l.previousKey.left, slots.first().left, 0.001f)
            assertEquals(l.pencilKey.right, slots.last().right, 0.001f)
            for (slot in slots) {
                assertEquals(l.verbRow.top, slot.top)
                assertEquals(l.verbRow.height, slot.height)
                assertFalse(slot.overlaps(l.reactionKey))
                assertTrue(slot.width >= 44f, "the touch floor")
            }
            for ((left, right) in slots.zipWithNext()) assertEquals(DeckLayout.KEY_SPACING, right.left - left.right, 0.001f)
        }
    }

    @Test
    fun `the fan slot under a finger, with slack, and none on the reaction key`() {
        val l = layout(devices[2])
        val slots = l.fanSlots(5)
        slots.forEachIndexed { index, slot -> assertEquals(index, l.fanSlot(slot.center, 5)) }
        assertNull(l.fanSlot(l.reactionKey.center, 5))
        assertEquals(4, l.fanSlot(Offset(l.verbRow.right + 6f, l.verbRow.center.y), 5))
        assertNull(l.fanSlot(Offset(slots[2].center.x, l.verbRow.top - SolveLayout.FAN_HOLD_SLACK - 1f), 5))
    }

    @Test
    fun `the reaction key is identical open and closed`() {
        for (d in devices) {
            val l = layout(d)
            assertEquals(l.reactionKey, l.verbRowFrames(fanOpen = false, count = 5).reactionKey)
            assertEquals(l.reactionKey, l.verbRowFrames(fanOpen = true, count = 5).reactionKey)
        }
    }

    /** Closed, the row's pieces ARE the verb keys (the middle three ride inside the bar); open, they
     *  are the fan's equal slots. */
    @Test
    fun `closed pieces are the verb keys, open pieces the slots, D33`() {
        for (d in devices) {
            val l = layout(d)
            assertEquals(
                listOf(l.previousKey, l.directionBar, l.directionBar, l.directionBar, l.nextKey),
                l.verbRowFrames(fanOpen = false, count = 5).pieces,
            )
            assertEquals(l.fanSlots(5), l.verbRowFrames(fanOpen = true, count = 5).pieces)
        }
        assertEquals(VerbKey.PREVIOUS_CLUE, SolveLayout.closedVerbKey(0, 5))
        assertNull(SolveLayout.closedVerbKey(1, 5))
        assertEquals(VerbKey.DIRECTION, SolveLayout.closedVerbKey(2, 5))
        assertNull(SolveLayout.closedVerbKey(3, 5))
        assertEquals(VerbKey.NEXT_CLUE, SolveLayout.closedVerbKey(4, 5))
    }

    @Test
    fun `the reaction key's hit test carries a small slack`() {
        val l = layout(devices[2])
        assertTrue(l.isOnReactionKey(l.reactionKey.center))
        assertTrue(l.isOnReactionKey(Offset(l.reactionKey.left - 4f, l.reactionKey.top - 4f)))
        assertFalse(l.isOnReactionKey(l.directionBar.center))
    }

    @Test
    fun `the deck rises from just below the screen's bottom edge`() {
        for (d in devices) {
            val l = layout(d)
            assertEquals(d.height, l.letterRows[0].top + l.deckRise, 0.001f)
            assertTrue(l.deckRise > l.deck.height)
        }
    }

    private fun assertRect(r: Rect, x: Float, y: Float, w: Float, h: Float, what: String) {
        assertEquals(x, r.left, 0.5f, "$what x")
        assertEquals(y, r.top, 0.5f, "$what y")
        assertEquals(w, r.width, 0.5f, "$what w")
        assertEquals(h, r.height, 0.5f, "$what h")
    }
}
