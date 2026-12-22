// The board making room, through the real RoomScreen (design/solve/SALIENCE.md): the wait and the legs
// on the room's own clock, a quiet room drawn the same with the rule on and off, the finish, and a call
// that arrives while the board is back. The board is drawn under Robolectric's native graphics and read
// back as pixels; time passes only when the test says so.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ServerMessage
import crossy.protocol.SyncMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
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
import crossy.protocol.Role as SeatRole

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SalienceRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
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
    fun theBoardStepsBackOnceTheClueHasStood300Milliseconds_andEasesDown_Y2_Y12_Y13() {
        open()
        val rest = puck()
        next()
        // The resting tint comes with the cursor; nothing else has moved.
        assertColor(linked(0.07f), at(LINKED))
        assertColor(rest, puck())
        step(250)
        assertColor(rest, puck())
        step(180)
        val onTheWay = puck()
        assertFalse(near(rest, onTheWay))
        assertFalse(near(half(rest), onTheWay))
        step(200)
        assertColor(half(rest), puck())
        assertColor(linked(0.20f), at(LINKED))
        step(5_000)
        assertColor(half(rest), puck())
    }

    @Test
    fun aClueOnlyPassedThroughChangesNothing_Y12() {
        open()
        val rest = puck()
        next()
        step(150)
        next()
        for (i in 1..12) {
            step(64)
            assertColor(rest, puck())
        }
    }

    @Test
    fun leavingTheClueTheTintGoesWithTheCursor_andFriendsComeBackAfterTheWait_Y12_Y14() {
        open()
        val rest = puck()
        next()
        step(1_000)
        next()
        assertColor(GROUND.board.cell.toColor(), at(LINKED))
        assertColor(half(rest), puck())
        step(200)
        assertColor(half(rest), puck())
        step(500)
        assertColor(rest, puck())
    }

    @Test
    fun aQuietRoomIsDrawnTheSameWithTheRuleOnAndOff_onAnyClue_Y5() {
        val boards = listOf(false, true).map { on ->
            open(friends = false, makesRoom = on)
            buildList {
                add(board())
                next()
                step(1_000)
                add(board())
            }
        }
        for ((off, on) in boards[0].zip(boards[1])) assertTrue(off.sameAs(on))
    }

    @Test
    fun offTheBoardKeepsItsRestingTint_andNothingStepsBack_Y4() {
        open(makesRoom = false)
        val rest = puck()
        next()
        step(1_000)
        assertColor(rest, puck())
        assertColor(linked(0.07f), at(LINKED))
    }

    @Test
    fun turnedOffInAnOpenRoomTheBoardIsWholeAtOnce_Y15() {
        open()
        val rest = puck()
        next()
        step(1_000)
        assertColor(half(rest), puck())
        val back = puck()
        compose.runOnIdle { makesRoom.value = false }
        // The first frame that shows any change shows the whole of it: no wait and no leg.
        var frames = 0
        while (near(back, puck())) {
            check(frames++ < 6) { "the board never came back" }
            step(16)
        }
        assertColor(rest, puck())
        assertColor(linked(0.07f), at(LINKED))
    }

    @Test
    fun theLastFriendLeavingWaitsLikeAnyOtherChange_andAnEndedGameDoesNot_Y15_Y19() {
        val store = open()
        next()
        step(1_000)
        receive { store.receive(ServerMessage.Sync(SyncMessage(state(store, friends = false)))) }
        assertColor(linked(0.20f), at(LINKED))
        step(1_000)
        assertColor(linked(0.07f), at(LINKED))

        val ending = open()
        val rest = puck()
        next()
        step(1_000)
        assertColor(half(rest), puck())
        receive { ending.receive(ServerMessage.Sync(SyncMessage(state(ending, status = GameStatus.ABANDONED)))) }
        assertColor(rest, puck())
        assertColor(linked(0.07f), at(LINKED))
    }

    @Test
    fun aCallRunsToItsOwnDepthOnItsOwnTime_andTheBoardReturnsToWhereTheClueHasIt_Y17_Y18() {
        // The plain paper shows the call's duck and nothing of the linked clue, so it is the call's clock.
        val runs = listOf(false, true).map { on ->
            val store = open(makesRoom = on)
            val rest = puck()
            next()
            step(1_000)
            receive { store.receive(ServerMessage.Flare(FlareNotice("jun", CALLED, Direction.DOWN))) }
            val paper = buildList { repeat(70) { step(16); add(at(PLAIN).toArgb()) } }
            assertTrue("the call ducked the paper", paper.any { !near(Color(it), GROUND.board.cell.toColor()) })
            assertColor(if (on) half(rest) else rest, puck())
            paper
        }
        assertEquals(runs[0], runs[1])
    }

    // --- Harness ---

    /** The setting as the room reads it. */
    private val makesRoom = androidx.compose.runtime.mutableStateOf(true)

    private fun open(friends: Boolean = true, makesRoom: Boolean = true): GameStore {
        scenario?.close()
        this.makesRoom.value = makesRoom
        compose.mainClock.autoAdvance = true
        val store = GameStore()
        store.receive(
            ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, SeatRole.SOLVER), state(store, friends))),
        )
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GROUND) {
                    RoomScreen(
                        store = store,
                        puzzle = PUZZLE,
                        roomName = "Salience",
                        flareClock = { compose.mainClock.currentTime / 1000.0 },
                        makesRoom = this@SalienceRoomTests.makesRoom.value,
                    )
                }
            }
        }
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        step(1_500)
        return store
    }

    private fun step(millis: Long) {
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    private fun receive(event: () -> Unit) {
        compose.runOnIdle(event)
        step(32)
    }

    /** The next clue: 1 Across names nothing, 2 Across names the last word, 3 Across names nothing. */
    private fun next() {
        val from = cursor()
        compose.onNode(hasContentDescription(Copy.solve.nextClue) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            .performClick()
        // A press takes a few frames to become a move; time counts from the frame that shows it.
        var frames = 0
        while (cursor() == from) {
            check(frames++ < 20) { "the cursor never moved" }
            step(16)
        }
    }

    private fun cursor(): String? =
        compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = SIDE, rows = SIDE)))
            .fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.StateDescription) { null }

    private fun bounds(): Rect =
        compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = SIDE, rows = SIDE))).fetchSemanticsNode().boundsInRoot

    private fun screen(): Bitmap {
        var pixels: Bitmap? = null
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return pixels!!
    }

    private fun board(): Bitmap = bounds().let {
        Bitmap.createBitmap(screen(), it.left.toInt(), it.top.toInt(), it.width.toInt(), it.height.toInt())
    }

    /** The colour at a point of a square, in module units, clear of numbers and marks by default. */
    private fun at(cell: Int, x: Float = 10f, y: Float = 26f): Color {
        val frame = bounds()
        val unit = frame.width / SIDE / GridModule.UNIT
        return Color(
            screen().getPixel(
                (frame.left + (cell % SIDE * GridModule.UNIT + x) * unit).toInt(),
                (frame.top + (cell / SIDE * GridModule.UNIT + y) * unit).toInt(),
            ),
        )
    }

    /** Jun's puck, left of its initial. */
    private fun puck(): Color = at(FRIEND, 26.4f, 30f)

    private fun half(puck: Color): Color {
        val coat = puck.copy(alpha = BoardMarkStyle.TINT.teammateAlpha / 2).compositeOver(GROUND.board.cell.toColor())
        return puck.copy(alpha = 0.5f).compositeOver(coat)
    }

    private fun linked(alpha: Float): Color = TINT.toColor().copy(alpha = alpha).compositeOver(GROUND.board.cell.toColor())

    private fun near(a: Color, b: Color): Boolean {
        val (x, y) = a.toArgb() to b.toArgb()
        return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 2 }
    }

    private fun assertColor(expected: Color, actual: Color) {
        if (!near(expected, actual))
            assertEquals(Integer.toHexString(expected.toArgb()), Integer.toHexString(actual.toArgb()))
    }

    private fun state(store: GameStore, friends: Boolean = true, status: GameStatus = GameStatus.ONGOING) = Board(
        seq = store.render.value.seq + 1,
        status = status,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = if (status == GameStatus.ABANDONED) "2026-12-22T10:00:00Z" else null,
        cells = List(SIDE * SIDE) { Cell(null, null) },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = PEOPLE,
        cursors = if (friends) listOf(Cursor("jun", FRIEND, Direction.ACROSS)) else emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private companion object {
        const val SELF = "me"
        const val SIDE = 9
        val GROUND = GridGround.STUDIO

        /** The viewer's colour, as the room gives it. */
        val PEOPLE = listOf(
            Participant(SELF, "You", "#6F66D4", SeatRole.SOLVER, connected = true),
            Participant("jun", "Jun", "#DE5722", SeatRole.SOLVER, connected = true),
        )
        val TINT = Presence.selfColor(PEOPLE, SELF, GROUND)

        /** Jun on the fifth row; the linked entry is the last row; the call is down the last column. */
        const val FRIEND = 4 * SIDE + 3
        const val LINKED = 8 * SIDE + 4
        const val PLAIN = 5 * SIDE + 5
        const val CALLED = 2 * SIDE + 8

        /** An open square nine by nine, nine across words over nine down. */
        val PUZZLE = ClientPuzzle(
            rows = SIDE,
            cols = SIDE,
            blocks = emptyList(),
            circles = emptyList(),
            clues = Clues(
                across = (0 until SIDE).map { r ->
                    val number = if (r == 0) 1 else SIDE + r
                    Clue(number, if (r == 1) "See 17-Across" else "Plain", List(SIDE) { r * SIDE + it })
                },
                down = (0 until SIDE).map { c -> Clue(c + 1, "Plain", List(SIDE) { it * SIDE + c }) },
            ),
        )
    }
}
