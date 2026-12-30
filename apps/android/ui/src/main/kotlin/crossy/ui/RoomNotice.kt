// What the room says of itself (twin of iOS RoomNotice.swift): one short line after an action whose own surface has
// already closed. End game confirms in the facts sheet, which closes; remove confirms in the roster sheet, which closes;
// the Share card button fires and the work runs on; Copy link closes the share sheet. So when the request fails, or the
// link lands on the clipboard, nothing the person was touching is left to say so. The clue bar says it instead, which is
// the room's heading (inplace/ClueBarSays.kt), for a few seconds, and TalkBack reads it out in the same beat. A finished
// room has no clue bar, and says it on paper under the room's own bar.
//
// The composition root posts (it owns the REST calls and the clipboard, AD-2), and the room posts what calling it to a
// clue came to; this file owns the words, how long each stands, and where. A newer line takes the place of the one
// standing and keeps its own time.

package crossy.ui

import androidx.compose.runtime.Stable
import crossy.protocol.ClueName
import crossy.ui.asks.AskWords
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places

/** What the room has to say, and for how long: a failure long enough to read its sentence, the copy
 *  confirmation a blink, the call's own lines a moment. Each failure reads its catalog sentence
 *  (EXPERIENCE.md: errors say what went wrong and what to do). */
data class RoomNotice(
    val text: String,
    val durationMs: Long,
    /** The room was called and somebody of it is away: their faces stand with the line (design/solve/ASKING.md A8). */
    val called: RoomCalled? = null,
    val isFailure: Boolean = false,
    /** Join in is still there to say why it did nothing. The rest have nothing left that was pressed. */
    val isOfJoinIn: Boolean = false,
) {
    companion object {
        val END_GAME_FAILED get() = RoomNotice(Copy.room.endGame.failed, 4_000, isFailure = true)
        val REMOVE_FAILED get() = RoomNotice(Copy.room.roster.remove.failed, 4_000, isFailure = true)
        val SHARE_CARD_FAILED get() = RoomNotice(Copy.share.card.failed, 4_000, isFailure = true)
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
        fun ofCrews(line: String, isFailure: Boolean = false): RoomNotice = RoomNotice(line, 4_000, isFailure = isFailure)

        /** Nobody was asked, and why (A10). */
        fun notAsked(why: String): RoomNotice = RoomNotice(why, 4_000)

        /** The clue somebody came for was filled in since they were asked (A19). */
        fun clueFilledIn(clue: ClueName): RoomNotice = RoomNotice(Copy.asking.arrived.filledIn(label = AskWords.label(clue)), 4_000)

        internal const val CALLED_MS = 6_000L

        /** Why Join in left the person watching: it never reached the server, or was refused. */
        fun joinInFailed(failure: ArrivalFailure): RoomNotice =
            RoomNotice(if (failure.code == null) Copy.common.errors.network else Copy.common.errors.unknown, 4_000, isFailure = true, isOfJoinIn = true)

        /** The confirmation a Copy link earns on this release. Android 13 (API 33) and later shows its
         *  own confirmation whenever an app copies to the clipboard, so the room adds none there (a
         *  second would double it); earlier releases say nothing, so the room says Copied. */
        fun afterCopy(sdkInt: Int): RoomNotice? = if (sdkInt >= 33) null else LINK_COPIED
    }
}

/** The clue the room was called to, and whoever of the room is away, the most recently here first. */
data class RoomCalled(val clue: FlareClue, val away: List<RosterMember>)

/** One room's own place among what the app says. What it said is there when the person comes back within its time, and
 *  Undo still works then. */
@Stable
class RoomNoticeModel(val places: Places, val gameId: String = "") {
    /** Say [notice] now, in place of any line standing. */
    fun post(notice: RoomNotice) = places.post(
        notice.text, if (notice.isOfJoinIn) Place.JoinIn(gameId) else Place.Room(gameId), isFailure = notice.isFailure,
        time = Places.Time.Millis(notice.durationMs), called = notice.called,
    )

    /** What stands is over. */
    fun dismiss() = places.finish(Place.Room(gameId))

    // A crew about to be invited

    /** Said until [unkeep], for as long as inviting it can be undone and the server is hearing. It has a place of its own:
     *  another message has the bar before it, and it is there again after. Its time is the caller's, and [onHeld] says when
     *  to stop that: for a finger or the focus on it, and for a message over it. */
    internal fun keep(text: String, onHeld: (Boolean) -> Unit, onAway: () -> Unit, onUndo: () -> Unit) {
        dismiss()
        places.post(text, Place.Inviting(gameId), time = Places.Time.Owners(onHeld), gone = onAway, undo = onUndo)
    }

    /** The server is hearing, and it is too late for Undo. */
    internal fun keepTooLate() = places.tooLate(Place.Inviting(gameId))

    internal fun unkeep() = places.withdraw(Place.Inviting(gameId))
}
