// Asking about a clue, and being asked, in the room on the screen (design/solve/ASKING.md). What was asked, what waits
// and what was dismissed is AskRoomModel's, which the app makes for a room and which outlives the room's screen. This is
// the board's side of it: whom a clue can be asked of and its menu, the marks and the line as this board has them, and
// when the reader has been on a clue. RoomScreen makes one and says where the menus (AskMenuView.kt), the line
// (AskLayer.kt) and the small one at the clue bar's end (AskLineSmall.kt) stand.
//
// Where it meets the rest of the room:
//   A call to the room has the same key's rest, and its line goes before this one in the room's own bar (RoomFlare.kt).
//   The clue bar: the small one is there only where the clue is, which the bar's owner says ([tile]).
//   What is over the board goes for a menu asked for by name and for somebody who comes by an ask ([makeWay]).

package crossy.ui.asks

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import crossy.protocol.ClueName
import crossy.store.GameStore
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RoomFlare
import crossy.ui.RosterMember
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** The room as an ask finds it. */
internal data class AskSight(
    val members: List<RosterMember>,
    val me: String?,
    /** The squares with a letter in them, as the board shows them. */
    val filled: Set<Int>,
    val isOngoing: Boolean,
    /** The reader may ask here (A4). */
    val canAsk: Boolean,
    /** The board is on the screen, with nothing over it (A14). */
    val isBoardInSight: Boolean,
)

