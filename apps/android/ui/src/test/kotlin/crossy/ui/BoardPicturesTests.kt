// A teammate's picture in their puck on the board, drawn for real under Robolectric's native graphics and read
// back as pixels, light and dark and in both mark styles. The picture fills the count badge's circle inside a rim
// of their colour and the letter beside it gives way, as on iOS; with none, one on its way or one that failed the
// board is the one with no pictures at all (PROTOCOL.md section 4), and so is a square with two people in it.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.IdentityRoster
import kotlin.math.abs
import kotlin.math.roundToInt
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BoardPicturesTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private var isLoaded by mutableStateOf(false)
    private var asks = 0
    private val asked = mutableSetOf<String?>()
    private var draws = 0
    private var flare by mutableStateOf(FlareFrame.REST)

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
    fun aLoadedPictureFillsThePuckInsideARimOfTheirColour() = everyLook { ground, style ->
        val board = draw(ground, style)
        val orange = ground.rosterColor(IdentityRoster.orange).toColor()
        for ((x, y) in listOf(29f to 29f, 24f to 29f, 29f to 24f, 33f to 32f)) assertColor(MAGENTA, board.at(ALONE, x, y))
        for ((x, y) in listOf(22.5f to 29f, 35.5f to 29f, 29f to 22.5f, 29f to 35.5f)) assertColor(orange, board.at(ALONE, x, y))
        // Round, and no wider than its place.
        assertFalse(near(MAGENTA, board.at(ALONE, 24f, 24f)))
        assertEquals(setOf(ALONE), board.squaresWith(MAGENTA))
    }

    @Test
    fun aWidePictureIsCroppedToItsMiddle() {
        val wide = Bitmap.createBitmap(300, 100, Bitmap.Config.ARGB_8888).apply {
            eraseColor(Color.Green.toArgb())
            Canvas(this).drawRect(100f, 0f, 200f, 100f, android.graphics.Paint().apply { color = MAGENTA.toArgb() })
        }.asImageBitmap()
        val board = draw(GridGround.STUDIO, BoardMarkStyle.TINT, picture = wide)
        for (x in listOf(24f, 29f, 34f)) assertColor(MAGENTA, board.at(ALONE, x, 29f))
        assertEquals(emptySet<Int>(), board.squaresWith(Color.Green))
    }

    @Test
    fun aPictureFarLargerThanThePuckIsAveragedDown_soItsDetailDoesNotSparkle() {
        val stripes = Bitmap.createBitmap(384, 384, Bitmap.Config.ARGB_8888).apply {
            for (x in 0 until 384) for (y in 0 until 384) setPixel(x, y, if (x % 8 < 2) MAGENTA.toArgb() else Color.Green.toArgb())
        }.asImageBitmap()
        val board = draw(GridGround.STUDIO, BoardMarkStyle.TINT, picture = stripes)
        for (step in 0..20) assertColor(Color(0xFF40BF40), board.at(ALONE, 26f + step * 0.3f, 29f))
    }

    @Test
    fun withNoPictureTheBoardIsAsItWas() = everyLook { ground, style ->
        val without = draw(ground, style, friends = friends(ground, pictured = false))
        assertTrue(without.pixels.sameAs(draw(ground, style, loaded = false).pixels))
    }

    @Test
    fun twoPeopleInASquareAreStillACount_andTheirPicturesAreNotAskedFor() = everyLook { ground, style ->
        val with = draw(ground, style, friends = friends(ground).filterKeys { it == TOGETHER })
        assertTrue(with.pixels.sameAs(draw(ground, style, friends = friends(ground, pictured = false).filterKeys { it == TOGETHER }).pixels))
        assertEquals(emptySet<String?>(), asked)
    }

    @Test
    fun theLetterGivesWayToAPicture_andARebusKeepsItsPlace() {
        val ground = GridGround.STUDIO
        fun left(value: String, loaded: Boolean): Int {
            val square = draw(ground, BoardMarkStyle.TINT, values = mapOf(ALONE to value), loaded = loaded)
            return square.columnsWith(ALONE, ground.tokens.ink.toColor()).first()
        }
        assertEquals(5f * SCALE, (left("I", loaded = false) - left("I", loaded = true)).toFloat(), 1f)
        assertEquals(left("HEART", loaded = false), left("HEART", loaded = true))
        // The widest letter stays in its square.
        assertTrue(left("W", loaded = true) >= 0.5f * SCALE)
    }

    @Test
    fun aPictureStepsBackWithTheBoardAsThePuckDoes_Y6() = everyLook { ground, style ->
        val board = draw(ground, style, linked = setOf(20, 21, 22, 23, 24))
        val orange = ground.rosterColor(IdentityRoster.orange).toColor()
        val coat = board.at(ALONE, 18f, 18f)
        val rim = orange.copy(alpha = 0.5f).compositeOver(coat)
        assertColor(rim, board.at(ALONE, 22.5f, 29f))
        assertColor(MAGENTA.copy(alpha = 0.5f).compositeOver(rim), board.at(ALONE, 29f, 29f))
    }

    @Test
    fun aCalledSquareKeepsItsInitial_F8() = everyLook { ground, style ->
        for (values in listOf(emptyMap(), mapOf(ALONE to "A"))) {
            flare = FlareFrame(opacity = 1f, depth = 0f)
            val with = draw(ground, style, values = values, call = true)
            assertTrue(with.pixels.sameAs(draw(ground, style, values = values, call = true, friends = friends(ground, pictured = false)).pixels))
            flare = FlareFrame.REST
        }
    }

    @Test
    fun theFinishedBoardsColourLiesOverThePicture_andItsLetterOverTheLetter() {
        val ground = GridGround.STUDIO
        val teal = ground.rosterColor(IdentityRoster.teal)
        val values = mapOf(ALONE to "I")
        // Held at its height: the letter is the writer's colour, and none of the ink shows beside it.
        val board = draw(ground, BoardMarkStyle.TINT, values = values, mosaic = teal)
        assertFalse("no ink letter beside the tinted one", board.square(ALONE).any { near(ground.tokens.ink.toColor(), it) })
        assertColor(teal.toColor().copy(alpha = GridMosaic.WASH_ALPHA).compositeOver(MAGENTA), board.at(ALONE, 29f, 29f))
    }

    @Test
    fun aPictureThatArrivesComposesTheBoardOnce_andADrawAsksForNoPicture() {
        draw(GridGround.STUDIO, BoardMarkStyle.TINT, loaded = false)
        asks = 0
        compose.runOnIdle { isLoaded = true }
        compose.waitForIdle()
        assertEquals("one friend's picture, looked at once", 1, asks)
        assertEquals(setOf(ALONE), Drawn(pixels()).squaresWith(MAGENTA))

        asks = 0
        draws = 0
        for (frame in 1..3) {
            compose.runOnIdle { flare = FlareFrame(opacity = 0f, depth = 0.1f * frame) }
            compose.waitForIdle()
            pixels()
        }
        assertTrue("the board was drawn: $draws", draws >= 3)
        assertEquals("and asked for nothing", 0, asks)
    }

    // --- Harness ---

    private fun everyLook(check: (GridGround, BoardMarkStyle) -> Unit) {
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) for (style in BoardMarkStyle.entries) check(ground, style)
    }

    private class Drawn(val pixels: Bitmap) {
        private val side = (GridModule.UNIT * SCALE).toInt()

        /** The colour at a point of a square, in module units. */
        fun at(cell: Int, x: Float, y: Float): Color =
            Color(pixels.getPixel(((cell % 5 * GridModule.UNIT + x) * SCALE).toInt(), ((cell / 5 * GridModule.UNIT + y) * SCALE).toInt()))

        fun square(cell: Int): List<Color> = buildList {
            for (x in 0 until side) for (y in 0 until side) add(Color(pixels.getPixel(cell % 5 * side + x, cell / 5 * side + y)))
        }

        fun columnsWith(cell: Int, color: Color): List<Int> =
            (0 until side).filter { x -> (0 until side).any { y -> near(color, Color(pixels.getPixel(cell % 5 * side + x, cell / 5 * side + y))) } }

        fun squaresWith(color: Color): Set<Int> = (0 until 25).filter { cell -> square(cell).any { near(color, it) } }.toSet()
    }

    private fun friends(ground: GridGround, pictured: Boolean = true) = mapOf(
        ALONE to listOf(PresenceMark("ada", "A", ground.rosterColor(IdentityRoster.orange), isAcross = true, avatarUrl = "ada".takeIf { pictured })),
        TOGETHER to listOf(
            PresenceMark("cat", "C", ground.rosterColor(IdentityRoster.blue), isAcross = true, avatarUrl = "cat".takeIf { pictured }),
            PresenceMark("dov", "D", ground.rosterColor(IdentityRoster.teal), isAcross = false, avatarUrl = "dov".takeIf { pictured }),
        ),
        INITIAL to listOf(PresenceMark("bee", "B", ground.rosterColor(IdentityRoster.teal), isAcross = false)),
    )

    private fun draw(
        ground: GridGround,
        style: BoardMarkStyle,
        friends: Map<Int, List<PresenceMark>> = friends(ground),
        loaded: Boolean = true,
        picture: ImageBitmap = PICTURE,
        values: Map<Int, String> = emptyMap(),
        linked: Set<Int> = emptySet(),
        call: Boolean = false,
        mosaic: crossy.design.RGBColor? = null,
    ): Drawn {
        scenario?.close()
        isLoaded = loaded
        asked.clear()
        val word = GEOMETRY.wordCells(0, isAcross = true)
        val forward = SalienceFacts(on = true, live = true, cell = 0, word = word, linked = linked, friends = friends.size, called = emptySet()).decide()
        val avatars = RosterAvatars { url ->
            asks++
            asked += url
            picture.takeIf { isLoaded && url != null }
        }
        val orange = ground.rosterColor(IdentityRoster.orange)
        val called = if (!call) null else BoardFlare(
            word = GEOMETRY.wordCells(ALONE, isAcross = true), wash = orange,
            squares = mapOf(ALONE to FlareSquare(FlarePaint.solid(orange, ground), "A")),
        )
        val wash = mosaic?.let { MosaicWash(colors = mapOf(ALONE to it), startedAt = reactionNow() - 1.0) }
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
                        avatars = avatars,
                        flare = called,
                        flareFrame = {
                            draws++
                            flare
                        },
                        mosaic = wash,
                        reduceMotion = true,
                        salience = BoardSalience(forward) { 1f },
                        modifier = Modifier.size((5 * GridModule.UNIT).dp),
                    )
                }
            }
        }
        compose.waitForIdle()
        return Drawn(pixels())
    }

    private fun pixels(): Bitmap {
        val side = (5 * GridModule.UNIT * SCALE).roundToInt()
        val pixels = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
        scenario!!.onActivity {
            it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0).draw(Canvas(pixels))
        }
        return pixels
    }

    private fun assertColor(expected: Color, actual: Color) {
        if (!near(expected, actual)) assertEquals(Integer.toHexString(expected.toArgb()), Integer.toHexString(actual.toArgb()))
    }

    private companion object {
        const val SCALE = 4f
        const val ALONE = 10
        const val TOGETHER = 13
        const val INITIAL = 22

        /** On no ground, and nobody's colour. */
        val MAGENTA = Color(0xFFFF00FF)
        val PICTURE = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888).apply { eraseColor(MAGENTA.toArgb()) }.asImageBitmap()
        val GEOMETRY = GridGeometry(
            rows = 5, cols = 5, blocks = setOf(6, 8, 16, 18), circles = emptySet(), shadedCircles = emptySet(), numbers = mapOf(0 to 1, 2 to 2, 10 to 4),
        )

        fun near(a: Color, b: Color): Boolean {
            val (x, y) = a.toArgb() to b.toArgb()
            return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 3 }
        }
    }
}
