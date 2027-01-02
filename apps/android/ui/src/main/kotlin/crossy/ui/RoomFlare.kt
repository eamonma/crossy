// Calling the room, and being called (PROTOCOL.md section 9; design/solve/FLARE.md), all of it but what is drawn: the
// call this phone shows, the board stepping back for it, going there and back, and the reader's own key, with what is
// felt and what a screen reader is told. RoomScreen makes one and says where FlareLayer, the key (VerbRow) and the
// marks on the board (CrossyGrid) stand.
//
// Where it meets the rest of the room:
//   The fan: the key stands in it, so a key in use keeps it up ([onKeyUsed]), and a fan that closes lets go of the key.
//   The clue bar: what the sender is told is a message there like any other ([post]). Somebody else's call is in the
//   room's own bar, which takes nothing from the clue, and there an ask waits for it ([isStanding]).
//   The board: its marks are FlareLayer.kt's, and how strong they are and how far the rest steps back is [motion].

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import crossy.protocol.DisplayName
import crossy.protocol.GameStatus
import crossy.protocol.Role
import crossy.store.FlareEvent
import crossy.store.GameStore
import crossy.store.RenderModel
import crossy.store.SyncState
import crossy.ui.asks.AskClues
import kotlin.math.ceil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

@Stable
internal class RoomFlare(
    private val store: GameStore,
    private val clues: AskClues,
    private val scope: CoroutineScope,
    private val haptics: () -> SolveHapticPlayer,
    /** What a screen reader is told. */
    private val tell: (String) -> Unit,
    /** What the sender is told. */
    private val post: (RoomNotice) -> Unit,
    /** The board is on the screen, with nothing over it (F16). */
    private val isBoardInSight: () -> Boolean,
    private val cursor: () -> GridSelection,
    /** Puts the reader's cursor somewhere as if they had (F12). */
    private val moveTo: (GridSelection) -> Unit,
    /** Whoever of the room is away and can be asked (ASKING.md A8). */
    private val away: () -> List<RosterMember>,
    private val onKeyUsed: () -> Unit,
    private val isStill: () -> Boolean,
    private val clock: () -> Double,
    /** Does something as the next frame is drawn. */
    private val onFrame: suspend (() -> Unit) -> Unit = { then -> withFrameMillis { then() } },
) {
    private var shelf by mutableStateOf(FlareShelf())
    private var button by mutableStateOf(FlareButton())

    /** What is said of a call is read off the clock, so whatever reads that reads this too. */
    private var tick by mutableIntStateOf(0)
    var duck by mutableStateOf(BoardDuck())
        private set

    /** The marks' strength and how far the board has stepped back, for each frame while either moves. Read while
     *  drawing and nowhere else. */
    var motion by mutableStateOf(FlareFrame.REST)
        private set

    private var watching: Job? = null
    private var moving: Job? = null
    private var holding: Job? = null

    // MARK: What is shown

    /** The call on this phone, until the last of it has gone. */
    val shown: ShownFlare? get() = shelf.shown
    val isStanding: Boolean get() = shown != null

    /** The line is there with the marks, and for as long as it offers the way back. */
    val isLineUp: Boolean
        get() {
            tick
            return shown?.let { clock() < it.lineHoldUntil } ?: false
        }

    /** Where the reader was before they went, while that is offered. */
    val wayBack: GridSelection?
        get() {
            tick
            return shown?.takeIf { it.offersBack(clock()) }?.wentFrom
        }

    fun clueAt(at: GridSelection): FlareClue? = clues.at(at.cell, at.isAcross)

    /** The clue a place is known by, the other way where no word runs this way. */
    fun clueBy(at: GridSelection): FlareClue? = clues.held(at.cell, at.isAcross)

    fun nameOf(userId: String): String? = store.render.value.participants.firstOrNull { it.userId == userId }?.displayName

    // MARK: Being called

    /** Every call, for as long as the room is there. */
    suspend fun follow() = coroutineScope {
        launch { store.flares.collect(::called) }
        launch { store.render.map { it.status }.distinctUntilChanged().filter { it != GameStatus.ONGOING }.collect { end() } }
        launch { store.render.map(::offersKey).distinctUntilChanged().filter { !it }.collect { letGo() } }
    }

    private fun called(event: FlareEvent) {
        val room = store.render.value
        val step = shelf.receive(event, clock(), FlareContext(room.selfUserId, room.status == GameStatus.ONGOING, isBoardInSight(), clues::at))
        val arrival = step.arrival
        if (arrival == FlareShelf.Arrival.None) return
        if (arrival is FlareShelf.Arrival.New) duck = duck.requested(BoardDuck.Request(arrival.forward), clock(), isStill())
        // Once for a call, and once more for each new name in it (F18).
        val isNamed = arrival == FlareShelf.Arrival.Joined && shown?.callers.orEmpty().any { it.userId == event.userId }
        stand(step.shelf)
        if (!isNamed) step.shelf.shown?.let { tell(FlareWords(it.callers, it.clue, ::nameOf).announce) }
    }

    /** The game is over, and no call is left on it (F10). */
    private fun end() {
        duck = BoardDuck()
        stand(shelf.dismissed())
    }

    private fun stand(next: FlareShelf) {
        shelf = next
        look()
        move()
    }

    /** What is over goes, and the next thing that changes by itself has somebody to wake for it: the way back closing, the
     *  line going, and the end. Both by one reading of the time. By two, an end that came between them would be not yet to
     *  the first and past to the second, and the call would stand for good. */
    private fun look() {
        watching?.cancel()
        val now = clock()
        shelf = shelf.swept(now)
        val shown = shown ?: return
        val next = listOfNotNull(shown.wentAt?.let { it + FlareClock.BACK_SECONDS }, shown.lineHoldUntil, shelf.endsAt()).filter { it > now }.minOrNull() ?: return
        watching = scope.launch {
            delay(ceil((next - now) * 1000).toLong() + 1)
            tick++
            look()
            if (!isStanding) move()
        }
    }

    /** The marks come in, stay, and go, and the board steps back and comes again (F9, F10). */
    private fun move() {
        moving?.cancel()
        sample()
        val shown = shown
        if (shown == null && duck.startedAt == null) return
        moving = scope.launch {
            val arrived = maxOf(duck.endsAt() ?: 0.0, shown?.let { it.arrivedAt + FlareClock.fadeIn(isStill()) } ?: 0.0)
            sampleUntil(arrived)
            if (shown == null) return@launch
            val hold = shown.holdUntil - clock()
            if (hold > 0) delay((hold * 1000).toLong())
            sampleUntil(shown.holdUntil + FlareClock.fadeOut(isStill()))
        }
    }

    private suspend fun sampleUntil(end: Double) {
        while (clock() < end) onFrame(::sample)
        sample()
    }

    private fun sample() {
        val now = clock()
        motion = FlareFrame(shown?.marksOpacity(now, isStill()) ?: 0f, duck.depth(now))
    }

    // MARK: Going there, and back (F12)

    fun go() {
        val now = clock()
        val (next, there) = shelf.swept(now).go(cursor(), now) ?: return look()
        stand(next)
        moveTo(there)
    }

    fun goBack() {
        val (next, left) = shelf.back(clock()) ?: return
        stand(next)
        moveTo(left)
    }

    /** On this phone only. */
    fun dismiss() = stand(shelf.dismissed())

    // MARK: The reader's own key (F1 to F5)

    /** Whoever plays in a room that knows them, while it is being solved (F2). */
    private fun offersKey(room: RenderModel): Boolean =
        room.status == GameStatus.ONGOING && room.sync != SyncState.CONNECTING && room.selfUserId != null &&
            room.participants.none { it.userId == room.selfUserId && it.role == Role.SPECTATOR }

    /** The key, with the reader's own marker on it as their puck has it. Null where they have none. */
    fun key(room: RenderModel, ground: GridGround): CallKey? {
        val me = room.selfUserId?.takeIf { offersKey(room) } ?: return null
        val person = room.participants.firstOrNull { it.userId == me }
        return CallKey(
            DisplayName.initialOf(person?.displayName ?: ""), ground.rosterColor(puckIdentity(me, person?.color)), button, now = clock,
            onDown = ::keyDown, onUp = { take(button.released(clock())) }, onActivate = { take(button.activated(clock())) },
        )
    }

    /** It has called, or a clue's menu has, and neither calls again yet (F5). */
    val isResting: Boolean get() = button.isResting(clock())

    /** A finger is on the key, and calls once it has been there for long enough (F3). */
    private fun keyDown() {
        button = button.pressed(clock())
        onKeyUsed()
        holding?.cancel()
        holding = scope.launch { while (button.isHolding) onFrame { take(button.ticked(clock())) } }
    }

    /** The key has gone from under the finger (F2). */
    fun letGo() {
        button = button.cancelled()
    }

    private fun take(step: FlareButton.Step) {
        button = step.button
        when (step.effect) {
            FlareButton.Effect.HINT -> post(RoomNotice.FLARE_HOLD_HINT)
            FlareButton.Effect.SEND -> {
                send(FlareTarget.of(cursor()) { cell, isAcross -> clues.at(cell, isAcross) != null })
                onKeyUsed()
            }
            FlareButton.Effect.NONE -> Unit
        }
    }

    /** Everybody, from a clue's menu (ASKING.md A7). */
    fun callEveryone(there: GridSelection) {
        val step = button.activated(clock())
        button = step.button
        if (step.effect == FlareButton.Effect.SEND) send(there)
    }

    /** Nothing moves here. Where somebody is away, the line that says the room was called has their faces (A8). */
    private fun send(there: GridSelection) {
        store.flare(there.cell, there.direction)
        haptics().play(SolveHaptic.FLARE_SENT)
        val clue = clueAt(there) ?: return
        val away = away()
        post(if (away.isEmpty()) RoomNotice.flareSent(clue) else RoomNotice.roomCalled(clue, away))
    }
}

