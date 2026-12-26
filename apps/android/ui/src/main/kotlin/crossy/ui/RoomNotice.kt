// The room's notice (twin of iOS RoomNotice.swift): one short line the room says after an action
// whose own surface has already closed. End game confirms in the facts sheet, which closes; remove
// confirms in the roster sheet, which closes; the Share card button fires and the work runs on; Copy
// link closes the share sheet. So when the request fails, or the link lands on the clipboard, nothing
// the person was touching is left to say so. The room says it instead: the check vote's status
// capsule (CheckVoteStatusCapsule, the room's one transient caption), just under the room bar, for a
// few seconds, and TalkBack reads it out in the same beat (RoomScreen).
//
// The composition root posts (it owns the REST calls and the clipboard, AD-2); this file owns the
// words, how long each stands, and the clock. One line at a time: a newer notice replaces the
// standing one and keeps its own clock.

package crossy.ui

import crossy.ui.copy.Copy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What the room has to say, and for how long: a failure long enough to read its sentence, the copy
 *  confirmation a blink. Each failure reads its catalog sentence (EXPERIENCE.md: errors say what went
 *  wrong and what to do). */
enum class RoomNotice(val durationMs: Long) {
    END_GAME_FAILED(4_000),
    REMOVE_FAILED(4_000),
    SHARE_CARD_FAILED(4_000),

    /** Join in never reached the server, or was refused: the person still watches. */
    JOIN_IN_UNREACHED(4_000),
    JOIN_IN_FAILED(4_000),
    LINK_COPIED(1_600),

    /** A TV's code was accepted and Show on a TV has closed: the TV will show the room shortly. */
    TV_CONNECTED(3_200);

    val text: String
        get() = when (this) {
            END_GAME_FAILED -> Copy.room.endGame.failed
            REMOVE_FAILED -> Copy.room.roster.remove.failed
            SHARE_CARD_FAILED -> Copy.share.card.failed
            JOIN_IN_UNREACHED -> Copy.common.errors.network
            JOIN_IN_FAILED -> Copy.common.errors.unknown
            LINK_COPIED -> Copy.room.share.copied
            TV_CONNECTED -> Copy.remote.tv.connected
        }

    companion object {
        /** Why Join in left the person watching. */
        fun joinInFailed(failure: ArrivalFailure): RoomNotice =
            if (failure.code == null) JOIN_IN_UNREACHED else JOIN_IN_FAILED

        /** The confirmation a Copy link earns on this release. Android 13 (API 33) and later shows its
         *  own confirmation whenever an app copies to the clipboard, so the room adds none there (a
         *  second would double it); earlier releases say nothing, so the room says Copied. */
        fun afterCopy(sdkInt: Int): RoomNotice? = if (sdkInt >= 33) null else LINK_COPIED
    }
}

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
        clear = scope.launch {
            delay(notice.durationMs)
            if (_current.value == posted) _current.value = null
        }
    }
}
