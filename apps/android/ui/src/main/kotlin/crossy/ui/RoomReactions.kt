// A room's reactions, all of it but what is drawn (PROTOCOL.md section 9; root DESIGN.md D24): the fan, what is sent
// and how often, the stickers on the board and how long each lives, and what is felt. RoomScreen makes one and says
// where the fan (VerbRow) and the stickers (ReactionStickerLayer) stand.
//
// What else in the room cares about the fan asks whether it is open ([isOpen]), closes it ([close], [tapAway]) or keeps
// it up ([keep]). The stickers are beside the store and never in it, so no snapshot can touch one.

package crossy.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import crossy.store.GameStore
import crossy.store.ReactionEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Stable
internal class RoomReactions(
    private val store: GameStore,
    private val geometry: GridGeometry,
    /** The reader's own five (D25). */
    emojis: List<String>,
    private val scope: CoroutineScope,
    private val haptics: () -> SolveHapticPlayer,
    /** Whether the reader feels a friend's. */
    private val feelsFriends: () -> Boolean,
    private val cursor: () -> GridSelection,
    /** The fan is opening, and whatever else the hands were on stops. */
    private val onOpen: () -> Unit,
    private val clock: () -> Double = ::reactionNow,
) {
    var fan by mutableStateOf(ReactionFanModel(emojis))
        private set
    val isOpen: Boolean get() = fan.isOpen
    var stickers by mutableStateOf(emptyList<ReactionSticker>())
        private set

    private var sentAt = emptyList<Double>()
    private var folding: Job? = null
    private var sweeping: Job? = null

    // MARK: The fan

    /** The fan as a hand has just made it. */
    fun turn(next: ReactionFanModel) {
        val was = fan
        fan = next
        if (next.isOpen && !was.isOpen) onOpen()
        if (next.openedAt != was.openedAt) foldLater(next.openedAt)
    }

    /** A fan that stands by itself folds once nobody has used it for a while. The model knows an old timer. */
    private fun foldLater(openedAt: Double?) {
        folding?.cancel()
        if (openedAt == null) return
        folding = scope.launch {
            delay((ReactionFanModel.TAP_OPEN_IDLE_SECONDS * 1000).toLong())
            turn(fan.idleExpired(openedAt + ReactionFanModel.TAP_OPEN_IDLE_SECONDS))
        }
    }

    fun close() = turn(ReactionFanModel(fan.emojis))

    /** A touch beside the fan. One that stands by itself closes, and one under a finger does not. */
    fun tapAway() = turn(fan.tapAway())

    /** The fan is in use by the key at its end, so its time starts over. */
    fun keep() = turn(fan.kept(clock()))

    /** The reader has chosen another five. */
    fun offer(emojis: List<String>) {
        if (emojis != fan.emojis) turn(ReactionFanModel(emojis))
    }

    // MARK: Sending

    /** Sends one to a square, or to the cursor's. It is on this board at once, since the server says nothing back. One more
     *  than the room takes in a second is not sent and not shown. */
    fun send(emoji: String, cell: Int? = null) {
        val self = store.render.value.selfUserId ?: return
        val now = clock()
        if (!ReactionSendCap.allows(sentAt, now)) return
        sentAt = ReactionSendCap.record(sentAt, now)
        val at = cell ?: cursor().cell
        place(self, emoji, at, now)
        store.react(emoji, at)
        haptics().play(SolveHaptic.REACTION_SENT)
    }

    // MARK: The stickers

    /** What friends send, for as long as the room is there. */
    suspend fun follow() {
        store.reactions.collect(::land)
    }

    /** Felt only on or beside the reader's word, so that a lively room does not buzz. */
    private fun land(event: ReactionEvent) {
        place(event.userId, event.emoji, event.cell, clock())
        if (feelsFriends() && ReactionProximity.landsNearActiveWord(event.cell, cursor(), geometry)) haptics().play(SolveHaptic.REACTION_LANDED)
    }

    private fun place(userId: String, emoji: String, cell: Int, now: Double) {
        stickers = ReactionBook.place(stickers, userId, emoji, cell, now)
        sweepLater()
    }

    /** Takes each away as its time is over, by when it has faded. */
    private fun sweepLater() {
        sweeping?.cancel()
        val next = ReactionBook.nextExpiry(stickers) ?: return
        sweeping = scope.launch {
            val wait = ((next - clock()) * 1000).toLong()
            if (wait > 0) delay(wait + 20)
            stickers = ReactionBook.sweep(stickers, clock())
            sweepLater()
        }
    }
}

/** The reactions of the room that [store] has, for as long as the room is on the screen. */
@Composable
internal fun rememberRoomReactions(
    store: GameStore, geometry: GridGeometry, emojis: List<String>, haptics: SolveHapticPlayer, feelsFriends: Boolean, cursor: () -> GridSelection, onOpen: () -> Unit,
): RoomReactions {
    val scope = rememberCoroutineScope()
    val player by rememberUpdatedState(haptics)
    val feels by rememberUpdatedState(feelsFriends)
    val at by rememberUpdatedState(cursor)
    val opens by rememberUpdatedState(onOpen)
    val reactions = remember(store, geometry) {
        RoomReactions(store, geometry, emojis, scope, haptics = { player }, feelsFriends = { feels }, cursor = { at() }, onOpen = { opens() })
    }
    SideEffect { reactions.offer(emojis) }
    LaunchedEffect(reactions) { reactions.follow() }
    return reactions
}
