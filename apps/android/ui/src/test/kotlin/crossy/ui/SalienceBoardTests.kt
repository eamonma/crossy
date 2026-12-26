// The board that makes room, drawn for real under Robolectric's native graphics and read back as
// pixels, light and dark and in both mark styles (design/solve/SALIENCE.md Y5 to Y9, Y11, Y17). The
// board is a small made-up one run on the facts alone, with no room behind it, as the settings picture
// will be; the clock is the test's own.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.IdentityRoster
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SalienceBoardTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun aBoardWithNoFriendIsDrawnTheSame_onAnyClue_Y5() = everyLook { ground, style ->
        for (linked in listOf(emptySet(), LINKED, STARRED)) {
            assertTrue(same(draw(ground, style, linked, friends = emptyMap(), on = false), draw(ground, style, linked, friends = emptyMap())))
        }
    }

    @Test
    fun offOrOnAPlainClueABusyBoardIsDrawnAsItWas_Y2_Y4() = everyLook { ground, style ->
        val friends = friends(ground)
        val before = draw(ground, style, LINKED, friends, on = false, salient = false)
        assertTrue(same(before, draw(ground, style, LINKED, friends, on = false)))
        assertFalse(same(before, draw(ground, style, LINKED, friends)))
        val plain = draw(ground, style, emptySet(), friends, on = false, salient = false)
        assertTrue(same(plain, draw(ground, style, emptySet(), friends)))
    }

    @Test
    fun aFriendOutsideGivesUpHalf_andOneInTheLinkedEntryNothing_Y6_Y9() = everyLook { ground, style ->
        val rest = draw(ground, style, LINKED, friends(ground), on = false)
        val back = draw(ground, style, LINKED, friends(ground))
        val cell = ground.board.cell.toColor()
        val orange = ground.rosterColor(IdentityRoster.orange).toColor()
        // The square's ground, clear of every mark and of the outlined ring.
        assertColor(orange.copy(alpha = style.teammateAlpha / 2).compositeOver(cell), back.at(OUTSIDE, 18f, 18f))
        // The puck, left of its initial, and the arrow's body.
        val coat = back.at(OUTSIDE, 18f, 18f)
        assertColor(orange, rest.at(OUTSIDE, 26.2f, 30f))
        assertColor(orange.copy(alpha = 0.5f).compositeOver(coat), back.at(OUTSIDE, 26.2f, 30f))
        assertColor(orange.copy(alpha = 0.5f).compositeOver(coat), back.at(OUTSIDE, 29f, 6.5f))
        // Two friends on one square are one count, and it steps back too.
        assertColor(ground.rosterColor(IdentityRoster.blue).toColor(), rest.at(TWO, 24f, 29f))
        assertColor(
            ground.rosterColor(IdentityRoster.blue).toColor().copy(alpha = 0.5f).compositeOver(back.at(TWO, 18f, 18f)),
            back.at(TWO, 24f, 29f),
        )
        assertColor(ground.rosterColor(IdentityRoster.teal).toColor(), back.at(INSIDE, 26.2f, 30f))
    }

    @Test
    fun theLinkedEntryIsOneFlatDeeperTint_andYourWordAndSquareAreAsTheyWere_Y7_Y11() = everyLook { ground, style ->
        val linked = LINKED + CROSSING
        val back = draw(ground, style, linked, friends(ground))
        val cell = ground.board.cell.toColor()
        val tint = ground.rosterColor(IdentityRoster.violet).toColor()
        for (square in listOf(20, 21, CROSSING)) {
            for ((x, y) in listOf(9f to 9f, 18f to 27f)) {
                assertColor(tint.copy(alpha = 0.20f).compositeOver(cell), back.at(square, x, y))
            }
        }
        assertColor(tint.copy(alpha = style.wordAlpha).compositeOver(cell), back.at(1, 18f, 27f))
        assertColor(tint.copy(alpha = style.cursorAlpha).compositeOver(cell), back.at(0, 9f, 18f))
        // Halfway back it is halfway there.
        assertColor(tint.copy(alpha = 0.135f).compositeOver(cell), draw(ground, style, linked, friends(ground), level = 0.5f).at(20, 9f, 9f))
    }

    @Test
    fun lettersAndNumbersKeepTheirInk_andPencilOnALinkedSquareDeepens_Y1_Y11() = everyLook { ground, style ->
        val values = mapOf(12 to "I", 21 to "I", 13 to "I", 23 to "I")
        val pencil = setOf(13, 23)
        val back = draw(ground, style, LINKED, friends = mapOf(10 to friends(ground).getValue(OUTSIDE)), values = values, pencil = pencil)
        assertTrue("ink outside", back.square(12).any { near(ground.tokens.ink.toColor(), it) })
        assertTrue("ink on the entry", back.square(21).any { near(ground.tokens.ink.toColor(), it) })
        assertTrue("pencil outside", back.square(13).any { near(ground.graphite.toColor(), it) })
        val deep = SaliencePaint.linkedPencil(ground, ground.rosterColor(IdentityRoster.violet), style).toColor()
        assertTrue("pencil on the entry", back.square(23).any { near(deep, it) })
    }

    @Test
    fun aFriendsWordHairlineStaysOnlyIfEverySquareUnderItIsForward_andTheirRingAlways_Y1_Y6() {
        for (ground in GROUNDS) {
            val teal = ground.rosterColor(IdentityRoster.teal)
            fun marks(isAcross: Boolean) = mapOf(INSIDE to listOf(PresenceMark("bee", "B", teal, isAcross)))
            val style = BoardMarkStyle.OUTLINED
            val word = GEOMETRY.wordCells(0, isAcross = true)
            val salience = SalienceFacts(on = true, live = true, cell = 0, word = word, linked = LINKED, friends = 1).decide()!!
            fun kept(isAcross: Boolean): Map<BoardLayer, Float> {
                val friend = TeammateWord.from(marks(isAcross), GEOMETRY::wordCells, ground)
                return style.rims(BoardRimFrame(5, 5, 0, word, ground.rim(teal), friend), scale = 1f)
                    .associate { it.layer to salience.strength(it.layer, it.cells, level = 1f) }
            }
            assertEquals(1f, kept(isAcross = true).getValue(BoardLayer.FRIEND_WORD_OUTLINE))
            assertEquals(0.5f, kept(isAcross = false).getValue(BoardLayer.FRIEND_WORD_OUTLINE))
            assertEquals(1f, kept(isAcross = false).getValue(BoardLayer.FRIEND_RING))
            assertEquals(1f, kept(isAcross = false).getValue(BoardLayer.OWN_OUTLINE))
            // On the board: the ring round a friend outside is as strong as it was.
            val back = draw(ground, style, LINKED, friends(ground))
            assertColor(ground.rim(ground.rosterColor(IdentityRoster.orange)).toColor(), back.at(OUTSIDE, 10f, RING))
        }
    }

    @Test
    fun aCallsDuckGoesToItsOwnDepth_andNothingComesForwardOnTheWayDown_Y17() = everyLook { ground, style ->
        val call = GEOMETRY.wordCells(4, isAcross = false)
        val orange = ground.rosterColor(IdentityRoster.orange).toColor()
        fun puck(depth: Float, linked: Set<Int>) =
            draw(ground, style, linked, friends(ground), call = call, depth = depth).at(OUTSIDE, 26.2f, 30f)
        val ground0 = FlarePaint.duckedSquare(ground, 1f).toColor()
        val full = orange.copy(alpha = BoardDuck.treatment(1f)).compositeOver(
            orange.copy(alpha = style.teammateAlpha * BoardDuck.treatment(1f)).compositeOver(ground0),
        )
        assertColor(full, puck(1f, LINKED))
        // At its deepest the call is the call's alone (Y18): the same with a linking clue as without.
        assertColor(puck(1f, emptySet()), puck(1f, LINKED))
        // A little way down the call asks for less than half, so the half stands.
        val early = FlarePaint.duckedSquare(ground, 0.2f).toColor()
        assertColor(orange.copy(alpha = 0.5f).compositeOver(orange.copy(alpha = style.teammateAlpha / 2).compositeOver(early)), puck(0.2f, LINKED))
    }

    // --- Harness ---

    private fun everyLook(check: (GridGround, BoardMarkStyle) -> Unit) {
        for (ground in GROUNDS) for (style in BoardMarkStyle.entries) check(ground, style)
    }

    private class Drawn(val pixels: Bitmap) {
        /** The colour at a point of a square, in module units. */
        fun at(cell: Int, x: Float, y: Float): Color = Color(
            pixels.getPixel(((cell % 5 * GridModule.UNIT + x) * SCALE).toInt(), ((cell / 5 * GridModule.UNIT + y) * SCALE).toInt()),
        )

        fun square(cell: Int): List<Color> = buildList {
            val side = (GridModule.UNIT * SCALE).toInt()
            for (x in 0 until side) for (y in 0 until side) add(Color(pixels.getPixel(cell % 5 * side + x, cell / 5 * side + y)))
        }
    }

    private fun same(a: Drawn, b: Drawn): Boolean = a.pixels.sameAs(b.pixels)

    /** One friend outside, one inside the linked entry, two together outside. */
    private fun friends(ground: GridGround) = mapOf(
        OUTSIDE to listOf(PresenceMark("ada", "A", ground.rosterColor(IdentityRoster.orange), isAcross = true)),
        INSIDE to listOf(PresenceMark("bee", "B", ground.rosterColor(IdentityRoster.teal), isAcross = false)),
        TWO to listOf(
            PresenceMark("cat", "C", ground.rosterColor(IdentityRoster.blue), isAcross = true),
            PresenceMark("dov", "D", ground.rosterColor(IdentityRoster.orange), isAcross = false),
        ),
    )

    private fun draw(
        ground: GridGround,
        style: BoardMarkStyle,
        linked: Set<Int>,
        friends: Map<Int, List<PresenceMark>>,
        on: Boolean = true,
        /** False: the grid as every other caller draws it, with nothing said about making room. */
        salient: Boolean = true,
        level: Float = 1f,
        values: Map<Int, String> = emptyMap(),
        pencil: Set<Int> = emptySet(),
        call: Set<Int> = emptySet(),
        depth: Float = 0f,
    ): Drawn {
        scenario?.close()
        var pixels: Bitmap? = null
        val side = (5 * GridModule.UNIT * SCALE).toInt()
        val word = GEOMETRY.wordCells(0, isAcross = true)
        val forward = SalienceFacts(on, live = true, cell = 0, word = word, linked = linked, friends = friends.size, called = call).decide()
        val salience = if (!salient) BoardSalience.REST else BoardSalience(forward) { level }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(SCALE)) {
                    CrossyGrid(
                        geometry = GEOMETRY,
                        values = values,
                        selection = GridSelection(0, isAcross = true),
                        activeWord = word,
                        presence = friends,
                        ground = ground,
                        cursorTint = ground.rosterColor(IdentityRoster.violet),
                        crossReference = linked,
                        markStyle = style,
                        pencil = pencil,
                        duck = BoardDuck(forward = call),
                        flareFrame = { FlareFrame(opacity = 0f, depth = depth) },
                        salience = salience,
                        modifier = Modifier.size((5 * GridModule.UNIT).dp),
                    )
                }
            }
        }
        compose.waitForIdle()
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            pixels = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return Drawn(pixels!!)
    }

    private fun near(a: Color, b: Color): Boolean {
        val (x, y) = a.toArgb() to b.toArgb()
        return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 2 }
    }

    private fun assertColor(expected: Color, actual: Color) {
        if (!near(expected, actual))
            assertEquals(Integer.toHexString(expected.toArgb()), Integer.toHexString(actual.toArgb()))
    }

    private companion object {
        const val SCALE = 4f
        const val OUTSIDE = 10
        const val TWO = 13
        const val INSIDE = 22
        const val CROSSING = 2
        const val RING = 0.75f
        val LINKED = setOf(20, 21, 22, 23, 24)
        val STARRED = LINKED + setOf(10, 11, 12, 13, 14)
        val GROUNDS = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)
        val GEOMETRY = GridGeometry(
            rows = 5, cols = 5, blocks = setOf(6, 8, 16, 18), circles = setOf(12),
            shadedCircles = setOf(14), numbers = mapOf(0 to 1, 2 to 2, 4 to 3, 10 to 4, 20 to 5),
        )
    }
}
