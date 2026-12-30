// The room's notice (twin of iOS RoomNotice.swift): one short line the room says after an action
// whose own surface has already closed. End game confirms in the facts sheet, which closes; remove
// confirms in the roster sheet, which closes; the Share card button fires and the work runs on; Copy
// link closes the share sheet. So when the request fails, or the link lands on the clipboard, nothing
// the person was touching is left to say so. The room says it instead: the check vote's status
// capsule (CheckVoteStatusCapsule, the room's one transient caption), just under the room bar, for a
// few seconds, and TalkBack reads it out in the same beat (RoomScreen).
//
// The composition root posts (it owns the REST calls and the clipboard, AD-2), and the room posts what
// calling it to a clue came to; this file owns the words, how long each stands, and the clock. One line at a time: a newer notice replaces the
// standing one and keeps its own clock.

package crossy.ui

import crossy.protocol.ClueName
import crossy.ui.asks.AskWords
import crossy.ui.copy.Copy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What the room has to say, and for how long: a failure long enough to read its sentence, the copy
 *  confirmation a blink, the call's own lines a moment. Each failure reads its catalog sentence
 *  (EXPERIENCE.md: errors say what went wrong and what to do). */
data class RoomNotice(
    val text: String,
    val durationMs: Long,
    /** The room was called and somebody of it is away: their faces stand with the line (design/solve/ASKING.md A8). */
    val called: RoomCalled? = null,
) {
    companion object {
        val END_GAME_FAILED get() = RoomNotice(Copy.room.endGame.failed, 4_000)
        val REMOVE_FAILED get() = RoomNotice(Copy.room.roster.remove.failed, 4_000)
        val SHARE_CARD_FAILED get() = RoomNotice(Copy.share.card.failed, 4_000)
        val LINK_COPIED get() = RoomNotice(Copy.room.share.copied, 1_600)

        /** A TV's code was accepted and Show on a TV has closed: the TV will show the room shortly. */
        val TV_CONNECTED get() = RoomNotice(Copy.remote.tv.connected, 4_000)

        /** A plain tap on the call key sends nothing; this teaches the hold (design/solve/FLARE.md F3). */
        val FLARE_HOLD_HINT get() = RoomNotice(Copy.room.flare.holdHint, (FlareButton.HINT_SECONDS * 1000).toLong())

        /** The room was called to [clue]: the caller's own quiet line (F5). */
        fun flareSent(clue: FlareClue): RoomNotice = RoomNotice(FlareWords.sent(clue), (FlareButton.SENT_SECONDS * 1000).toLong())

        /** The same, with whoever of the room is away, for longer: pressing a face asks that person about the clue. */
        fun roomCalled(clue: FlareClue, away: List<RosterMember>): RoomNotice =
            RoomNotice(FlareWords.sent(clue), CALLED_MS, RoomCalled(clue, away))

        /** Somebody was asked (design/solve/ASKING.md A9). The same words whatever becomes of the question. */
        fun asked(name: String, clue: ClueName): RoomNotice =
            RoomNotice(Copy.asking.sent(name = name, label = AskWords.label(clue)), (FlareButton.SENT_SECONDS * 1000).toLong())

        /** What became of a puzzle and a crew, said where nothing else is left to say it. */
        fun ofCrews(line: String): RoomNotice = RoomNotice(line, 4_000)

        /** Nobody was asked, and why (A10). */
        fun notAsked(why: String): RoomNotice = RoomNotice(why, 4_000)

        /** The clue somebody came for was filled in since they were asked (A19). */
        fun clueFilledIn(clue: ClueName): RoomNotice = RoomNotice(Copy.asking.arrived.filledIn(label = AskWords.label(clue)), 4_000)

        internal const val CALLED_MS = 6_000L

        /** Why Join in left the person watching: it never reached the server, or was refused. */
        fun joinInFailed(failure: ArrivalFailure): RoomNotice =
            RoomNotice(if (failure.code == null) Copy.common.errors.network else Copy.common.errors.unknown, 4_000)

        /** The confirmation a Copy link earns on this release. Android 13 (API 33) and later shows its
         *  own confirmation whenever an app copies to the clipboard, so the room adds none there (a
         *  second would double it); earlier releases say nothing, so the room says Copied. */
        fun afterCopy(sdkInt: Int): RoomNotice? = if (sdkInt >= 33) null else LINK_COPIED
    }
}

/** The clue the room was called to, and whoever of the room is away, the most recently here first. */
data class RoomCalled(val clue: FlareClue, val away: List<RosterMember>)

/** One post of a notice. [seq] tells two posts of the same notice apart, so a second Copy link is
 *  shown and read out again. */
data class PostedRoomNotice(val notice: RoomNotice, val seq: Int)

/** The standing line, or null. [scope] runs each line's clock; the room's composition scope in the
 *  app, a test scope in tests. */
class RoomNoticeModel(private val scope: CoroutineScope) {
    private val _current = MutableStateFlow<PostedRoomNotice?>(null)
    val current: StateFlow<PostedRoomNotice?> = _current.asStateFlow()

    private var seq = 0
    private var clear: Job? = null

    /** Say [notice] now, replacing any standing line, and take it down when its time is up. */
    fun post(notice: RoomNotice) {
        clear?.cancel()
        val posted = PostedRoomNotice(notice, ++seq)
        _current.value = posted
        time(posted)
    }

    /** A finger or the focus is on the standing line, or has gone from it. The line does not leave under either, and
     *  has its whole time again after. */
    fun hold(isHeld: Boolean) {
        val posted = _current.value ?: return
        clear?.cancel()
        if (!isHeld) time(posted)
    }

    /** What the line offered was taken. */
    fun dismiss() {
        clear?.cancel()
        _current.value = null
    }

    private fun time(posted: PostedRoomNotice) {
        clear = scope.launch {
            delay(posted.notice.durationMs)
            if (_current.value == posted) _current.value = null
        }
    }
}
