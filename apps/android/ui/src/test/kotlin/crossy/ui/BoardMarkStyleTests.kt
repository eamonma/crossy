package crossy.ui

import crossy.design.IdentityRoster
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Mirrors apps/ios/Tests/CrossyUITests/BoardMarkStyleTests.swift. The board's two mark grammars (owner
// ruling 2026-12-05, after #366 on device: "revert to the original, just with the accessibility mode
// as an optional setting"). Tint is the default: your cursor a 0.32 coat, your word 0.14, a friend's
// square 0.12 in their color, no strokes anywhere. Outlined is #366 unchanged, on when the person asks
// for it on the Solving page. The draw pass asks the style for its coats and its rims, so these pins
// cover what lands on screen.
class BoardMarkStyleTests {
    private val mini = GridGeometry(
        rows = 5,
        cols = 5,
        blocks = setOf(4, 20),
        circles = emptySet(),
        shadedCircles = emptySet(),
        numbers = emptyMap(),
    )

    private val beeMark = PresenceMark(
        userId = "bee",
        initial = "B",
        color = GridGround.STUDIO.rosterColor(IdentityRoster.teal),
        isAcross = false,
    )

    /** You on 6 across (or on [selection]); a friend ("bee") on 12 down. */
    private fun frame(ground: GridGround = GridGround.STUDIO, selection: Int = 6): BoardRimFrame {
        val tint = ground.rosterColor(IdentityRoster.violet)
        val bee = beeMark.copy(color = ground.rosterColor(IdentityRoster.teal))
        return BoardRimFrame(
            rows = 5,
            cols = 5,
            selection = selection,
            activeWord = mini.wordCells(selection, isAcross = true),
            cursorRim = ground.rim(tint),
            teammateWords = TeammateWord.from(mapOf(12 to listOf(bee)), mini::wordCells, ground),
        )
    }

    // The style a stored choice selects

    @Test
    fun style_isTintUnlessTheSwitchIsOn_rulingBoardMarks() {
        assertEquals(BoardMarkStyle.TINT, BoardMarkStyle.of(outlined = false))
        assertEquals(BoardMarkStyle.OUTLINED, BoardMarkStyle.of(outlined = true))
    }

    // Tint, the default: the pre-#366 grammar exactly

    @Test
    fun tintCoatsAreThePre366Board() {
        assertEquals(0.32f, BoardMarkStyle.TINT.cursorAlpha)
        assertEquals(0.14f, BoardMarkStyle.TINT.wordAlpha)
        assertEquals(0.12f, BoardMarkStyle.TINT.teammateAlpha)
        assertEquals(0.07f, BoardMarkStyle.TINT.crossReferenceAlpha)
    }

    @Test
    fun tintDrawsNoRims_onEitherGround_atAnyZoom() {
        for (ground in GridGround.entries) {
            for (scale in listOf(0.5f, 1f, 2.5f)) {
                assertEquals(emptyList<BoardRim>(), BoardMarkStyle.TINT.rims(frame(ground), scale), "$ground at $scale")
            }
        }
    }

    // Outlined, the optional style: #366 unchanged

    @Test
    fun outlinedCoatsAreThe366Board() {
        assertEquals(0.40f, BoardMarkStyle.OUTLINED.cursorAlpha)
        assertEquals(0.10f, BoardMarkStyle.OUTLINED.wordAlpha)
        assertEquals(0f, BoardMarkStyle.OUTLINED.teammateAlpha)
        assertEquals(0.07f, BoardMarkStyle.OUTLINED.crossReferenceAlpha)
    }

    @Test
    fun outlinedDrawsFriendWordYourWordFriendRingYourRim_inThatOrder() {
        val frame = frame()
        val scale = 2f
        val rims = BoardMarkStyle.OUTLINED.rims(frame, scale)
        val bee = frame.teammateWords.single()
        fun width(dp: Float) = BoardPaint.units(dp, scale)
        assertEquals(
            listOf(
                width(BoardPaint.TEAMMATE_WORD_RIM_DP),
                width(BoardPaint.WORD_RIM_DP),
                width(BoardPaint.TEAMMATE_RIM_DP),
                width(BoardPaint.CURSOR_RIM_DP),
            ),
            rims.map { it.width },
        )
        assertEquals(listOf(bee.rim, frame.cursorRim, bee.rim, frame.cursorRim), rims.map { it.color })
        assertEquals(
            listOf(
                GridOutline.rect(bee.cells, 5, 5, width(BoardPaint.TEAMMATE_WORD_RIM_DP)),
                GridOutline.rect(frame.activeWord, 5, 5, width(BoardPaint.WORD_RIM_DP)),
                GridOutline.rect(setOf(12), 5, 5, width(BoardPaint.TEAMMATE_RIM_DP)),
                GridOutline.rect(setOf(6), 5, 5, width(BoardPaint.CURSOR_RIM_DP)),
            ),
            rims.map { it.rect },
        )
    }