@Stable
internal class RoomAsking(
    /** Null where nobody can be asked: the demo room, previews. */
    private val asks: AskRoomModel?,
    private val store: GameStore,
    private val clues: AskClues,
    private val flare: RoomFlare,
    private val scope: CoroutineScope,
    private val haptics: () -> SolveHapticPlayer,
    /** What a screen reader is told. */
    private val tell: (String) -> Unit,
    private val cursor: () -> GridSelection,
    /** Puts the reader's cursor somewhere as if they had. */
    private val moveTo: (GridSelection) -> Unit,
    private val makeWay: () -> Unit,
    private val sight: () -> AskSight,
) {
    // MARK: Whom to ask, and the menu

    /** The menu that is up, of a held square or by name. */
    var menu by mutableStateOf<AskMenu?>(null)
        private set
    private val people by derivedStateOf { AskPeople.of(sight().members, asks?.crews.orEmpty(), sight().me) }

    /** A clue has its menu by name as well (A5). */
    val isOffered: Boolean get() = sight().canAsk && !people.isEmpty

    /** The clue the reader is on. */
    val here: FlareClue? get() = clueAt(cursor())

    /** A press held on a square: the menu of the word it is in, the way the cursor is going, and the cursor goes there
     *  (A1). Answers whether there is one. */
    fun hold(cell: Int): Boolean {
        if (!sight().canAsk) return false
        val clue = clues.held(cell, cursor().isAcross) ?: return false
        val next = AskMenu.of(clue, people, flare.isResting, cell) ?: return false
        haptics().play(SolveHaptic.SQUARE_HELD)
        next.selection?.let(moveTo)
        menu = next
        return true
    }

    /** The same by name, for a screen reader and in the clue list. No cursor moves (A5). */
    fun openMenu(clue: FlareClue) {
        makeWay()
        menu = AskMenu.of(clue, people, flare.isResting)
    }

    fun closeMenu() {
        menu = null
    }

    /** One press does one thing (A6). */
    fun choose(choice: AskMenu.Choice, from: AskMenu) {
        menu = null
        when (choice) {
            AskMenu.Choice.Everyone -> flare.callEveryone(AskPeople.called(from.clue, cursor(), sight().filled))
            is AskMenu.Choice.Person -> ask(choice.person, from.clue.named)
        }
    }

    fun ask(person: RosterMember, clue: ClueName) {
        if (asks != null) scope.launch { asks.ask(person, clue) }
    }

    // MARK: What waits, as this board has it

    /** Whoever asked, by clue. A mark goes the instant its clue is filled in on this board (A11, A13). */
    val marks: Map<ClueName, AskMark> by derivedStateOf {
        val room = sight()
        if (room.isOngoing) asks?.book?.marks(clues, room.filled, room.members).orEmpty() else emptyMap()
    }

    /** The line, where it has its turn. A call is before it. */
    private val standing: AskLine? get() = asks?.line?.takeIf { sight().isOngoing && !flare.isStanding }

    /** The line while it is whole and the board is there to go to (A14). */
    val line: AskLine.Showing? get() = standing?.takeIf { it.isWhole && sight().isBoardInSight }?.showing
    val lineAction: AskLine.Action get() = asks?.lineAction(cursor(), sight().filled) ?: AskLine.Action.None

    /** Once the reader has gone on, it is small at the end of the clue (A25). [isClueThere]: the clue bar has the clue in
     *  it and nobody else's words. */
    fun tile(isClueThere: Boolean): AskTile? {
        val line = standing?.takeIf { !it.isWhole && isClueThere } ?: return null
        return line.showing?.let { AskTile(it, line.more) { asks?.openLine() } }
    }

    fun clueAt(at: GridSelection): FlareClue? = clues.at(at.cell, at.isAcross)

    /** The clue a place is known by, the other way where no word runs this way. */
    fun clueBy(at: GridSelection): FlareClue? = clues.held(at.cell, at.isAcross)

    /** The line was pressed, or the way back. */
    fun press() {
        asks?.pressLine(cursor(), sight().filled)?.let(moveTo)
    }

    /** Done with a clue, answered or not (A26). */
    fun dismiss(clue: FlareClue) {
        asks?.dismiss(clue.named)
    }

    /** The reader's own switch for this room (A21). Null offers none. */
    val isMuted: Boolean? get() = asks?.takeIf { it.hasPhone }?.isMuted

    fun mute(muted: Boolean) {
        if (asks != null) scope.launch { asks.mute(muted) }
    }

    // MARK: Hearing

    /** An ask says whether its clue is filled in by this room's own live board (A6). */
    fun listen() {
        asks?.isFilled = { name -> clues.of(name)?.isFilledIn(sight().filled) }
        asks?.onAsked = { haptics().play(SolveHaptic.ASKED) }
    }

    fun leave() {
        asks?.leave()
    }

    /** Every ask of the reader, for as long as the room is there. */
    suspend fun follow() {
        if (asks == null) return
        store.asked.collect { said ->
            val room = sight()
            asks.receive(said, AskContext(clues, room.filled, room.members, room.isOngoing))?.let(tell)
            // Its mark is known from here on, so that the line goes with it however soon the clue is filled in.
            catchUp()
        }
    }

    /** What waits is in no snapshot, so it is read after each (A15). */
    suspend fun refresh() {
        asks?.refresh()
    }

    /** What an ask follows of the room. */
    data class News(
        /** A snapshot has landed, and there is a board to be on. */
        val hasBoard: Boolean,
        val isOngoing: Boolean,
        val canAsk: Boolean,
        /** The line can be seen: its place is nobody else's, and the board is there (A14). */
        val isLineFree: Boolean,
        val clue: ClueName?,
        /** The clue somebody pressed their way here for (A18). */
        val landing: ClueName?,
        val marks: Map<ClueName, AskMark>,
    )

    private var heard: News? = null
    val news: News
        get() {
            val room = sight()
            return News(
                hasBoard = store.welcomes.value > 0, room.isOngoing, room.canAsk, isLineFree = !flare.isStanding && room.isBoardInSight, here?.named, asks?.landing, marks,
            )
        }

    /** The room or the board has other news: the end of the game first, then who sees the line, then what the reader and
     *  the letters did to it. */
    fun catchUp() {
        val was = heard
        val news = news
        if (asks == null || news == was) return
        heard = news
        // The puzzle ended under an open menu (A4).
        if (!news.canAsk) menu = null
        if (news.hasBoard && !news.isOngoing && !(was?.hasBoard == true && !was.isOngoing)) asks.end()
        if (news.isLineFree != was?.isLineFree) asks.freeLine(news.isLineFree)
        // Being on a clue and leaving it ends an ask that found it filled in (A13).
        if (news.hasBoard) asks.stand(news.clue)
        if (news.hasBoard && news.landing != null) land()
        if (news.marks != was?.marks) asks.keepLine(news.marks)
    }

    /** The cursor goes to the clue as if the reader had put it there (A18). A finished room opens as one, and says nothing
     *  (A19). */
    private fun land() {
        val there = asks?.takeLanding(clues, sight().filled) ?: return
        if (!sight().isOngoing) return
        makeWay()
        moveTo(there.at)
        there.filled?.let { asks.arrivedOnFilled(it.named) }
    }
}

/** Asking in the room that [store] has, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomAsking(
    asks: AskRoomModel?, store: GameStore, clues: AskClues, flare: RoomFlare, haptics: SolveHapticPlayer, sight: AskSight, tell: (String) -> Unit, cursor: () -> GridSelection,
    moveTo: (GridSelection) -> Unit, makeWay: () -> Unit,
): RoomAsking {
    val scope = rememberCoroutineScope()
    val player by rememberUpdatedState(haptics)
    val room by rememberUpdatedState(sight)
    val tells by rememberUpdatedState(tell)
    val at by rememberUpdatedState(cursor)
    val moves by rememberUpdatedState(moveTo)
    val way by rememberUpdatedState(makeWay)
    val asking = remember(asks, store, clues, flare) {
        RoomAsking(
            asks, store, clues, flare, scope, haptics = { player }, tell = { tells(it) }, cursor = { at() }, moveTo = { moves(it) }, makeWay = { way() }, sight = { room },
        )
    }
    DisposableEffect(asking) {
        asking.listen()
        onDispose { asking.leave() }
    }
    val welcomes by store.welcomes.collectAsStateWithLifecycle()
    LaunchedEffect(asking) { asking.follow() }
    LaunchedEffect(asking, welcomes) { if (welcomes > 0) asking.refresh() }
    LaunchedEffect(asking, asking.news) { asking.catchUp() }
    return asking
}