/** The calls of the room that [store] has, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomFlare(
    store: GameStore, clues: AskClues, haptics: SolveHapticPlayer, reduceMotion: Boolean, clock: () -> Double, isBoardInSight: Boolean, isFanOpen: Boolean, tell: (String) -> Unit,
    post: (RoomNotice) -> Unit, cursor: () -> GridSelection, moveTo: (GridSelection) -> Unit, away: () -> List<RosterMember>, onKeyUsed: () -> Unit,
): RoomFlare {
    val scope = rememberCoroutineScope()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val player by rememberUpdatedState(haptics)
    val isStill by rememberUpdatedState(reduceMotion)
    val time by rememberUpdatedState(clock)
    val isInSight by rememberUpdatedState(isBoardInSight)
    val tells by rememberUpdatedState(tell)
    val posts by rememberUpdatedState(post)
    val at by rememberUpdatedState(cursor)
    val moves by rememberUpdatedState(moveTo)
    val whoIsAway by rememberUpdatedState(away)
    val used by rememberUpdatedState(onKeyUsed)
    val flare = remember(store, clues) {
        RoomFlare(
            store, clues, scope, haptics = { player }, tell = { tells(it) }, post = { posts(it) },
            isBoardInSight = { isInSight && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) },
            cursor = { at() }, moveTo = { moves(it) }, away = { whoIsAway() }, onKeyUsed = { used() }, isStill = { isStill }, clock = { time() },
        )
    }
    LaunchedEffect(flare) { flare.follow() }
    LaunchedEffect(flare, isFanOpen) { if (!isFanOpen) flare.letGo() }
    return flare
}
