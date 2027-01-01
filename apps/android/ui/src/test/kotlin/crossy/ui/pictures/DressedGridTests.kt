// The real board drawn to pixels where its maker had it dressed (PROTOCOL.md section 12, "A picture on the board" and "A
// strip of boards"): the bare squares show it, black ones included, and nothing that says something is any less than it
// was.

package crossy.ui.pictures

import android.graphics.Rect
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import crossy.boards.ArtFrame
import crossy.boards.ArtLayer
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.ui.BoardFlare
import crossy.ui.BoardMarkStyle
import crossy.ui.CrossyGrid
import crossy.ui.FlareFrame
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridSelection
import crossy.ui.PresenceMark
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class DressedGridTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    /** Squares with nothing in them, away from the first word and the friend. */
    private fun DressedSample.empty() = letters.keys.filter { it % 5 == 3 && it >= geometry.cols && it != FRIEND }

    private fun draw(
        geometry: GridGeometry, values: Map<Int, String>, art: BoardArt?, ground: GridGround, style: BoardMarkStyle = BoardMarkStyle.TINT,
        flare: BoardFlare? = null,
    ): Shot = Shots(compose, width = SIDE).of {
        CrossyGrid(
            geometry = geometry, values = values, selection = GridSelection(0, isAcross = true), activeWord = geometry.wordCells(0, isAcross = true),
            presence = mapOf(FRIEND to listOf(PresenceMark("bee", "B", ground.rosterColor(IdentityRoster.teal), isAcross = true))),
            ground = ground, cursorTint = ground.rosterColor(IdentityRoster.violet), markStyle = style, reduceMotion = true, flare = flare,
            flareFrame = { if (flare == null) FlareFrame.REST else FlareFrame(opacity = 1f, depth = 0f) }, art = art,
        )
    }

    private fun DressedSample.draw(ground: GridGround, isDressed: Boolean = true): Shot =
        draw(geometry, letters - empty().toSet(), if (isDressed) artOf(geometry, layers, ground) else null, ground)

    @Test
    fun anEmptySquareIsATintThatALetterReadsOn_andABlackOneIsTheMakers_PROTOCOL12() {
        for (sample in listOf(DressedSample.current, DressedSample.windowBox, DressedSample.lanterns, DressedSample.quilt)) for (ground in grounds) {
            val drawn = sample.draw(ground).also { it.keep("solving-$sample-$ground") }
            val (square, cols) = ground.board.cell to sample.geometry.cols
            var tinted = 0
            for (cell in sample.empty()) for ((x, y) in listOf(0.3f to 0.75f, 0.5f to 0.5f, 0.7f to 0.75f, 0.75f to 0.3f)) {
                val seen = drawn.at(cell, cols, x, y)
                assertTrue("$sample, $ground, $cell", seen.contrast(ground.tokens.ink) >= 4.5)
                // A speck may be a little more.
                assertTrue("$sample, $ground, $cell", SquareNeed.apart(seen, square) <= 0.055)
                if (SquareNeed.apart(seen, square) > 0.01) tinted++
            }
            val dressed = sample.geometry.blocks.count { SquareNeed.apart(drawn.at(it, cols, 0.5f, 0.5f), ground.board.block) > 0.05 }
            if (sample == DressedSample.quilt) assertTrue("$ground: the quilt is still there", tinted > 40)
            else assertTrue("$sample, $ground: $dressed", dressed > 20)
        }
    }

    /** Your square and word, and a friend's square, are as they are on the plain board. */
    @Test
    fun whatSaysSomethingLiesOverTheDrawing_PROTOCOL12() {
        for (ground in grounds) {
            val (plain, dressed) = DressedSample.quilt.draw(ground, isDressed = false) to DressedSample.quilt.draw(ground)
            for (cell in listOf(0, 1, 2, FRIEND)) {
                val (was, now) = plain.at(cell, 15, 0.85f, 0.5f) to dressed.at(cell, 15, 0.85f, 0.5f)
                assertTrue("$ground, $cell: $was, $now", was.isNear(now))
            }
        }
    }

    // MARK: A maker's picture

    private fun pictured(color: RGBColor, ground: GridGround, geometry: GridGeometry = PLAIN): BoardArt {
        val layer = ArtLayer.Picture("a".repeat(64), alt = null, frame = ArtFrame(-1.0, -1.0, geometry.cols + 2.0, geometry.rows + 2.0))
        return artOf(geometry, listOf(layer), ground) { flat(color) }!!
    }

    private val letters = mapOf(31 to "W", 40 to "A")

    @Test
    fun theBareSquaresShowIt_blackOnesWhole_andALetterReadsOnTheOpenOnes_PROTOCOL12() {
        for (ground in grounds) for (color in listOf(NIGHT, RED, RGBColor(0xFFF4C8))) {
            val drawn = draw(PLAIN, letters, pictured(color, ground), ground)
            assertTrue("$ground: a black square", drawn.at(64, 15, 0.5f, 0.5f).isNear(color))
            val open = drawn.at(38, 15, 0.5f, 0.5f)
            assertFalse("$ground, ${color.hexString}: an open square", open.isNear(ground.board.cell))
            assertTrue("$ground, ${color.hexString}", open.contrast(ground.tokens.ink) >= 4.45)
        }
    }

    @Test
    fun aSquareWithSomethingOfItsOwnIsAsItWas_inBothStyles_PROTOCOL12() {
        for (ground in grounds) for (style in BoardMarkStyle.entries) {
            val plain = draw(PLAIN, letters, null, ground, style)
            val dressed = draw(PLAIN, letters, pictured(RED, ground), ground, style)
            for (cell in listOf(0, 3, 8, FRIEND)) for ((x, y) in listOf(0.11f to 0.55f, 0.5f to 0.14f, 0.22f to 0.89f)) {
                assertTrue("$ground, $style, square $cell", dressed.at(cell, 15, x, y).isNear(plain.at(cell, 15, x, y)))
            }
        }
    }

    /** Fainter than ink by design, they have around them what they have on a plain square. */
    @Test
    fun aNumberAndALetterStandOnARimOfTheSquaresColour_PROTOCOL12() {
        val drawn = draw(PLAIN, letters, pictured(NIGHT, GridGround.STUDIO), GridGround.STUDIO)
        fun paper(cell: Int) = (1..34).sumOf { x -> (1..34).count { y -> drawn.at(cell, 15, x / 36f, y / 36f).isNear(GridGround.STUDIO.board.cell, by = 1) } }
        assertTrue("a number, and no letter: ${paper(43)}", paper(43) > 10)
        assertTrue("a letter, and no number: ${paper(31)}", paper(31) > 60)
        assertEquals("neither", 0, paper(38))
    }

    /** It goes as far past the type on every side, so it is the same type in the same place. */
    @Test
    fun aRimLiesEvenlyRoundWhatTheBoardWrites() {
        val ground = GridGround.STUDIO
        val drawn = draw(PLAIN, mapOf(31 to "W", 33 to "HEART"), pictured(NIGHT, ground), ground)
        for ((cell, ink, wide) in listOf(Triple(31, ground.tokens.ink, 2f), Triple(33, ground.tokens.ink, 2f), Triple(43, ground.board.number, 1.25f))) {
            val (rim, type) = drawn.reach(cell) { it.isNear(ground.board.cell, by = 24) } to drawn.reach(cell) { it.isNear(ink, by = 24) }
            val past = listOf(type.left - rim.left, type.top - rim.top, rim.right - type.right, rim.bottom - type.bottom)
            for (one in past) assertEquals("square $cell: $past", wide * SIDE * 3 / 15 / 36, one.toFloat(), 2f)
        }
    }

    /** What of a square is such a colour, in pixels. */
    private fun Shot.reach(cell: Int, isWanted: (RGBColor) -> Boolean): Rect {
        val side = pixels.width / 15
        val found = (0 until side * side).map { it % side to it / side }
            .filter { (x, y) -> isWanted(RGBColor(pixels.getPixel(cell % 15 * side + x, cell / 15 * side + y))) }
        return Rect(found.minOf { it.first }, found.minOf { it.second }, found.maxOf { it.first }, found.maxOf { it.second })
    }

    @Test
    fun aCalledWordLiesOnPaper_FLARE_F8() {
        val ground = GridGround.STUDIO
        val flare = BoardFlare(word = setOf(31, 32, 33), wash = ground.rosterColor(IdentityRoster.teal), squares = emptyMap())
        val plain = draw(PLAIN, letters, null, ground, flare = flare)
        val dressed = draw(PLAIN, letters, pictured(NIGHT, ground), ground, flare = flare)
        assertTrue(dressed.at(33, 15, 0.5f, 0.5f).isNear(plain.at(33, 15, 0.5f, 0.5f)))
    }

    @Test
    fun blackSquaresThatTouchHaveNoLineBetweenThem_overAPicture() {
        val drawn = draw(PLAIN, letters, pictured(RED, GridGround.STUDIO), GridGround.STUDIO)
        assertTrue("between two black squares", drawn.at(65, 15, 0f, 0.5f).isNear(RED))
        assertFalse("beside an open one", drawn.at(64, 15, 0f, 0.5f).isNear(RED))
    }

    private companion object {
        const val SIDE = 390
        const val FRIEND = 94
        val PLAIN = GridGeometry(
            rows = 15, cols = 15, blocks = setOf(64, 65), circles = emptySet(), shadedCircles = emptySet(), numbers = mapOf(0 to 1, 43 to 2),
        )
    }
}
