// A finish that lands while somebody is in the room, whole and through the real RoomScreen (design/post-game/ENDGAME.md
// sections 3 and 5.9): what is drawn, felt and heard, in which order, and that none of it comes again. What comes of the
// network comes when the test says so. What a puzzle ends with is RoomEndingTests', and a room that is opened finished
// OpensFinishedTests'.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameEnding
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.PlayerConnectedMessage
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.protocol.WireValue
import crossy.store.GameStore
import crossy.store.endgame.OpeningSlot
import crossy.store.endgame.RoomOpening
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.CrewsStandIn
import crossy.ui.finishsound.LocalFinishPlayer
import crossy.ui.finishsound.ToldPlayer
import crossy.ui.pictures.RoomDressing
import java.time.Duration
import java.time.Instant
import kotlin.math.abs
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.JsonElement
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
// The bloom lives by `reactionNow`, which Robolectric gives the phone's own clock only where it is asked to. The test moves it.
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi", instrumentedPackages = ["crossy.ui.ReactionModelKt"])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LiveFinishTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private val player = ToldPlayer()
    private val felt = mutableListOf<SolveHaptic>()
    private var exits = 0
    private var seq = 1

    /** What the room asks for at a finish, answered when the test says so. */
    private val ending = CompletableDeferred<JsonElement?>()
    private val picks = CompletableDeferred<RouteResult<PicksResponse>>()
    private var block = BLOCK
    private var people = listOf("ann" to "Ann", "bo" to "Bo")
    private var played: RouteResult<KeystrokesResponse> = RouteResult.Absent
    private val analysis = CompletableDeferred<RoomAnalysis?>()

    /** Where the board stands, in a room being solved and in the one that finished. */
    private lateinit var board: Rect

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            felt += haptic
        }

        override fun keyTick() = Unit
    }

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    // MARK: The titles' ceremony (ENDGAME.md section 5.9)

    /** The room waits to hear what its puzzle ends with, and its titles are there before that. */
    @Test
    fun theTitlesComeBeforeTheFinish_andItsCeremonyIsPlayed() {
        open()
        finish()
        picks.complete(titled())
        step(300)
        assertEquals("the finish waits", 0, player.plays)
        ending.complete(null)
        isGivenWithACeremony()
    }

    @Test
    fun theTitlesComeAfterTheFinish_andItsCeremonyIsPlayed() {
        open()
        finish()
        ending.complete(null)
        step(300)
        assertEquals(1, player.plays)
        picks.complete(titled())
        isGivenWithACeremony()
    }

    /** The bar takes no touch, the sound has been heard once, and the next puzzle is offered when it is over. */
    private fun isGivenWithACeremony() {
        step(4_000)
        assertEquals("heard once", 1, player.plays)
        assertEquals("felt once", 1, felt.count { it == SolveHaptic.COMPLETION })
        leave()
        assertEquals("nobody steps out of it", 0, exits)
        assertFalse("nothing is offered over it", isOffered())
        until { isOffered() }
        leave()
        assertEquals(1, exits)
        assertTrue("and the title stays on the page", isCredited())
    }

    /** Somebody asked to watch the replay, and the room turned out to have a letter to go. Nothing is played over what they
     *  came for. */
    @Test
    fun aRoomOpenedToWatchItsReplayHasNoCeremony() {
        open(opening = RoomOpening.REPLAY)
        ending.complete(null)
        picks.complete(titled())
        finish()
        step(4_500)
        assertTrue(isCredited())
        assertTrue(isOffered())
        leave()
        assertEquals(1, exits)
    }

    /** The ceremony that began for somebody alone is theirs to its end. */
    @Test
    fun whoeverComesInTheMiddleChangesNothingOfIt() {
        people = listOf("ann" to "Ann")
        open()
        picks.complete(titled())
        ending.complete(null)
        finish()
        step(4_500)
        compose.runOnIdle { store.receive(ServerMessage.PlayerConnected(PlayerConnectedMessage("bo", "Bo", RoomColour.wire(5), Role.SOLVER))) }
        fun says(words: String) = listOf(hasContentDescription(words, substring = true), hasText(words, substring = true)).any { compose.onAllNodes(it, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }
        until { says(Copy.endgame.reveal.closing.solo) || says(Copy.endgame.reveal.closing.room) }
        assertTrue(says(Copy.endgame.reveal.closing.solo))
    }

    /** The first answer said that the room was over, and the welcome that it was not. What the page offered then is not
     *  there when the finish comes, until its titles have been given. */
    @Test
    fun aFirstWordThatWasWrongOffersNothingOverTheFinish_INV3() {
        picks.complete(titled())
        played = RouteResult.Ok(whole())
        open(first = GameEnding.Completed("2026-12-22T19:58:00.000Z"))
        step(1_000)
        assertTrue("as a room that is over does", isOffered())
        compose.runOnIdle { store.receive(welcome(GameStatus.ONGOING)) }
        step(600)
        finish()
        ending.complete(null)
        isGivenWithACeremony()
    }

    /** They saw it and left, and the room is as it came to rest. */
    @Test
    fun somebodyComesBackToAFinishedRoom_andNothingIsPlayedAgain() {
        open()
        finish()
        picks.complete(titled())
        ending.complete(null)
        until { isOffered() }
        // A board nobody saw being solved waits to hear whose squares are whose (FinishedOpening).
        analysis.complete(null)
        open(again = true)
        step(4_000)
        leave()
        assertEquals("the room can be left at once", 1, exits)
        assertTrue(isCredited())
        until { isOffered() }
        assertEquals(1, player.plays)
        assertEquals(1, felt.count { it == SolveHaptic.COMPLETION })
    }

    /** With no play log the colours are the analysis's. Until it has come the board has no letters, and the page says nothing. */
    @Test
    fun whoeverComesBackHearsNothingOfAFinishWhoseBoardStillWaits() {
        open()
        picks.complete(RouteResult.Ok(PicksResponse(emptyList(), titles = null)))
        ending.complete(null)
        finish()
        open(again = true)
        step(1_500)
        assertFalse(isOffered())
        analysis.complete(RoomAnalysis(mapOf(0 to "ann", 1 to "bo")))
        step(600)
        assertTrue(isOffered())
    }

    /** The connection was lost over the finish, and is back long after every other screen's ceremony. */
    @Test
    fun whoeverHearsOfTheFinishLongAfterIt_hasNoCeremony() {
        open()
        compose.runOnIdle { store.connectionLost() }
        picks.complete(titled())
        ending.complete(null)
        compose.runOnIdle { store.receive(welcome(GameStatus.COMPLETED, completedAt = Instant.now().minusSeconds(3_600).toString())) }
        step(4_500)
        assertTrue(isCredited())
        assertTrue(isOffered())
        leave()
        assertEquals(1, exits)
    }

    // MARK: Once each (INV-3)

    private fun given() = player.plays to felt.count { it == SolveHaptic.COMPLETION }

    /** The room never says whether there is an ending, and the finish goes on without it. */
    @Test
    fun anEndingThatNeverComesHoldsTheFinishForAWhile_andItIsPlayedOnce() {
        open()
        picks.complete(titled())
        finish()
        step(1_000)
        assertEquals("it waits", 0 to 0, given())
        assertFalse(isCredited())
        step(1_000)
        assertEquals(1 to 1, given())
        until { isOffered() }
        ending.complete(null)
        step(2_000)
        assertEquals(1 to 1, given())
    }

    /** They heard the last letter land. What a snapshot says after it, which is not who wrote what, takes nothing of it back. */
    @Test
    fun aConnectionLostWhileTheFinishWaitsTakesNothingFromIt() {
        open()
        picks.complete(RouteResult.Absent)
        finish()
        compose.runOnIdle { store.connectionLost() }
        step(300)
        compose.runOnIdle { store.receive(welcome(GameStatus.COMPLETED, completedAt = now())) }
        step(300)
        assertEquals("it still waits", 0 to 0, given())
        ending.complete(null)
        step(1_500)
        assertEquals(1 to 1, given())
        assertTrue(isAwake())
    }

    @Test
    fun aConnectionLostWhileItPlays_playsNothingTwice() {
        open()
        picks.complete(titled())
        ending.complete(null)
        finish()
        step(1_000)
        assertEquals(1 to 1, given())
        compose.runOnIdle { store.connectionLost() }
        step(1_000)
        compose.runOnIdle { store.receive(welcome(GameStatus.COMPLETED, completedAt = now())) }
        step(4_000)
        leave()
        assertEquals("the ceremony goes on", 0, exits)
        until { isOffered() }
        assertEquals(1 to 1, given())
    }

    /** They left while it played. It is over for them, and the page is there at once. */
    @Test
    fun whoeverLeavesInTheMiddleComesBackToAFinishedRoom() {
        open()
        picks.complete(titled())
        ending.complete(null)
        analysis.complete(RoomAnalysis(mapOf(0 to "ann", 1 to "bo")))
        finish()
        step(1_200)
        open(again = true)
        step(300)
        assertTrue(isCredited())
        assertTrue(isOffered())
        step(4_000)
        assertEquals(1 to 1, given())
        leave()
        assertEquals(1, exits)
    }

    @Test
    fun withLessMotionTheFinishIsHeardAndFeltAsEver() {
        lessMotion()
        open()
        picks.complete(titled())
        ending.complete(null)
        finish()
        step(1_200)
        assertEquals(1 to 1, given())
        assertEquals("nothing says who yet", Tints(ann = false, bo = false), tints())
        until { isOffered() }
        assertTrue(isCredited())
        assertEquals(1 to 1, given())
    }

    /** The TV plays the piece for everybody, and has the names to say. */
    @Test
    fun withATVInTheRoomTheFinishIsFeltHereAndHeardThere() {
        open(screens = 1)
        picks.complete(titled())
        ending.complete(null)
        finish()
        step(4_000)
        assertEquals(0 to 1, given())
        assertFalse("nobody is named before the TV does", isCredited())
        until { isOffered() }
        assertTrue(isCredited())
        assertEquals(0 to 1, given())
    }

    // MARK: What is drawn of it (ENDGAME.md section 3)

    /** Everything round the board is empty until the finish begins, from the first frame that the board is solved in. */
    @Test
    fun whileTheFinishWaitsNothingIsRoundTheBoard_inAnyFrame() {
        fun actions() = compose.onAllNodes(hasText(Copy.solve.clueList.title)).fetchSemanticsNodes().size
        open()
        fill(LAST)
        compose.runOnIdle { store.receive(ServerMessage.GameCompleted(GameCompletedMessage(++seq, now(), Stats(60, 24, 2, 0)))) }
        assertEquals(List(30) { 0 }, List(30) { step(16); actions() })
        ending.complete(null)
        step(64)
        assertEquals(1, actions())
    }

    /** The board takes the colours of whoever solved it. */
    @Test
    fun withNoTitlesTheBoardBloomsInItsSolversColours() {
        open()
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        assertEquals("a solve is in ink", Tints(ann = false, bo = false), tints())
        finish()
        step(1_200)
        assertEquals(Tints(ann = true, bo = true), tints())
    }

    /** Nothing says who while there is something to say. */
    @Test
    fun withTitlesTheBoardSaysNobodysColour() {
        open()
        finish()
        picks.complete(titled())
        ending.complete(null)
        step(1_200)
        assertEquals(Tints(ann = false, bo = false), tints())
    }

    @Test
    fun withATVInTheRoomThisBoardSaysNobodysColour() {
        open(screens = 1)
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        finish()
        step(1_200)
        assertEquals(Tints(ann = false, bo = false), tints())
    }

    /** The log says who was there last. Who was right first is known a moment later, and is whose square it is. */
    @Test
    fun theBloomIsInTheColoursOfWhoeverWasRightFirst_onceThatIsKnown() {
        open()
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        finish()
        step(700)
        assertEquals(Tints(ann = true, bo = true), tints())
        analysis.complete(RoomAnalysis((0 until 25).filter { it != BLOCK }.associateWith { "bo" }))
        step(500)
        assertEquals(Tints(ann = false, bo = true), tints())
    }

    @Test
    fun confettiFallsOnce_andWithLessMotionNotAtAll() {
        open()
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        assertEquals(0, confetti())
        finish()
        step(1_200)
        assertTrue("${confetti()}", confetti() > 60)
        step(6_000)
        open(again = true)
        step(1_200)
        assertEquals(0, confetti())
        lessMotion()
        open()
        finish()
        step(1_200)
        assertEquals(0, confetti())
    }

    // MARK: What is asked (ENDGAME.md section 3)

    /** The bay never shows one form and then another. */
    @Test
    fun theReplayIsThereWithBothAnswers_andNotWithOne() {
        played = RouteResult.Ok(whole())
        open()
        ending.complete(null)
        finish()
        step(4_000)
        val play = compose.onNode(hasContentDescription(Copy.endgame.play.start))
        play.assertDoesNotExist()
        picks.complete(RouteResult.Ok(PicksResponse(emptyList(), null)))
        step(600)
        play.assertExists()
    }

    /** The ceremony ends on how long it took, which only the play log says to the second. */
    @Test
    fun theCeremonyEndsOnHowLongItTook() {
        played = RouteResult.Ok(whole())
        open()
        finish()
        picks.complete(titled())
        ending.complete(null)
        until {
            listOf(hasContentDescription("24 seconds", substring = true), hasText("24 seconds", substring = true)).any { compose.onAllNodes(it, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }
        }
        assertFalse("while it still plays", isOffered())
    }

    /** What the reader was like is said of their own squares, which are lit as the finish ends. Somebody who comes back reads it
     *  over a board with nobody lit. */
    @Test
    fun theReadersOwnSquaresAreLitAtAFinishTheySaw() {
        played = RouteResult.Ok(whole())
        analysis.complete(RoomAnalysis(mapOf(0 to "ann", 1 to "bo")))
        picks.complete(RouteResult.Ok(PicksResponse(emptyList(), null, listOf("ann", "bo").map { WirePersonality(it, "wanderer", WireSentence("wanderer.name", emptyMap()), WireSentence("wanderer.lineAll", emptyMap())) })))
        ending.complete(null)
        fun first(): Int {
            step(14_000)
            val page = compose.onNode(hasContentDescription("squares in place", substring = true)).fetchSemanticsNode().boundsInRoot
            return picture().getPixel((page.left + page.width / 5 * 0.12f).toInt(), (page.top + page.height / 5 * 0.88f).toInt())
        }
        open()
        finish()
        val seen = first()
        open(again = true)
        assertNotEquals(seen, first())
    }

    /** Two were there, and one of them had every square right first. */
    @Test
    fun theTimeSaysWhoSolvedIt_onceThatIsKnown() {
        open()
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        finish()
        step(600)
        fun says(company: String) = compose.onAllNodes(hasContentDescription(Copy.room.clock.solved(company = company, time = "1:00"))).fetchSemanticsNodes().isNotEmpty()
        assertTrue(says("together"))
        analysis.complete(RoomAnalysis((0 until 25).filter { it != BLOCK }.associateWith { "bo" }))
        step(600)
        assertTrue(says("solo"))
    }

    // MARK: Crosstopher

    @Test
    fun theBlackSquareBesideTheLastLetterWakes_onceAndOnlyAtAFinishSeen() {
        open()
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        assertFalse(isAwake())
        finish()
        step(1_500)
        assertTrue(isAwake())
        step(12_000)
        assertFalse("his look is over", isAwake())
        open(again = true)
        step(1_500)
        assertFalse(isAwake())
    }

    /** Half way, he glances at the word that got there, and not again in the same game. */
    @Test
    fun heGlancesAtHalfWay_andNotAgainForWhoeverComesBack() {
        open(filled = 0..10)
        fill(11)
        step(500)
        assertTrue(isAwake())
        step(4_000)
        assertFalse(isAwake())
        compose.runOnIdle { store.receive(ServerMessage.CellSet(CellSetMessage(++seq, 11, null, "ann", "c$seq", now()))) }
        open(again = true)
        fill(11)
        step(500)
        assertFalse("once in a game", isAwake())
    }

    /** A glance is short, and a finish does not wait for its end. */
    @Test
    fun aFinishCutsHisGlanceShort() {
        open(filled = 0..18)
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        fill(19)
        step(400)
        assertTrue("three quarters", isAwake())
        finish()
        step(1_500)
        assertTrue("a glance is over by now", isAwake())
    }

    @Test
    fun withLessMotionHeSleeps() {
        lessMotion()
        open(filled = 0..10)
        picks.complete(RouteResult.Absent)
        ending.complete(null)
        fill(11)
        step(400)
        assertFalse(isAwake())
        compose.runOnIdle { store.receive(welcome(GameStatus.ONGOING)) }
        finish()
        step(1_500)
        assertFalse(isAwake())
    }

    /** The replay lands the last letter again, and he wakes again, each time. */
    @Test
    @Config(instrumentedPackages = ["crossy.ui.PlayController"])
    fun heWakesAgainWhereTheReplayLandsTheLastLetter() {
        played = RouteResult.Ok(whole())
        open()
        picks.complete(RouteResult.Ok(PicksResponse(emptyList(), null)))
        ending.complete(null)
        finish()
        step(14_000)
        repeat(2) {
            board = compose.onNode(hasContentDescription("squares in place", substring = true)).fetchSemanticsNode().boundsInRoot
            assertFalse(isAwake())
            compose.onNode(hasContentDescription(Copy.endgame.play.start)).performTouchInput { down(center); up() }
            until { isAwake() }
            step(12_000)
        }
    }

    /** The finished board is larger than the one that blooms, and he is the whole of his square on both. In a corner, the
     *  size of the one on the other would leave some of it uncovered. */
    @Test
    @Config(instrumentedPackages = ["crossy.ui.PlayController"])
    fun heIsAllOfHisSquare_onTheBoardThatBlooms_andOnTheFinishedOne() {
        block = 24
        played = RouteResult.Ok(whole())
        open()
        picks.complete(RouteResult.Ok(PicksResponse(emptyList(), null)))
        ending.complete(null)
        val solving = black()
        finish()
        step(1_500)
        assertEquals(0, black())
        step(12_500)
        assertTrue("$solving and ${black()}", solving in 1..<black())
        compose.onNode(hasContentDescription(Copy.endgame.play.start)).performTouchInput { down(center); up() }
        until { black() == 0 }
    }

    // MARK: Harness

    private fun open(again: Boolean = false, filled: IntRange = 0..24, screens: Int = 0, opening: RoomOpening = RoomOpening.ROOM, first: GameEnding? = null) {
        scenario?.close()
        if (!again) {
            games += 1
            seq = 1
            store = GameStore()
            if (first == null) store.receive(welcome(GameStatus.ONGOING, filled, screens)) else {
                store.seedRoster(seats())
                store.seed(first)
            }
        }
        val crews = CrewsModel(CrewsStandIn(), scope).also {
            it.stand(CrewsScreen.Room("g"))
            it.account("ann", listOf("crews"))
            it.inFront(true)
        }
        val game = "live-finish-$games"
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalFinishPlayer provides { player }) {
                    CrossyTheme(GridGround.STUDIO) {
                        RoomScreen(
                            store, puzzle(block), "Room", onExit = { exits++ }, haptics = hand, gameId = game, me = "ann",
                            endgame = remember { EndgameHost(keystrokes = { played }, picks = { picks.await() }, opening = OpeningSlot(opening)) },
                            fetchAnalysis = { analysis.await() },
                            dressing = remember { RoomDressing(readPicture = { null }, askEnding = { ending.await() }) },
                            crewFinish = remember { CrewFinishRoom(crews, game, "Tuesday Mini", CrewRoom(), onNext = {}, onCrew = {}) },
                        )
                    }
                }
            }
        }
        compose.mainClock.autoAdvance = false
        step(600)
        val grid = compose.onAllNodes(hasContentDescription(Copy.solve.grid.name(cols = 5, rows = 5))).fetchSemanticsNodes().firstOrNull()?.boundsInRoot ?: return
        val side = minOf(grid.width, grid.height)
        board = Rect(grid.center - Offset(side / 2, side / 2), Size(side, side))
    }

    private fun welcome(status: GameStatus, filled: IntRange = 0..24, screens: Int = 0, completedAt: String? = null) = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER),
            Board(
                seq = seq, status = status, firstFillAt = null, completedAt = completedAt, abandonedAt = null,
                cells = List(25) { if (it in filled && it != block && (it != LAST || status == GameStatus.COMPLETED)) Cell("A", if (it % 5 < 2) "ann" else "bo") else Cell(null, null) },
                checkedWrongCells = emptyList(), checkCount = 0,
                participants = seats(),
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
            ),
        ),
    )

    private fun seats() = people.mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i * 5), Role.SOLVER, connected = true) }

    private fun now() = Instant.now().toString()

    private fun fill(cell: Int) = compose.runOnIdle { store.receive(ServerMessage.CellSet(CellSetMessage(++seq, cell, "A", "bo", "c$seq", now()))) }

    /** The last letter lands. */
    private fun finish() {
        fill(LAST)
        compose.runOnIdle { store.receive(ServerMessage.GameCompleted(GameCompletedMessage(++seq, now(), Stats(60, 24, 2, 0)))) }
        step(64)
    }

    /** Every letter as it was written, the last one last. */
    private fun whole() = KeystrokesResponse(
        24.0, ((0 until 25).filter { it != block && it != LAST } + LAST).mapIndexed { i, cell -> EndgameKeystroke(cell, if (i % 2 == 0) "ann" else "bo", "A", i.toDouble(), correct = true, first = true) }, emptyList(),
    )

    private fun titled(): RouteResult<PicksResponse> = RouteResult.Ok(
        PicksResponse(
            emptyList(),
            WireTitles(
                listOf(
                    WireTitle(
                        "sprinter", listOf("ann"), 3.0, listOf(0, 1), WireSentence("sprinter.name", emptyMap()),
                        WireSentence("sprinter.line", mapOf("count" to WireValue.Count(2), "amount" to WireValue.Numeral(2), "span" to WireValue.Duration(3.0))),
                    ),
                ),
            ),
        ),
    )

    private fun lessMotion() {
        val resolver = ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver
        Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
    }

    /** In frames, on the test's clock and the phone's own at once. */
    private fun step(millis: Long) {
        var left = millis
        while (left > 0) {
            val by = minOf(left, 48)
            compose.mainClock.advanceTimeBy(by)
            shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMillis(by))
            left -= by
        }
        compose.waitForIdle()
    }

    private fun until(isSo: () -> Boolean) {
        repeat(200) {
            if (isSo()) return
            step(240)
        }
        throw AssertionError("it never was")
    }

    private fun isCredited() =
        listOf(hasContentDescription("sprinter", substring = true, ignoreCase = true), hasText("sprinter", substring = true, ignoreCase = true))
            .any { compose.onAllNodes(it, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }
    private fun isOffered() = compose.onAllNodes(hasText(Copy.crews.finish.keep)).fetchSemanticsNodes().isNotEmpty()

    /** A finger on the way out. */
    private fun leave() {
        compose.onNode(hasContentDescription(Copy.room.back)).performTouchInput { down(center); up() }
        step(64)
    }

    private fun picture(): Bitmap {
        lateinit var picture: Bitmap
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
        }
        return picture
    }

    private fun channels(colour: Int) = listOf(16, 8, 0).map { colour shr it and 0xFF }
    private fun spread(colour: Int) = channels(colour).let { it.max() - it.min() }

    /** Whose colours the board wears: a violet one and a blue one. */
    private data class Tints(val ann: Boolean, val bo: Boolean)

    /** Read under the black square, where no cursor is. */
    private fun tints(): Tints {
        val all = picture()
        var (anns, bos) = 0 to 0
        for (y in (board.center.y + board.height * 0.12f).toInt() until (board.bottom - board.height * 0.06f).toInt()) for (x in 0 until all.width) {
            val (red, green, blue) = channels(all.getPixel(x, y))
            if (blue - minOf(red, green) < 25) continue
            if (red > green + 8) anns++ else if (green > red + 8) bos++
        }
        return Tints(ann = anns > 3_000, bo = bos > 3_000)
    }

    /** How much of somebody's colour is under the board, where nothing else is while it blooms. */
    private fun confetti(): Int {
        val all = picture()
        return (board.bottom.toInt() + 12 until all.height - 90).sumOf { y -> (0 until all.width).count { x -> spread(all.getPixel(x, y)) > 60 } }
    }

    /** The black square is not only black: he has his eyes open. */
    private fun isAwake(): Boolean {
        val all = picture()
        val side = board.width / 5
        val left = board.left + BLOCK % 5 * side
        val top = board.top + BLOCK / 5 * side
        val black = GridGround.STUDIO.board.block.let { listOf(it.red, it.green, it.blue) }
        val eyes = (6 until side.toInt() - 6).sumOf { x ->
            (6 until side.toInt() - 6).count { y -> channels(all.getPixel((left + x).toInt(), (top + y).toInt())).zip(black).any { (a, b) -> abs(a - b) > 90 } }
        }
        return eyes > 40
    }

    /** How much of the board is a black square's own black. */
    private fun black(): Int {
        val all = picture()
        val black = GridGround.STUDIO.board.block.let { listOf(it.red, it.green, it.blue) }
        return (board.top.toInt() - 20 until board.bottom.toInt() + 30).sumOf { y -> (0 until all.width).count { x -> channels(all.getPixel(x, y)) == black } }
    }

    private companion object {
        /** A game's milestones are spent for as long as the app runs. */
        var games = 0
        const val BLOCK = 12
        const val LAST = 13

        fun puzzle(block: Int) = ClientPuzzle(
            rows = 5, cols = 5, blocks = listOf(block), circles = emptyList(),
            clues = Clues(
                across = listOf(0, 1, 3, 4).map { row -> Clue(row + 1, "Across $row", List(5) { row * 5 + it }) } + listOf(Clue(8, "Left", listOf(10, 11)), Clue(9, "Right", listOf(13, 14))),
                down = listOf(0, 1, 3, 4).map { col -> Clue(col + 11, "Down $col", List(5) { it * 5 + col }) } + listOf(Clue(18, "Over", listOf(2, 7)), Clue(19, "Under", listOf(17, 22))),
            ),
        )
    }
}
