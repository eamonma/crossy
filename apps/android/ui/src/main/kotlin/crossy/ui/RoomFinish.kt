// The moment a room's puzzle is solved (design/post-game/ENDGAME.md sections 3 and 5.9): whether this phone saw it, what
// it waits for, when it begins, and when the finished page may stand. Where it is, is one value, [RoomFinish.stage], read
// from the room as it is now and from what has been given here. So there is no frame in which the room is over and nobody
// has said what that means, and nothing outside this file can move it.
//
// It is given once in a room (INV-3): one haptic, one sound where this phone is to make it, the bloom and the confetti.
// None of that is for a room that was opened finished, whatever reconnects follow.
//
// Where it meets the rest of the room:
//   What the puzzle ends with (ending/PuzzleEnding.kt) is asked for here, and a finish waits for it and no longer.
//   The titles (FinishAnswers.kt) may come before it begins or after. How this phone stages them is [scene].
//   Crosstopher (RoomWake.kt) is told that it has begun.
//   A room opened finished holds its letters back (FinishedOpening.kt), which asks here whether the solve was seen.
// What is drawn of it is FinishBloom.kt's.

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
import androidx.compose.ui.platform.LocalContext
import crossy.finishsound.FinishGrid
import crossy.protocol.ClientPuzzle
import crossy.protocol.GameStatus
import crossy.protocol.WireTitles
import crossy.store.RenderModel
import crossy.store.SyncState
import crossy.store.endgame.Reveal
import crossy.ui.ending.EndingSource
import crossy.ui.ending.PuzzleEnding
import crossy.ui.ending.SolvedBoard
import crossy.ui.finishsound.FinishSound
import crossy.ui.finishsound.rememberFinishSound
import crossy.ui.pictures.RoomDressing
import crossy.ui.show.ShowFaces
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Where a finished room is in its finish. */
internal sealed interface FinishStage {
    /** It was solved before this phone saw it being solved. The page stands from the first. */
    data object OpenedFinished : FinishStage

    /** It has just been solved here. The board stays as it was solved, and nothing of the finish is seen yet. */
    data object Waits : FinishStage

    /** It has begun: the board blooms, from [startedAt] on the room's clock. [withTV]: a TV in the room has the names to say. */
    data class Blooms(val startedAt: Double, val withTV: Boolean) : FinishStage

    /** It has been given, and the page stands. The titles' ceremony is the page's. */
    data object Stands : FinishStage
}

@Stable
internal class RoomFinish(
    private val grid: FinishGrid,
    private val room: () -> RenderModel,
    private val titles: () -> WireTitles?,
    /** The room was opened to watch its replay. */
    private val isForReplay: () -> Boolean,
    private val scope: CoroutineScope,
    private val haptics: () -> SolveHapticPlayer,
    /** It begins, with the last letter's square where anybody heard it land. */
    private val onBegin: (Int?) -> Unit,
    private val isStill: () -> Boolean,
    private val clock: () -> Double = ::reactionNow,
    /** The same in wall seconds, which a TV in the room has too. */
    private val wall: () -> Double = { System.currentTimeMillis() / 1000.0 },
) {
    /** This phone has seen the room being solved, live. */
    var sawSolve by mutableStateOf(false)
        private set

    /** What has been given here: nothing, the bloom that is on, or all of it. */
    private var given by mutableStateOf<FinishStage?>(null)

    /** The square whose letter finished the board, heard as it landed. The room forgets it with its next snapshot, which a
     *  lost connection brings while the finish waits. */
    private var lastLetter by mutableStateOf<Int?>(null)

    /** Null while the room is not solved. */
    val stage: FinishStage?
        get() = when {
            room().status != GameStatus.COMPLETED -> null
            else -> given ?: if (sawSolve) FinishStage.Waits else FinishStage.OpenedFinished
        }

    /** Nothing of a finish is to be seen: the board is as it is solved on. */
    val isBefore: Boolean get() = stage.let { it == null || it == FinishStage.Waits }

    /** This phone saw it, and it has begun. */
    val isLive: Boolean get() = stage.let { it is FinishStage.Blooms || it == FinishStage.Stands }

    /** The finished page may stand. */
    val isSettled: Boolean get() = stage.let { it == FinishStage.OpenedFinished || it == FinishStage.Stands }

    /** When the confetti began to fall, while it falls. */
    var confettiSince by mutableStateOf<Double?>(null)
        private set

    /** The finish that the titles' ceremony counts from, in wall seconds ([Reveal.finishClock]). */
    var countsFrom by mutableStateOf<Double?>(null)
        private set

    private var kept by mutableStateOf<Reveal.Scene?>(null)

    /** How this phone stages the titles, from the moment that they are there and the finish has begun, whichever is last.
     *  Null in a room opened finished, or to watch its replay: that plays none by itself. */
    val scene: Reveal.Scene?
        get() = if (!isLive || isForReplay() || titles()?.reveal.isNullOrEmpty()) null else kept ?: with(room()) { Reveal.scene(solo = participants.size <= 1, live = true, screens = screens) }

    /** The bloom is in nobody's colour: here or on a TV there is something to say first. */
    val saysNobody: Boolean get() = (stage as? FinishStage.Blooms)?.let { it.withTV || scene != null } ?: false

    /** Whoever comes or goes from now on, and whatever TV, the titles are staged as they were. */
    fun keepScene() {
        kept = scene
    }

    /** Ask what the puzzle ends with, once the room itself has said that it is over and never before (INV-6). */
    fun ask(ending: PuzzleEnding?, isPlain: Boolean, ground: GridGround) {
        val room = room()
        if (ending == null || stage == null || room.sync == SyncState.CONNECTING) return
        ending.want(isPlain, isStill(), ground)
        ending.begin(landedAt = if (heardItLand()) clock() else null, withTV = room.screens > 0)
    }

    /** It waits for the [ending], or to be told that there is none, from the very moment of the last letter. */
    fun waitsFor(ending: PuzzleEnding?): Boolean = stage == FinishStage.Waits && ending != null && (ending.holds || (!ending.hasBegun && heardItLand()))

    /** The room's status, its connection or what the finish waits for has changed. */
    fun look(ending: PuzzleEnding?, sound: FinishSound) {
        lastLetter = if (stage == null) null else lastLetter ?: room().finalCell
        if (room().status == GameStatus.ONGOING && room().sync == SyncState.LIVE) sawSolve = true
        // Once (INV-3): what has been given does not wait again.
        if (stage == FinishStage.Waits && !waitsFor(ending)) begin(ending, sound)
    }

    private fun heardItLand() = stage == FinishStage.Waits && (lastLetter ?: room().finalCell) != null

    private fun begin(ending: PuzzleEnding?, sound: FinishSound) {
        val room = room()
        val now = clock()
        val solvedAt = room.solvedAt()
        given = FinishStage.Blooms(now, withTV = room.screens > 0)
        countsFrom = Reveal.finishClock(firedAt = wall() + (ending?.titlesWait(now) ?: 0.0), heardLive = lastLetter != null, completedAt = solvedAt?.let { it.toEpochMilli() / 1000.0 })
        haptics().play(SolveHaptic.COMPLETION)
        sound.begin(grid, heardLive = lastLetter != null, finishedAt = solvedAt, screens = room.screens)
        onBegin(lastLetter)
        scope.launch {
            delay((MosaicEnvelope.DURATION_SECONDS * 1000).toLong())
            given = FinishStage.Stands
        }
        // With less motion it falls not at all: what does not move is only litter.
        if (isStill()) return
        confettiSince = now
        scope.launch {
            delay((ConfettiEnvelope.DURATION_SECONDS * 1000).toLong())
            confettiSince = null
        }
    }
}

