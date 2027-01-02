// Crosstopher on a room's board, all of it but how he is drawn (FinishWakeLayer.kt): when he wakes, which black square he
// is, and when he sleeps again. He glances at half and at three quarters of a solve, wakes at a finish seen live, and wakes
// each time the replay lands the last letter. RoomScreen makes one and says where BoardWakeLayer stands, over the solving
// board and over the finished one, so that a finish's look goes on from the one to the other.
//
// Where it meets the rest of the room: the finish says that it has come ([finished]), once, and the endgame's replay that
// it got there ([replayed]). Nothing else in the room asks about him.

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.design.crosstopher.BoardWakeRun
import crossy.design.crosstopher.FinishWake
import crossy.design.crosstopher.FinishWakeChooser
import crossy.design.crosstopher.FinishWakeRun
import crossy.design.crosstopher.MilestoneWatch
import crossy.design.crosstopher.WakeKind
import crossy.protocol.Cell
import crossy.protocol.GameStatus
import crossy.store.GameStore
import crossy.store.SyncState
import kotlin.math.ceil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Glances are spent for a game for as long as the app runs, however often its room is entered. */
private val spentGlances = mutableMapOf<String, Set<Double>>()

@Stable
internal class RoomWake(
    private val store: GameStore,
    private val geometry: GridGeometry,
    private val gameId: String?,
    private val scope: CoroutineScope,
    private val isStill: () -> Boolean,
    private val clock: () -> Double = ::reactionNow,
) {
    private val glances = MilestoneWatch(geometry.cols, geometry.rows, geometry.blocks, gameId?.let(spentGlances::get).orEmpty())
    private val finish = FinishWakeRun()
    private var waking: Job? = null

    /** Him while he is up, and since when. One at a time: a finish cuts a glance short, and nothing else does. */
    var shown by mutableStateOf<BoardWakeRun?>(null)
        private set

    /** Every letter, for as long as the room is there. */
    suspend fun follow() {
        var lastCells: Map<Int, Cell>? = null
        var confirmed = emptySet<Int>()
        store.render.collect { next ->
            if (lastCells !== next.cells) {
                lastCells = next.cells
                confirmed = next.cells.filterValues { it.v != null }.keys
            }
            val liveSequence = next.seq.takeIf { next.sync == SyncState.LIVE && next.status == GameStatus.ONGOING }
            val glance = glances.observe(liveSequence, confirmed, isStill())
            if (gameId != null && glances.spent.isNotEmpty()) spentGlances[gameId] = glances.spent
            glance?.let { show(BoardWakeRun(it.block, it.gaze, WakeKind.MILESTONE, clock())) }
        }
    }

    /** The finish that the room saw land (INV-3), with its last letter where anybody knows it. */
    fun finished(finalCell: Int?) {
        val now = clock()
        finish.observeEdge(finalCell, isStill(), geometry.cols, geometry.blocks, now)?.let { show(it, now) }
    }

    /** The replay has landed the last letter by itself. */
    fun replayed(cell: Int) {
        FinishWakeChooser.wake(true, cell, isStill(), geometry.cols, geometry.blocks)?.let { show(it, clock()) }
    }

    /** Asleep at once, for a reader who asks for less motion while he is up. */
    fun lieDown() {
        waking?.cancel()
        finish.finish()
        shown = null
    }

    private fun show(wake: FinishWake, now: Double) = show(BoardWakeRun(wake.block, wake.gaze, WakeKind.FINISH, now))

    private fun show(candidate: BoardWakeRun) {
        val next = shown?.admit(candidate) ?: candidate
        if (next == shown) return
        shown = next
        waking?.cancel()
        waking = scope.launch {
            delay(ceil((next.endsAt - clock()) * 1000).toLong())
            lieDown()
        }
    }
}

/** Him on the board of the room that [store] has, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomWake(store: GameStore, geometry: GridGeometry, gameId: String?, reduceMotion: Boolean): RoomWake {
    val scope = rememberCoroutineScope()
    val isStill by rememberUpdatedState(reduceMotion)
    val wake = remember(store, geometry, gameId) { RoomWake(store, geometry, gameId, scope, isStill = { isStill }) }
    LaunchedEffect(wake) { wake.follow() }
    LaunchedEffect(wake, reduceMotion) { if (reduceMotion) wake.lieDown() }
    return wake
}

/** Him, while he is up. Over the solving board he goes by its [camera], and over the finished one he may fit it. */
@Composable
internal fun BoardWakeLayer(wake: RoomWake, geometry: GridGeometry, ground: GridGround, modifier: Modifier = Modifier, camera: GridCamera? = null, fitBoard: Boolean = false) {
    BoardWakeLayer(wake.shown ?: return, geometry, ground, modifier, camera, fitBoard = fitBoard)
}