    @Test
    fun outlinedFriendOnYourSquare_nestsInsideYourRim() {
        // A friend on your square rings inside your rim, so both read (#366's nesting).
        val rims = BoardMarkStyle.OUTLINED.rims(frame(selection = 12), 1f)
        val ring = rims[2]
        val cursor = BoardPaint.units(BoardPaint.CURSOR_RIM_DP, 1f)
        assertEquals(
            GridOutline.rect(setOf(12), 5, 5, BoardPaint.units(BoardPaint.TEAMMATE_RIM_DP, 1f), inset = cursor),
            ring.rect,
        )
    }

    @Test
    fun outlinedWithNoSelection_drawsOnlyTheFriendsRims() {
        // A spectator, or the settled loupe board, has no cursor of its own: no word outline, no rim.
        val bare = frame().copy(selection = null, activeWord = emptySet())
        val rims = BoardMarkStyle.OUTLINED.rims(bare, 1f)
        assertEquals(2, rims.size)
        assertTrue(rims.all { it.color == bare.teammateWords.single().rim })
    }

    // Teammate words: the run through a friend's square on their axis, from the presence marks.

    @Test
    fun teammateWords_followTheWireCursorAxis_inPresenceOrder() {
        val ground = GridGround.OBSERVATORY
        val ada = PresenceMark("ada", "A", ground.rosterColor(IdentityRoster.orange), isAcross = true)
        val bee = beeMark.copy(color = ground.rosterColor(IdentityRoster.teal))
        val words = TeammateWord.from(mapOf(12 to listOf(bee), 6 to listOf(ada)), mini::wordCells, ground)
        assertEquals(listOf("ada", "bee"), words.map { it.userId })
        assertEquals(setOf(5, 6, 7, 8, 9), words[0].cells)
        assertEquals(setOf(2, 7, 12, 17, 22), words[1].cells)
        assertEquals(ground.rim(ada.color), words[0].rim)
    }

    // The outline geometry (GridOutline twin)

    @Test
    fun outlineRect_landsInsideTheRun_andStepsInsideTheFrameAtTheBoardEdge() {
        val unit = GridModule.UNIT
        val frame = GridModule.FRAME_STROKE
        // Cell 6 is interior on a 5x5: the stroke sits half a width inside the square.
        assertEquals(ModuleRect(unit + 1f, unit + 1f, 2 * unit - 1f, 2 * unit - 1f), GridOutline.rect(setOf(6), 5, 5, 2f))
        // Cell 0 touches the top and left edges: those sides also step inside the closing frame.
        assertEquals(
            ModuleRect(1f + frame, 1f + frame, unit - 1f, unit - 1f),
            GridOutline.rect(setOf(0), 5, 5, 2f),
        )
        // A whole row is one rect, never per-cell borders.
        assertEquals(
            ModuleRect(0.5f + frame, unit + 0.5f, 5 * unit - 0.5f - frame, 2 * unit - 0.5f),
            GridOutline.rect(setOf(5, 6, 7, 8, 9), 5, 5, 1f),
        )
        assertNull(GridOutline.rect(emptySet(), 5, 5, 1f))
        // A ring too thick for its run draws nothing.
        assertNull(GridOutline.rect(setOf(6), 5, 5, 2f, inset = unit))
    }

    @Test
    fun rimWidthsHoldInScreenUnitsAcrossZoom_cappedAtAnEighthOfTheCell() {
        // dp per module unit is the camera scale: a 2.5 dp rim at 2 dp/unit is 1.25 units.
        assertEquals(1.25f, BoardPaint.units(2.5f, 2f))
        assertEquals(GridModule.UNIT / 8f, BoardPaint.units(2.5f, 0.01f))
        assertEquals(GridModule.UNIT / 8f, BoardPaint.units(2.5f, 0f))
    }
}