/** When the server says that it was solved. */
private fun RenderModel.solvedAt(): Instant? = completedAt?.let { runCatching { Instant.parse(it) }.getOrNull() }

/** The finish of [puzzle]'s room, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomFinish(
    puzzle: ClientPuzzle, geometry: GridGeometry, room: RenderModel, titles: WireTitles?, isForReplay: Boolean, haptics: SolveHapticPlayer, reduceMotion: Boolean, onBegin: (Int?) -> Unit,
): RoomFinish {
    val scope = rememberCoroutineScope()
    val now by rememberUpdatedState(room)
    val sent by rememberUpdatedState(titles)
    val replays by rememberUpdatedState(isForReplay)
    val hand by rememberUpdatedState(haptics)
    val begins by rememberUpdatedState(onBegin)
    val isStill by rememberUpdatedState(reduceMotion)
    val finish = remember(puzzle) {
        RoomFinish(
            FinishGrid(geometry.cols, geometry.rows, geometry.blocks), room = { now }, titles = { sent }, isForReplay = { replays }, scope, haptics = { hand }, onBegin = { begins(it) }, isStill = { isStill },
        )
    }
    LaunchedEffect(finish, titles, finish.isLive) { finish.keepScene() }
    return finish
}

/** What [puzzle] ends with, asked for and waited for by its [finish], which is heard here too. [board] is the solved one.
 *  Null where nothing can be asked. */
@Composable
internal fun rememberFinishEnding(
    finish: RoomFinish, puzzle: ClientPuzzle, room: RenderModel, dressing: RoomDressing, ground: GridGround, reduceMotion: Boolean, board: () -> SolvedBoard,
): PuzzleEnding? {
    val scope = rememberCoroutineScope()
    val assets = LocalContext.current.assets
    val ending = remember(puzzle) { dressing.askEnding?.let { PuzzleEnding(EndingSource(it, dressing.readPicture, ShowFaces(assets)::read), scope, board) } }
    LaunchedEffect(ending, finish.stage != null, room.sync != SyncState.CONNECTING, dressing.isPlain, reduceMotion, ground) { finish.ask(ending, dressing.isPlain, ground) }
    val solvedAt = remember(room.completedAt) { room.solvedAt() }
    val sound = rememberFinishSound(puzzle, isSolving = room.status == GameStatus.ONGOING, ending, solvedAt, screens = room.screens, lessMotion = reduceMotion)
    LaunchedEffect(finish, room.status, room.sync, finish.waitsFor(ending)) { finish.look(ending, sound) }
    return ending
}
