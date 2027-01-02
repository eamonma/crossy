// The moment a room's puzzle is solved, with no screen (RoomFinish.kt): which stage it is at, every step there is from one
// to the next, and that it is heard and felt once. What of it is seen, and when, is LiveFinishTests'.

package crossy.ui

import android.graphics.Typeface
import crossy.finishsound.FinishGrid
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.GameAbandonedMessage
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.store.GameStore
import crossy.store.endgame.Reveal
import crossy.ui.copy.EnglishCopy
import crossy.ui.ending.EndingSource
import crossy.ui.ending.PuzzleEnding
import crossy.ui.ending.SolvedBoard
import crossy.ui.finishsound.FinishSound
import crossy.ui.finishsound.ToldPlayer
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomFinishTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    /** The stages by name, with the two there are where a room is not solved: nobody here has seen it being solved, or they
     *  have. */
    private enum class At { NOT_SEEN, SOLVING, OPENED_FINISHED, WAITS, BLOOMS, STANDS }

    /** All that can happen to a room. */
    private enum class Event {
        /** The last letter lands. */
        SOLVED,

        /** A snapshot says that it is solved. */
        FOUND_SOLVED,

        /** A snapshot says that it is being solved. */
        NOT_OVER,
        ABANDONED,
        NO_ENDING,

        /** Longer than an ending is waited for, and shorter than the bloom. */
        A_WHILE,
        THE_BLOOMS_LENGTH,
        CONNECTION_LOST,
        LESS_MOTION,
        TV_COMES,
        TV_GOES,
        TITLES_COME,
    }

    /** A room, its finish and everything that it tells. */
    private inner class Rig(private val test: TestScope, hasEnding: Boolean = true, var screens: Int = 0) {
        val store = GameStore()
        val player = ToldPlayer()
        val felt = mutableListOf<SolveHaptic>()
        val begun = mutableListOf<Int?>()
        val answer = CompletableDeferred<JsonElement?>()
        var titles: WireTitles? = null
        var isStill = false
        var isForReplay = false
        private var seq = 1
        private val sound = FinishSound(player).apply {
            comes()
            stands(isOn = true, isSolving = true)
        }
        private val hand = object : SolveHapticPlayer {
            override fun play(haptic: SolveHaptic) {
                felt += haptic
            }

            override fun keyTick() = Unit
        }
        private val now = { test.currentTime / 1000.0 }
        private val ending = if (!hasEnding) null else PuzzleEnding(
            EndingSource(ask = { answer.await() }, read = { null }, readFace = { Typeface.DEFAULT }), test.backgroundScope,
            board = { SolvedBoard(GEOMETRY, emptyMap(), closest = 30) }, now = now, away = UnconfinedTestDispatcher(test.testScheduler),
        )
        val finish = RoomFinish(
            FinishGrid(3, 3, setOf(4)), room = { store.render.value }, titles = { titles }, isForReplay = { isForReplay }, test.backgroundScope, haptics = { hand },
            onBegin = { begun += it }, isStill = { isStill }, clock = now, wall = { WALL + now() },
        )

        /** What the room does whenever something it knows has changed. */
        fun look() {
            finish.ask(ending, isPlain = false, GridGround.STUDIO)
            finish.look(ending, sound)
            finish.keepScene()
            test.runCurrent()
            finish.look(ending, sound)
        }

        fun welcome(status: GameStatus) {
            store.receive(
                ServerMessage.Welcome(
                    WelcomeMessage(
                        1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER),
                        Board(
                            seq = ++seq, status = status, firstFillAt = null, completedAt = AT.takeIf { status == GameStatus.COMPLETED }, abandonedAt = null,
                            cells = List(9) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                            participants = listOf("ann", "bo").mapIndexed { i, id -> Participant(id, id, RoomColour.wire(i), Role.SOLVER, connected = true) },
                            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
                        ),
                    ),
                ),
            )
            look()
        }

        fun pass(seconds: Double) {
            // As often as the room would look.
            repeat((seconds * 20).toInt()) {
                test.advanceTimeBy(50)
                look()
            }
        }

        fun does(event: Event) {
            when (event) {
                Event.SOLVED -> {
                    store.receive(ServerMessage.CellSet(CellSetMessage(++seq, 8, "A", "bo", "c$seq", AT)))
                    store.receive(ServerMessage.GameCompleted(GameCompletedMessage(++seq, AT, Stats(60, 8, 2, 0))))
                }
                Event.FOUND_SOLVED -> welcome(GameStatus.COMPLETED)
                Event.NOT_OVER -> welcome(GameStatus.ONGOING)
                Event.ABANDONED -> store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(++seq, AT, by = "bo")))
                Event.NO_ENDING -> answer.complete(null)
                Event.A_WHILE -> pass(PuzzleEnding.LATE / 1000.0 + 0.1)
                Event.THE_BLOOMS_LENGTH -> pass(MosaicEnvelope.DURATION_SECONDS + 0.1)
                Event.CONNECTION_LOST -> store.connectionLost()
                Event.LESS_MOTION -> isStill = true
                Event.TV_COMES, Event.TV_GOES -> {
                    screens = if (event == Event.TV_COMES) 1 else 0
                    store.receive(ServerMessage.Screens(crossy.protocol.ScreensMessage(screens)))
                }
                Event.TITLES_COME -> titles = TITLES
            }
            look()
        }

        val at: At
            get() = when (finish.stage) {
                null -> if (finish.sawSolve) At.SOLVING else At.NOT_SEEN
                FinishStage.OpenedFinished -> At.OPENED_FINISHED
                FinishStage.Waits -> At.WAITS
                is FinishStage.Blooms -> At.BLOOMS
                FinishStage.Stands -> At.STANDS
            }

        val given: Pair<Int, Int> get() = player.plays to felt.count { it == SolveHaptic.COMPLETION }
    }

    /** How a room comes to each stage. */
    private fun TestScope.room(at: At): Rig = Rig(this).apply {
        val way = when (at) {
            At.NOT_SEEN -> emptyList()
            At.SOLVING -> listOf(Event.NOT_OVER)
            At.OPENED_FINISHED -> listOf(Event.FOUND_SOLVED)
            At.WAITS -> listOf(Event.NOT_OVER, Event.SOLVED)
            At.BLOOMS -> listOf(Event.NOT_OVER, Event.SOLVED, Event.NO_ENDING)
            At.STANDS -> listOf(Event.NOT_OVER, Event.SOLVED, Event.NO_ENDING, Event.THE_BLOOMS_LENGTH)
        }
        way.forEach(::does)
        assertEquals(at, this.at)
    }

    /** Every step there is. Whatever else happens at a stage leaves it where it is. */
    private val steps: Map<Pair<At, Event>, At> = mapOf(
        (At.NOT_SEEN to Event.NOT_OVER) to At.SOLVING,
        (At.NOT_SEEN to Event.FOUND_SOLVED) to At.OPENED_FINISHED,
        // Heard with no ending to wait for, or with nobody having heard the last letter, it begins at once.
        (At.SOLVING to Event.SOLVED) to At.WAITS,
        (At.SOLVING to Event.FOUND_SOLVED) to At.BLOOMS,
        // A first word that the room was over was wrong (INV-3).
        (At.OPENED_FINISHED to Event.NOT_OVER) to At.SOLVING,
        (At.WAITS to Event.NO_ENDING) to At.BLOOMS,
        (At.WAITS to Event.A_WHILE) to At.BLOOMS,
        (At.WAITS to Event.THE_BLOOMS_LENGTH) to At.BLOOMS,
        (At.WAITS to Event.NOT_OVER) to At.SOLVING,
        (At.BLOOMS to Event.THE_BLOOMS_LENGTH) to At.STANDS,
        (At.BLOOMS to Event.NOT_OVER) to At.SOLVING,
        (At.STANDS to Event.NOT_OVER) to At.SOLVING,
        // The server never says so of a solved room (INV-4). If it did, the room would not be a solved one.
        (At.OPENED_FINISHED to Event.ABANDONED) to At.NOT_SEEN,
        (At.WAITS to Event.ABANDONED) to At.SOLVING,
        (At.BLOOMS to Event.ABANDONED) to At.SOLVING,
        (At.STANDS to Event.ABANDONED) to At.SOLVING,
    )

    @Test
    fun everyStepThereIs_andNoOther() {
        for (from in At.entries) for (event in Event.entries) runTest {
            // A room that nobody has welcomed hears nothing but a welcome.
            if (from == At.NOT_SEEN && event in setOf(Event.SOLVED, Event.ABANDONED)) return@runTest
            val room = room(from)
            room.does(event)
            assertEquals(steps[from to event] ?: from, room.at, "$from, $event")
        }
    }

    /** Whatever happens after it, a finish is given once, and one that was not seen not at all. */
    @Test
    fun aFinishIsHeardAndFeltOnce_whateverHappensNext_INV3() {
        for (from in listOf(At.OPENED_FINISHED, At.WAITS, At.BLOOMS, At.STANDS)) for (event in Event.entries) runTest {
            val room = room(from)
            room.does(event)
            if (event == Event.NOT_OVER || event == Event.ABANDONED) return@runTest
            listOf(Event.NO_ENDING, Event.A_WHILE, Event.CONNECTION_LOST, Event.FOUND_SOLVED, Event.THE_BLOOMS_LENGTH, Event.FOUND_SOLVED, Event.THE_BLOOMS_LENGTH).forEach(room::does)
            val times = if (from == At.OPENED_FINISHED) 0 else 1
            assertEquals(times, room.felt.count { it == SolveHaptic.COMPLETION }, "$from, $event")
            assertEquals(times, room.begun.size, "$from, $event")
            assertEquals(if (from == At.OPENED_FINISHED) At.OPENED_FINISHED else At.STANDS, room.at, "$from, $event")
            // A TV has the piece to itself.
            if (event != Event.TV_COMES) assertEquals(times, room.player.plays, "$from, $event")
        }
    }

    /** What a room may hear, in the orders it may hear it in, and how often its finish is given for that. */
    @Test
    fun aFinishIsForWhoeverSawTheRoomBeingSolved_INV3() {
        val heard = listOf(
            listOf(Event.NOT_OVER, Event.SOLVED) to 1,
            listOf(Event.NOT_OVER, Event.NOT_OVER, Event.SOLVED) to 1,
            listOf(Event.NOT_OVER, Event.CONNECTION_LOST, Event.FOUND_SOLVED) to 1,
            listOf(Event.NOT_OVER, Event.SOLVED, Event.CONNECTION_LOST, Event.FOUND_SOLVED, Event.FOUND_SOLVED) to 1,
            listOf(Event.FOUND_SOLVED, Event.FOUND_SOLVED) to 0,
            listOf(Event.FOUND_SOLVED, Event.CONNECTION_LOST, Event.FOUND_SOLVED) to 0,
            listOf(Event.NOT_OVER, Event.ABANDONED) to 0,
            emptyList<Event>() to 0,
        )
        for ((events, times) in heard) runTest {
            val room = Rig(this, hasEnding = false)
            room.look()
            events.forEach(room::does)
            assertEquals(times, room.felt.count { it == SolveHaptic.COMPLETION }, "$events")
        }
    }

    /** A snapshot names no last letter, and whoever heard it land has. */
    @Test
    fun aFinishThatWaitsKeepsItsLastLetter() = runTest {
        val room = room(At.WAITS)
        listOf(Event.CONNECTION_LOST, Event.FOUND_SOLVED).forEach(room::does)
        assertEquals(At.WAITS, room.at)
        room.does(Event.NO_ENDING)
        assertEquals(listOf<Int?>(8), room.begun)
        assertEquals(1 to 1, room.given)
    }

    /** A room that was solved, was not after all, and is again. */
    @Test
    fun aFinishThatIsTakenBackIsNotGivenAgain() = runTest {
        val room = room(At.STANDS)
        room.does(Event.NOT_OVER)
        room.does(Event.SOLVED)
        assertEquals(At.STANDS, room.at)
        assertEquals(1 to 1, room.given)
    }

    @Test
    fun withNoEndingToAskForTheFinishBeginsAtOnce() = runTest {
        val room = Rig(this, hasEnding = false)
        room.does(Event.NOT_OVER)
        room.does(Event.SOLVED)
        assertEquals(At.BLOOMS, room.at)
        assertEquals(listOf<Int?>(8), room.begun)
    }

    // MARK: What a stage says

    @Test
    fun whatIsSettledAndWhatIsDressedFollowTheStage() = runTest {
        val settled = At.entries.filter { room(it).finish.isSettled }
        val dressed = At.entries.filter { room(it).finish.isBefore }
        val live = At.entries.filter { room(it).finish.isLive }
        assertEquals(listOf(At.OPENED_FINISHED, At.STANDS), settled)
        assertEquals(listOf(At.NOT_SEEN, At.SOLVING, At.WAITS), dressed)
        assertEquals(listOf(At.BLOOMS, At.STANDS), live)
    }

    /** Whichever is last, the titles are staged from the moment that both are there. */
    @Test
    fun theTitlesAreStagedOnceTheyAreThereAndTheFinishHasBegun() = runTest {
        val first = room(At.WAITS)
        first.does(Event.TITLES_COME)
        assertNull(first.finish.scene, "not while it waits")
        first.does(Event.NO_ENDING)
        assertEquals(Reveal.Scene.REMOTE, first.finish.scene)
        assertTrue(first.finish.saysNobody)
        val last = room(At.BLOOMS)
        assertNull(last.finish.scene)
        assertFalse(last.finish.saysNobody)
        // Read before anything has looked, as the frame that they come in is drawn.
        last.titles = TITLES
        assertEquals(Reveal.Scene.REMOTE, last.finish.scene)
        assertTrue(last.finish.saysNobody)
    }

    @Test
    fun aRoomOpenedFinished_orToWatchItsReplay_stagesNothing() = runTest {
        val opened = room(At.OPENED_FINISHED)
        opened.does(Event.TITLES_COME)
        assertNull(opened.finish.scene)
        val replay = Rig(this).apply { isForReplay = true }
        listOf(Event.NOT_OVER, Event.SOLVED, Event.NO_ENDING, Event.TITLES_COME).forEach(replay::does)
        assertNull(replay.finish.scene)
    }

    /** A TV has the names to say. One that leaves in the middle changes nothing that has begun. */
    @Test
    fun withATVTheBoardSaysNobody_andTheSceneIsTheTVs() = runTest {
        val room = Rig(this, screens = 1)
        listOf(Event.NOT_OVER, Event.SOLVED, Event.NO_ENDING).forEach(room::does)
        assertTrue(room.finish.saysNobody, "before there is a title")
        assertEquals(0 to 1, room.given)
        room.does(Event.TITLES_COME)
        assertEquals(Reveal.Scene.TV, room.finish.scene)
        room.does(Event.TV_GOES)
        assertEquals(Reveal.Scene.TV, room.finish.scene)
    }

    @Test
    fun confettiFallsForItsTime_andNotWithLessMotion() = runTest {
        val room = room(At.BLOOMS)
        assertNotNull(room.finish.confettiSince)
        room.pass(ConfettiEnvelope.DURATION_SECONDS + 0.1)
        assertNull(room.finish.confettiSince)
        val still = Rig(this).apply { isStill = true }
        listOf(Event.NOT_OVER, Event.SOLVED, Event.NO_ENDING).forEach(still::does)
        assertEquals(At.BLOOMS, still.at)
        assertNull(still.finish.confettiSince)
        assertEquals(1 to 1, still.given)
    }

    /** From the last letter for whoever heard it, and from the server's word for whoever found out later. */
    @Test
    fun theCeremonyCountsFromTheFinish() = runTest {
        val heard = room(At.BLOOMS)
        assertEquals(WALL + currentTime / 1000.0, heard.finish.countsFrom!!, 0.2)
        val found = Rig(this)
        listOf(Event.NOT_OVER, Event.FOUND_SOLVED).forEach(found::does)
        assertEquals(Instant.parse(AT).epochSecond.toDouble(), found.finish.countsFrom)
        assertEquals(listOf<Int?>(null), found.begun)
    }

    private companion object {
        const val AT = "2026-12-22T19:58:00.000Z"
        const val WALL = 2_000_000_000.0
        val GEOMETRY = GridGeometry(rows = 3, cols = 3, blocks = setOf(4), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
        val TITLES = WireTitles(listOf(WireTitle("sprinter", listOf("ann"), 3.0, listOf(0), WireSentence("sprinter.name", emptyMap()), WireSentence("sprinter.line", emptyMap()))))
    }
}
