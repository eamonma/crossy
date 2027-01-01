// A finished room as somebody who came later sees it (ENDGAME.md section 3), the remote's two ways back
// (iOS RoomOutFaces), and what stands at the room's edges at the largest text. Drawn for real under
// Robolectric's native graphics.

package crossy.ui

import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.platform.testTag
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.party.LogRowKind
import crossy.party.WordDirection
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PlaybackState
import crossy.protocol.Role
import crossy.protocol.RoomPlayback
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.protocol.WirePick
import crossy.store.GameStore
import crossy.store.PartyFrame
import crossy.store.endgame.Chip
import crossy.store.endgame.EndgameData
import crossy.store.endgame.PlayState
import crossy.store.endgame.PlayerEvent
import crossy.store.endgame.RowWord
import crossy.store.endgame.Touch
import crossy.ui.copy.Copy
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.MainScope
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FinishedRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
        crossy.ui.copy.CopyRuntime.install(context)
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun show(fontScale: Float = 1f, ground: GridGround = GridGround.STUDIO, content: @Composable () -> Unit) {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) { CrossyTheme(ground) { content() } }
            }
        }
        compose.waitForIdle()
    }

    // MARK: Somebody who came after the finish

    private val roster = listOf(EndgamePerson("ann", "Ann", "#000000"), EndgamePerson("bo", "Bo", "#000005"))
    private val letters = (0 until 9).associateWith { "A" }
    private val owners = (0 until 9).associateWith { if (it < 4) "ann" else "bo" }
    private val late = EndgameData.List(listOf(WirePick("run", "run", 6.0, 5.0, listOf(4), emptyList())))
    private val present = EndgameData.Play(
        KeystrokesResponse(9.0, owners.map { (cell, who) -> EndgameKeystroke(cell, who, "A", cell.toDouble(), correct = true, first = true) }, emptyList()),
        late.picks,
    )

    private fun room(data: EndgameData, owners: Map<Int, String>?, ground: GridGround) = show(ground = ground) {
        EndgameRoom(PUZZLE, data, roster, letters, ground, reduceMotion = true, Modifier.size(411.dp, 780.dp), owners = owners)
    }

    /** What the board shows in each square, beside its letter. */
    private fun squares(): List<Int> {
        val out = ArrayList<Int>()
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            val pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
            val frame = EndgameFrame.of(411.dp, 780.dp, 3, 3)
            val side = frame.boardW.value / 3
            for (row in 0 until 3) for (col in 0 until 3) {
                out += pixels.getPixel((frame.boardX.value + side * (col + 0.1f)).toInt(), (frame.boardY.value + side * (row + 0.9f)).toInt())
            }
        }
        return out
    }

    @Test
    fun aLaterJoinersBoardWearsItsSolversColours_asEverybodyElsesDoesAtTheEnd() {
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) {
            room(present, null, ground)
            val theirs = squares()
            assertNotEquals(theirs.first(), theirs.last())
            room(late, owners, ground)
            assertEquals(theirs, squares())
        }
    }

    @Test
    fun untilItIsKnownWhoSolvedWhat_theLettersStandInInk() {
        room(late, null, GridGround.STUDIO)
        assertEquals(setOf(squares().first()), squares().toSet())
        assertNotEquals(squares().first(), run { room(late, owners, GridGround.STUDIO); squares().first() })
    }

    @Test
    fun theFootOfALaterJoinersListSaysWhomTheReplayIsFor_andNobodyElsesDoes() {
        room(late, owners, GridGround.STUDIO)
        compose.onNodeWithText(Copy.endgame.moments.replayKept).assertIsDisplayed()
        room(present, owners, GridGround.STUDIO)
        compose.onNodeWithText(Copy.endgame.moments.replayKept).assertDoesNotExist()
    }

    /** The offer of a crew comes a moment later, and moves nothing that is on the page. */
    @Test
    fun theFootStaysWhereItIs_asWhatFollowsItComes() {
        var offers by mutableStateOf(false)
        val long = EndgameData.List(List(12) { WirePick("run", "run", 6.0 + it, 5.0, listOf(4), emptyList()) })
        show {
            EndgameRoom(
                PUZZLE, long, roster, letters, GridGround.STUDIO, reduceMotion = true, Modifier.size(411.dp, 780.dp),
                after = if (offers) listOf(EndgameAfterRow(EndgameAfterRow.Kind.NEXT) { Box(Modifier.size(300.dp, 120.dp).testTag("offer")) }) else emptyList(),
            )
        }
        val foot = compose.onNodeWithText(Copy.endgame.moments.replayKept).assertIsDisplayed()
        offers = true
        compose.waitForIdle()
        foot.assertIsDisplayed()
        assertTrue(compose.onNodeWithTag("offer").getUnclippedBoundsInRoot().top >= foot.getBoundsInRoot().bottom)
    }

    // MARK: The actions under the board

    /** A room opened after its finish, as the server sends it, with no game behind it for the replay. */
    private fun solved(stats: Stats? = null, shareCard: ShareCardAct? = null) = show {
        val store = androidx.compose.runtime.remember {
            GameStore().also {
                val board = Board(
                    seq = 1, status = GameStatus.COMPLETED, firstFillAt = null, completedAt = "2026-12-22T19:58:00.000Z", abandonedAt = null,
                    cells = List(9) { Cell("A", "ann") }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = listOf(Participant("ann", "Ann", "#000001", Role.SOLVER, connected = true)),
                    cursors = emptyList(), recentCommandIds = emptyList(), stats = stats,
                )
                it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER), board)))
            }
        }
        RoomScreen(store = store, puzzle = PUZZLE, roomName = "Room", shareCard = shareCard)
    }

    @Test
    fun everyFinishedRoomHasItsCluesAndItsShareCard_andNoAnalysis() {
        var shared = 0
        solved(shareCard = ShareCardAct(MainScope()) { shared += 1 })
        compose.onNodeWithText("Analysis", ignoreCase = true).assertDoesNotExist()
        compose.onNodeWithText(Copy.share.card.action).assertIsDisplayed()
        compose.onNodeWithText(Copy.share.card.action).performClick()
        compose.waitForIdle()
        assertEquals(1, shared)
        val action = compose.onNodeWithText(Copy.share.card.action).fetchSemanticsNode().config.getOrNull(SemanticsActions.OnClick)
        assertEquals(Copy.share.card.hint, action?.label)
        compose.onNodeWithText(Copy.solve.clueList.title).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Middle").assertExists()
        compose.onNodeWithText("Analysis", ignoreCase = true).assertDoesNotExist()
    }

    @Test
    fun theShareCardIsMadeOnceAtATime_andTheButtonSaysThatItIs() {
        val card = CompletableDeferred<Unit>()
        var asked = 0
        solved(shareCard = ShareCardAct(MainScope()) { asked += 1; card.await() })
        compose.onNodeWithText(Copy.share.card.action).performClick()
        compose.onNodeWithText(Copy.share.card.preparing).performClick()
        compose.waitForIdle()
        assertEquals(1, asked)
        card.complete(Unit)
        compose.waitForIdle()
        compose.onNodeWithText(Copy.share.card.action).performClick()
        compose.waitForIdle()
        assertEquals(2, asked)
    }

    @Test
    fun aRoomWithNoGameBehindItOffersNoShareCard() {
        solved()
        compose.onNodeWithText(Copy.solve.clueList.title).assertIsDisplayed()
        compose.onNodeWithText(Copy.share.card.action).assertDoesNotExist()
    }

    /** Two sittings a day apart are the minutes of both, as on the card and in the replay. */
    @Test
    fun theTimeIsTheTimeThePuzzleWasSolvedIn_D29() {
        solved(Stats(solveTimeSeconds = 86_400, totalEvents = 9, participantCount = 1, checkCount = 0, activeSolveSeconds = 1_237, sittingCount = 2))
        compose.onNodeWithContentDescription(Copy.room.clock.solved(company = "solo", time = "20:37")).assertIsDisplayed()
    }

    // MARK: Stepped out of the room's replay

    private class Player : RemoteHandle {
        override var row = 1
        override var state = PlayState.PAUSED
        override val holdLeft = 0.0
        var listener: ((PlayerEvent) -> Unit)? = null
        override fun hold(row: Int) = Unit
        override fun releaseHold() = Unit
        override fun catchUp(row: Int) = Unit
        override fun seek(row: Int, glide: Boolean) { this.row = row }
        override fun play() { state = PlayState.PLAYING }
        override fun pause() { state = PlayState.PAUSED }
        override fun subscribe(listener: (PlayerEvent) -> Unit): () -> Unit = { this.listener = null }.also { this.listener = listener }
    }

    private val sent = ArrayList<crossy.protocol.MovePlaybackMessage>()

    /** A phone whose person looks round on their own while the TV stands at 6:41. */
    private fun steppedOut(roomFp: String = FP): RoomFollower {
        val player = Player()
        val follower = RoomFollower(
            me = "u-me", fp = FP, kinds = listOf(LogRowKind.Word, LogRowKind.Pick, LogRowKind.End), handle = player, send = { sent += it },
            reduceMotion = false, nameOf = { "Bo" }, clueName = { "${it.num} ${if (it.dir == WordDirection.Across) "Across" else "Down"}" },
            schedule = { _, _ -> }, newNonce = { "n" }, times = listOf(30.0, 401.0, 600.0), now = { 0 },
        )
        follower.heard(PartyFrame.Snapshot(RoomPlayback(1, 1, roomFp, 1, PlaybackState.PAUSED, "u-bo"), 1))
        player.listener!!.invoke(Touch.Browse(0))
        return follower
    }

    private fun line(follower: RoomFollower, fontScale: Float = 1f, width: Int = 411) =
        show(fontScale) { Box(Modifier.width(width.dp)) { RemoteLine(follower, GridGround.STUDIO, onOpenShown = {}, modifier = Modifier) } }

    @Test
    fun theTwoWaysBackSayWhereTheTvIs_andWhomPlayingFromHereIsFor() {
        val follower = steppedOut()
        assertEquals(RemoteFace.OUT, follower.face)
        line(follower)
        compose.onNodeWithText("The TV is at 6:41", useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithText(Copy.endgame.remote.forEveryone, useUnmergedTree = true).assertIsDisplayed()
        val back = compose.onNodeWithContentDescription(Copy.endgame.remote.back)
        assertEquals("The TV is at 6:41", back.fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription))
        compose.onNodeWithContentDescription(Copy.endgame.remote.playHereSpoken).assertIsDisplayed()
        back.performClick()
        assertEquals(RemoteFace.FOLLOWING, follower.face)
    }

    @Test
    fun aReplayThatDiffersFromTheRooms_stillHasItsOneWayBack() {
        val follower = steppedOut(roomFp = "3-other")
        assertEquals(RemoteFace.OUT_OF_DATE, follower.face)
        line(follower)
        compose.onNodeWithText(Copy.endgame.remote.outOfDate, useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.endgame.remote.playHereSpoken).performClick()
        assertEquals(FP, sent.single().fp)
    }

    @Test
    fun atTheLargestTextTheTwoWaysBackAreWhole() {
        line(steppedOut(), fontScale = 2f, width = 360)
        for (words in listOf(Copy.endgame.remote.back, "The TV is at 6:41", Copy.endgame.remote.playHere, Copy.endgame.remote.forEveryone)) {
            compose.onNodeWithText(words, useUnmergedTree = true).assertWhole(words)
        }
        assertTrue(compose.onNodeWithContentDescription(Copy.endgame.remote.playHereSpoken).getBoundsInRoot().right <= 360.dp)
    }

    // MARK: At the largest text

    @Test
    fun everyActionUnderAFinishedRoomIsWhole_atTheLargestText() {
        for (width in listOf(360, 411)) for (remote in listOf(null, steppedOut())) {
            show(fontScale = 2f) {
                Box(Modifier.width(width.dp)) { EndgameActions(GridGround.STUDIO, {}, ShareCardAct(MainScope()) {}, hasReactions = true, remote = remote) }
            }
            for (label in listOf(Copy.solve.clueList.title, Copy.share.card.action)) {
                compose.onNodeWithText(label, useUnmergedTree = true).assertWhole("$label at $width")
            }
            // The reaction button has the last 64.
            assertTrue(compose.onNodeWithText(Copy.share.card.action, useUnmergedTree = true).getBoundsInRoot().right <= (width - 64).dp)
        }
    }

    /** The time of the replay and the squares in place, on a line each beside the controls. */
    @Test
    fun theReplaysClockAndItsSquaresAreEachOnOneLine_atTheLargestText() {
        val side = 14
        val open = ClientPuzzle(side, side, emptyList(), emptyList(), clues = Clues(List(side) { row -> Clue(row + 1, "Row", List(side) { row * side + it }) }, emptyList()))
        val filled = (0 until side * side).associateWith { "A" }
        val play = EndgameData.Play(
            KeystrokesResponse(1_170.0, filled.keys.map { EndgameKeystroke(it, "ann", "A", it * 6.0, correct = true, first = true) }, emptyList()), emptyList(),
        )
        for (width in listOf(360, 411)) for (scale in listOf(1f, 1.3f, 2f)) {
            show(scale) { EndgameRoom(open, play, roster, filled, GridGround.STUDIO, reduceMotion = false, Modifier.size(width.dp, 780.dp)) }
            compose.onNodeWithText("196 / 196", useUnmergedTree = true).assertWhole("the squares at $width, $scale")
            compose.onNodeWithText("19:30", useUnmergedTree = true).assertWhole("the time at $width, $scale")
        }
    }

    @Test
    fun aFacesLetterStaysInsideTheFace_atTheLargestText() {
        show(fontScale = 2f) { Box(Modifier.fillMaxSize()) { RosterPuck("ann", "Ann", GridGround.STUDIO, 22.dp, contentDescription = "Ann") } }
        val letter = compose.onNodeWithText("A", useUnmergedTree = true)
        letter.assertWhole("A")
        assertTrue("${letter.laid().size}", letter.laid().size.height <= 22)
        assertTrue(letter.getBoundsInRoot().height <= 22.dp)
    }

    /** The letters stand in the middle of their tiles, whatever the text size. */
    @Test
    fun aWordsLettersStandInsideTheirTiles() {
        val word = RowWord(ClueRef(1, Direction.ACROSS), listOf(0), listOf(Chip("M", "ann")))
        for (scale in listOf(1f, 2f)) {
            show(scale) { Box(Modifier.fillMaxSize()) { WordTiles(word, EndgamePeople(roster, GridGround.STUDIO), GridGround.STUDIO) } }
            compose.onNodeWithText("M", useUnmergedTree = true).assertWhole("M at $scale")
        }
    }

    private fun SemanticsNodeInteraction.laid(): TextLayoutResult {
        val out = ArrayList<TextLayoutResult>()
        performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(out) }
        return out.single()
    }

    /** On one line, with none of its letters past the edge. */
    private fun SemanticsNodeInteraction.assertWhole(what: String) {
        val laid = laid()
        assertEquals(what, 1, laid.lineCount)
        val (paragraph, box) = laid.multiParagraph to laid.size
        assertFalse(what, paragraph.didExceedMaxLines)
        assertTrue("$what: ${laid.getLineRight(0)} by ${paragraph.height} in $box", laid.getLineRight(0) <= box.width + 1 && paragraph.height <= box.height + 1)
    }

    private companion object {
        const val FP = "3-abcdef01"

        /** A 3 by 3 open square: three across words over three down words. */
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
