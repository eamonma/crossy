// The finished room's page, as the room has it (design/post-game/ENDGAME.md): the board where it stood and the record in
// the space that the keys left. It is there for as long as the room is solved and no longer, so nothing that it has told
// or given outlives a first word that was wrong (INV-3).
//
// How the page goes is EndgameRoom's. Here it is given what each owner of the room has for it: what was asked and came
// (FinishAnswers), the stage of the finish (RoomFinish), what may be drawn while the answers come (FinishedOpening), what
// the puzzle ends with (PuzzleEnding), the reactions, Crosstopher, and what its people are offered (FinishStand), which
// stands only here. One thing comes back to the room: that the titles' ceremony [FinishedPage.holdsRoom].

package crossy.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.design.RGBColor
import crossy.protocol.ClientPuzzle
import crossy.store.GameStore
import crossy.store.PartyFrame
import crossy.store.RenderModel
import crossy.store.SyncState
import crossy.store.endgame.EndgameData
import crossy.ui.crews.CrewFinishRoom
import crossy.ui.crews.rememberFinishStand
import crossy.ui.ending.PuzzleEnding
import crossy.ui.hands.BoardHand
import crossy.ui.hands.LocalFinishedHands
import crossy.ui.personalities.PersonalitiesStaging
import crossy.ui.pictures.BoardArt

@Stable
internal class FinishedPage {
    /** The titles' ceremony plays, and nobody steps out of it: the room's bar takes no touch. */
    var holdsRoom by mutableStateOf(false)
        private set

    fun holds(isHeld: Boolean) {
        holdsRoom = isHeld
    }
}

/** The board as somebody solved on it, which it stays until its finish begins. */
internal class BoardAsSolved(val hands: Map<Int, BoardHand>, val art: BoardArt?, val flashes: FlashBook, val cursorTint: RGBColor, val markStyle: BoardMarkStyle)

/** [letters] are the finished board's, and [reader] is whose phone this is. */
@Composable
internal fun FinishedPageLayer(
    page: FinishedPage, finish: RoomFinish, answers: FinishAnswers, opened: FinishedOpening, ending: PuzzleEnding?, wake: RoomWake, reactions: RoomReactions,
    puzzle: ClientPuzzle, geometry: GridGeometry, store: GameStore, room: RenderModel, reader: String?, letters: Map<Int, String>, board: BoardAsSolved,
    endgame: EndgameHost, crewFinish: CrewFinishRoom?, shareCard: ShareCardAct?, reactionEmojis: List<String>, haptics: SolveHapticPlayer,
    ground: GridGround, reduceMotion: Boolean, modifier: Modifier = Modifier,
) {
    DisposableEffect(page) { onDispose { page.holds(false) } }
    val roster = remember(room.participants) { room.participants.map { EndgamePerson(it.userId, it.displayName, it.color) } }
    val personalities = remember(answers.people, reader, room.completedAt, finish.isLive) { PersonalitiesStaging(answers.people, reader, room.completedAt, live = finish.isLive) }
    // The titles are still to come, or play.
    var isGiving by remember { mutableStateOf(true) }
    // Its people are known by the welcome, or by an answer before it that names them all.
    val stand = rememberFinishStand(
        crewFinish, puzzle, isOver = room.sync != SyncState.CONNECTING || opened.firstAnswerSaidWho, room.completedAt, room.participants, isPlaying = isGiving,
    )
    CompositionLocalProvider(LocalFinishedHands provides board.hands) {
        EndgameRoom(
            puzzle = puzzle,
            data = if (opened.boardWaits) EndgameData.Loading else opened.drawn,
            roster = roster,
            letters = letters,
            ground = ground,
            reduceMotion = reduceMotion,
            modifier = modifier,
            settled = finish.isSettled,
            onStepTick = { haptics.keyTick() },
            bloomBoard = { FinishBloom(finish, room, roster, answers.owners, letters, board, geometry, ground, reduceMotion, it) },
            shareCard = shareCard,
            reactionEmojis = reactionEmojis,
            // Nobody reacts who is not in the room yet.
            onReact = if (room.selfUserId != null) reactions::send else null,
            boardOverlay = {
                ReactionStickerLayer(stickers = reactions.stickers, geometry = geometry, camera = null, reduceMotion = reduceMotion, modifier = Modifier.fillMaxSize())
                BoardWakeLayer(wake, geometry, ground, Modifier.matchParentSize(), fitBoard = finish.isSettled)
            },
            onReplayFinish = wake::replayed,
            opening = endgame.opening,
            remote = room.selfUserId?.let { rememberRemote(store, it) },
            titles = answers.titles?.let { TitlesStaging(titles = it, scene = finish.scene, me = reader, solveSeconds = answers.solveSeconds, finishAt = finish.countsFrom) },
            owners = answers.owners,
            onCeremony = page::holds,
            onTitles = { isGiving = it },
            after = stand?.rows.orEmpty(),
            personalities = personalities,
            speedMemory = endgame.speedMemory,
            ending = ending,
            waits = finish.stage == FinishStage.Waits,
        )
    }
}

/** The phone as the remote of the room's one replay (PROTOCOL.md section 9a), for the member [me]. */
@Composable
private fun rememberRemote(store: GameStore, me: String): EndgameRemote = remember(store, me) {
    EndgameRemote(
        me = me,
        frames = store.partyFrames,
        now = { PartyFrame.Snapshot(store.render.value.playback, store.render.value.screens) },
        send = store::movePlayback,
        nameOf = { id -> store.render.value.participants.firstOrNull { it.userId == id }?.displayName },
    )
}
