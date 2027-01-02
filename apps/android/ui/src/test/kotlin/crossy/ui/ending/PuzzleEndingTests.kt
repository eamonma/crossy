// When a solved puzzle's ending is shown, and what the finish waits for (PROTOCOL.md section 12, "Showing an ending"), on
// a clock of the test's own.

package crossy.ui.ending

import android.graphics.Typeface
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.copy.EnglishCopy
import java.io.IOException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PuzzleEndingTests {
    private val geometry = GridGeometry(rows = 3, cols = 3, blocks = setOf(4), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
    private val board = SolvedBoard(geometry, "CARAGTEN".mapIndexed { i, letter -> (if (i < 4) i else i + 1) to "$letter" }.toMap(), closest = 30)

    /** Nothing is drawn, and two letters light: 2,000 ms in all. */
    private val strip = Json.parseToJsonElement(
        """{"art":[],"strip":{"things":[],"boards":[{},{"ms":1500,"hold":500,"lit":{"cells":[0,1],"line":"CA"}}]}}""",
    )
    private var asked = 0

    @Before
    fun setUp() = EnglishCopy.install()

    private fun TestScope.ending(isPlain: Boolean = false, lessMotion: Boolean = false, ask: suspend () -> JsonElement?): PuzzleEnding {
        val source = EndingSource(ask = { asked++; ask() }, read = { null }, readFace = { Typeface.DEFAULT })
        return PuzzleEnding(source, backgroundScope, { board }, now = { currentTime / 1000.0 }, away = StandardTestDispatcher(testScheduler))
            .apply { want(isPlain, lessMotion, GridGround.STUDIO) }
    }

    private fun TestScope.pass(ms: Long) {
        advanceTimeBy(ms)
        runCurrent()
    }

    private val TestScope.now get() = currentTime / 1000.0

    @Test
    fun nothingIsAskedBeforeTheGameIsCompleted_INV6() = runTest {
        val ending = ending { strip }
        pass(60_000)
        assertEquals(0, asked)
        assertFalse(ending.replays)
        assertFalse(ending.holds)
        assertEquals("", ending.words)
    }

    @Test
    fun whoeverSawTheLastLetterSeesItOnce_andThenTheFinishGoesOn_PROTOCOL12() = runTest {
        val ending = ending { strip }
        ending.begin(landedAt = now, withTV = false)
        assertTrue(ending.holds)
        pass(PuzzleEnding.SETTLE - 1)
        assertNull("the last letter is seen first", ending.play)
        assertTrue("and the ending drawn meanwhile, unseen", ending.isReady)
        pass(1)
        assertEquals(EndingPlay(startedAt = 0.45, again = false, isStill = false), ending.play)
        assertEquals("CA", ending.words)
        pass(1_999)
        assertTrue(ending.holds)
        pass(1)
        assertNull(ending.play)
        assertFalse(ending.holds)
        assertNotNull("it is still there as it goes", ending.motion?.left)
        pass(3_000)
        assertNull(ending.motion)
        assertTrue(ending.replays)
        assertEquals(1, asked)
    }

    @Test
    fun withNoEndingTheFinishGoesOnAtOnce_PROTOCOL12() = runTest {
        val unknown = Json.parseToJsonElement("""{"art":[{"kit":"stars"}],"hologram":{"deep":true}}""")
        for (said in listOf(null, Json.parseToJsonElement("7"), unknown)) {
            asked = 0
            val ending = ending { said }
            ending.begin(landedAt = now, withTV = false)
            pass(0)
            assertFalse(ending.holds)
            pass(5_000)
            assertNull(ending.motion)
            assertFalse(ending.replays)
            assertEquals("a no is not asked again", 1, asked)
        }
    }

    @Test
    fun aRoomThatDoesNotAnswerIsAskedAgain() = runTest {
        val ending = ending { if (asked < 2) throw IOException() else strip }
        ending.begin(landedAt = now, withTV = false)
        pass(PuzzleEnding.RETRY)
        assertEquals(2, asked)
        assertNotNull(ending.play)

        asked = 0
        val silent = ending { throw IOException() }
        silent.begin(landedAt = now, withTV = false)
        pass(60_000)
        assertEquals(PuzzleEnding.TRIES, asked)
        assertFalse(silent.replays)
    }

    @Test
    fun whatIsLateIsNotWaitedFor_andIsThereToReplay_PROTOCOL12() = runTest {
        val ending = ending { delay(4_000); strip }
        ending.begin(landedAt = now, withTV = false)
        pass(PuzzleEnding.LATE - 1)
        assertTrue(ending.holds)
        pass(1)
        assertFalse(ending.holds)
        pass(10_000)
        assertNull("the finish has gone on", ending.motion)
        assertTrue(ending.replays)
        ending.replay()
        pass(PuzzleEnding.DRAWN)
        assertEquals(true, ending.play?.again)
    }

    @Test
    fun whoeverComesLaterIsShownNothingByItself_andCanReplay_PROTOCOL12() = runTest {
        val ending = ending { strip }
        ending.begin(landedAt = null, withTV = false)
        assertFalse(ending.holds)
        pass(10_000)
        assertTrue(ending.replays)
        assertNull(ending.motion)
        assertNull("and nothing is fetched", ending.piece)
        ending.replay()
        pass(PuzzleEnding.DRAWN)
        assertEquals(true, ending.play?.again)
        ending.aside()
        assertNull("the board has gone from its finish", ending.play)
        ending.replay()
        pass(PuzzleEnding.DRAWN)
        assertNotNull(ending.play)
    }

    @Test
    fun itCanBeSkippedFromItsFirstMoment_PROTOCOL12() = runTest {
        val ending = ending { strip }
        ending.begin(landedAt = now, withTV = false)
        pass(PuzzleEnding.SETTLE)
        ending.skip()
        assertNull(ending.play)
        assertFalse(ending.holds)
        ending.replay()
        pass(PuzzleEnding.DRAWN + 1_950)
        assertNotNull("what was to end the first does nothing to what follows", ending.play)
    }

    @Test
    fun plainGridShowsNone_andTheFinishDoesNotWait_PROTOCOL12() = runTest {
        val ending = ending(isPlain = true) { strip }
        ending.begin(landedAt = now, withTV = false)
        assertFalse(ending.holds)
        pass(5_000)
        assertNull(ending.motion)
        assertFalse(ending.replays)
        assertNull(ending.piece)
    }

    @Test
    fun plainGridPutOnWhileItPlaysTakesItAway() = runTest {
        val ending = ending { strip }
        ending.begin(landedAt = now, withTV = false)
        pass(PuzzleEnding.SETTLE)
        ending.want(isPlain = true, lessMotion = false, GridGround.STUDIO)
        assertNull(ending.play)
        assertFalse(ending.holds)
    }

    @Test
    fun withLessMotionItsLastMomentIsHeld_PROTOCOL12() = runTest {
        val ending = ending(lessMotion = true) { strip }
        ending.begin(landedAt = now, withTV = false)
        pass(PuzzleEnding.SETTLE)
        assertEquals(true, ending.play?.isStill)
        pass(PuzzleEnding.STILL.toLong() - 1)
        assertNotNull(ending.play)
        pass(1)
        assertNull(ending.play)
    }

    /** In a room with a TV no phone says a title before the TV does, whoever skipped. */
    @Test
    fun withATVTheTitlesCountFromWhenTheWholeEndingIsOver_PROTOCOL12() = runTest {
        for (withTV in listOf(true, false)) {
            val ending = ending { strip }
            ending.begin(landedAt = now, withTV = withTV)
            pass(PuzzleEnding.SETTLE + 300)
            ending.skip()
            assertEquals(if (withTV) 1.7 else 0.0, ending.titlesWait(now), 0.001)
        }
        val none = ending { null }
        none.begin(landedAt = now, withTV = true)
        pass(0)
        assertEquals(0.0, none.titlesWait(now), 0.001)
    }
}
