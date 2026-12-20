// The phone remote (PROTOCOL.md §9a; twin of iOS RoomFollower). With a TV in the room the endgame's
// own controls drive the room's shared replay and follow it: the person's touches go into the follow
// fold (:party) and out as `movePlayback`, and the room's notices come back through the fold onto the
// player. With no TV the fold is alone and nothing is sent. It also carries the shown word: a word's
// view offers Show on TV while this phone is in date, Close while that word is up, and the room's
// line says who is showing which word.
//
// Android's displayed rows are the shared rows (SharedRows), so a row index means the same here and
// on the wire. A hold at a pick, its release and the catch-up go to the player's own (PlayerHandle):
// play stands at the end of the pick's floor until the TV's cue or HOLD_WAIT_MS, and a catch-up
// finishes the floor before it travels. Scrubs go out at most every SCRUB_SPACING_MS (§9a's rate).
// Reduce Motion follows by pick and drives by stepping: the fold steps instead of gliding, and the
// player is never set playing.

package crossy.ui

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.party.FollowConfig
import crossy.party.FollowEffect
import crossy.party.FollowInput
import crossy.party.FollowLog
import crossy.party.FollowMode
import crossy.party.FollowSelf
import crossy.party.FollowState
import crossy.party.FollowThen
import crossy.party.FollowTouch
import crossy.party.LogRowKind
import crossy.party.MovePlaybackCue
import crossy.party.MovePlaybackTouch
import crossy.party.PlaybackNotice
import crossy.party.PlaybackState
import crossy.party.PlaybackVia
import crossy.party.PlaybackWord
import crossy.party.RoomPlayback
import crossy.party.WordDirection
import crossy.party.follow
import crossy.protocol.Direction
import crossy.store.PartyFrame
import crossy.store.endgame.PlayState
import crossy.store.endgame.PlayerEvent
import crossy.store.endgame.PlayerHandle
import crossy.store.endgame.Touch
import crossy.ui.copy.Copy
import java.util.UUID
import crossy.protocol.MovePlaybackMessage as WireMove
import crossy.protocol.PlaybackMessage as WireNotice
import crossy.protocol.PlaybackState as WireState
import crossy.protocol.PlaybackVia as WireVia
import crossy.protocol.PlaybackWord as WireWord
import crossy.protocol.RoomPlayback as WireRoom

/** The player as the follower drives it: the endgame's [PlayerHandle], or a test's stand-in. */
interface RemoteHandle {
    val row: Int
    val state: PlayState

    /** Wall seconds until a hold stands still; zero when standing or with no hold. */
    val holdLeft: Double
    fun seek(row: Int, glide: Boolean)
    fun play()
    fun pause()
    fun hold(row: Int)
    fun releaseHold()
    fun catchUp(row: Int)
    fun subscribe(listener: (PlayerEvent) -> Unit): () -> Unit
}

/** The endgame's handle as a [RemoteHandle]. */
fun PlayerHandle.asRemote(): RemoteHandle = object : RemoteHandle {
    override val row: Int get() = this@asRemote.row
    override val state: PlayState get() = this@asRemote.state
    override val holdLeft: Double get() = this@asRemote.holdLeft
    override fun seek(row: Int, glide: Boolean) = this@asRemote.seek(row, glide)
    override fun play() = this@asRemote.play()
    override fun pause() = this@asRemote.pause()
    override fun hold(row: Int) = this@asRemote.hold(row)
    override fun releaseHold() = this@asRemote.releaseHold()
    override fun catchUp(row: Int) = this@asRemote.catchUp(row)
    override fun subscribe(listener: (PlayerEvent) -> Unit) = this@asRemote.subscribe(listener)
}

/** Who moved the room's replay, said for a beat over the bar. */
data class RoomMover(val userId: String, val name: String, val verb: String, val serial: Int) {
    val line: String get() = Copy.endgame.remote.moved(verb = verb, name = name)
}

/** The word up on the room's TVs, and the line that says so. */
data class RoomShownWord(val word: PlaybackWord, val by: String, val mine: Boolean, val line: String)

/** What a word's view offers for the TV. */
enum class WordControl {
    SHOW,
    CLOSE,
    ;

    /** The keys the view holds: Show on TV; while the word is up, Show again, which plays its tries
     *  on the TV again, and Close (web WordOnTv, iOS RoomWordControl.keys). */
    val keys: List<WordKey>
        get() = when (this) {
            SHOW -> listOf(WordKey.SHOW)
            CLOSE -> listOf(WordKey.AGAIN, WordKey.CLOSE)
        }
}

/** One key of a word's TV control. */
enum class WordKey { SHOW, AGAIN, CLOSE }

/** What the bar shows (iOS RoomRemoteFace). */
enum class RemoteFace {
    /** No TV in the room: the endgame as it is alone. */
    HIDDEN,

    /** Watching together is off: the bar is the person's, its TV button quiet. */
    ALONE,

    /** Following the room: the bar drives it. */
    FOLLOWING,

    /** Stepped out: Back to the room and Play from here. */
    OUT,

    /** Stepped out because this phone's rows are not the room's: Play from here alone. */
    OUT_OF_DATE,
}

@Stable
class RoomFollower(
    me: String,
    fp: String,
    kinds: List<LogRowKind>,
    private val handle: RemoteHandle,
    /** Send a `movePlayback` (the store's). */
    private val send: (WireMove) -> Unit,
    reduceMotion: Boolean,
    /** A member's display name, null for one the room no longer lists. */
    private val nameOf: (String) -> String?,
    /** A word's name as the endgame says it ("17 Across"). */
    private val clueName: (PlaybackWord) -> String,
    /** Run a block after a delay in milliseconds, on the thread the view draws on. */
    private val schedule: (Long, () -> Unit) -> Unit,
    private val newNonce: () -> String = { UUID.randomUUID().toString() },
    /** Say a line to TalkBack. */
    private val say: (String) -> Unit = {},
    /** Each row's time on the solve clock, for where the room stands. */
    private val times: List<Double> = emptyList(),
    /** The clock scrubs are spaced on, in milliseconds. */
    private val now: () -> Long = { System.nanoTime() / 1_000_000 },
) {
    private var config = FollowConfig(FollowSelf.Member(me), FollowLog(fp, kinds), reduceMotion)
    private val rowCount = kinds.size
    var state by mutableStateOf(
        FollowState(FollowMode.Alone, 0, 0, null, emptyList(), null, handle.row, null, false, false, null),
    )
        private set
    var mover by mutableStateOf<RoomMover?>(null)
        private set
    var shown by mutableStateOf<RoomShownWord?>(null)
        private set
    var outOfDate by mutableStateOf(false)
        private set

    private val queue = ArrayDeque<FollowInput>()
    private var folding = false
    private var driving = false
    private var heardScreens = false
    private var serial = 0
    private var holdSerial = 0
    private var lastScrubAt: Long? = null
    private var pendingScrub: Int? = null
    private var scrubWaiting = false
    private val unsubscribe = handle.subscribe(::heard)

    /** Stop hearing the player. */
    fun stop() = unsubscribe()

    /** Watching together, as its switch reads: on unless this phone is its own. */
    val watching: Boolean get() = state.mode != FollowMode.Alone

    /** What the bar shows. */
    val face: RemoteFace
        get() = when {
            state.screens <= 0 -> RemoteFace.HIDDEN
            state.mode == FollowMode.Alone -> RemoteFace.ALONE
            state.mode == FollowMode.Following -> RemoteFace.FOLLOWING
            outOfDate -> RemoteFace.OUT_OF_DATE
            else -> RemoteFace.OUT
        }

    /** Stepped out of the room's replay: the bar offers Back to the room and Play from here. */
    val out: Boolean get() = face == RemoteFace.OUT

    /** The room's row, when its rows are this phone's. */
    val roomRow: Int?
        get() {
            val room = state.room ?: return null
            return if (room.fp == config.log?.fp) room.row else null
        }

    /** The TV stages, the phones glance (ENDGAME-SURFACE.md 2.8, rule 17): while this phone follows a
     *  room that plays on a TV, the page keeps the board, the strip and the bar, and the log steps
     *  away. Paused, at the end (where the room's play stays playing once it has run out), alone, out
     *  or with no TV, the page is the phone's. */
    val quiet: Boolean
        get() = face == RemoteFace.FOLLOWING && state.room?.state == PlaybackState.Playing &&
            (state.room?.row ?: 0) < rowCount - 1

    /** Where the room stands on the solve clock, as clock digits; the end row's time when no one has
     *  pressed yet. */
    val roomTime: String?
        get() {
            if (state.room == null) return times.lastOrNull()?.let { crossy.store.endgame.clockDigits(it) }
            val row = roomRow ?: return null
            return times.getOrNull(row)?.let { crossy.store.endgame.clockDigits(it) }
        }

    /** The TV menu's line and the TV button's spoken value. While a word is up the TV shows the word,
     *  not the replay, so the line names the word as the shown-word line does. */
    val stateLine: String
        get() {
            if (!watching) return Copy.endgame.remote.alone
            shown?.let { return it.line }
            val time = roomTime ?: return Copy.endgame.remote.outOfDate
            val playing = state.room?.state == PlaybackState.Playing
            return Copy.endgame.remote.tvState(state = if (playing) "playing" else "paused", time = time)
        }

    /** Watching together, from the TV menu's switch. */
    fun setWatching(on: Boolean) = fold(FollowInput.Watching(on))

    /** Reduce Motion changed: the fold follows by pick under it. */
    fun setReduceMotion(on: Boolean) {
        if (on == config.reduceMotion) return
        config = FollowConfig(config.self, config.log, on)
    }

    /** The mover's beat ends early: a press went through it. */
    fun endBeat() {
        mover = null
    }

    /** What a word's view offers: Show on TV with a TV in the room while this phone is in date, and
     *  Close while that word is up. Nothing otherwise. */
    fun wordControl(word: PlaybackWord): WordControl? {
        if (state.screens <= 0 || outOfDate) return null
        return if (shown?.word == word) WordControl.CLOSE else WordControl.SHOW
    }

    /** While [word] is the word up on the room's TVs and this phone may move it, the word's view keeps
     *  only the word's controls: its name, the pager, Show again, Close, the clue and the room's play
     *  key (WORD-ON-TV.md). Story's rows, tape, its own close and replay fold away until the word
     *  closes. The phone that showed it folds at once; another member's line opens the same (iOS
     *  RoomFollower.folds). */
    fun folds(word: PlaybackWord): Boolean = wordControl(word) == WordControl.CLOSE

    /** The word's view turned from [from] to [to] (the pager). Folded, the new word goes up on the
     *  TV in the last one's place, so the view stays folded on it; unfolded the pager only turns the
     *  page (WORD-ON-TV.md, iOS RoomFollower.turned). */
    fun turned(from: PlaybackWord, to: PlaybackWord) {
        if (to == from || !folds(from)) return
        show(to)
    }

    /** Show a word on the room's TVs. */
    fun show(word: PlaybackWord) {
        if (wordControl(word) == null) return
        fold(FollowInput.Touch(FollowTouch.ShowWord(word), newNonce()))
    }

    /** Take the shown word down. */
    fun closeShown() {
        if (shown == null || outOfDate) return
        fold(FollowInput.Touch(FollowTouch.CloseWord, newNonce()))
    }

    /** Back to the room's place, after stepping out. */
    fun back() = fold(FollowInput.Pill.Back)

    /** Play the room's replay for everyone from where this phone stands. */
    fun playFromHere() = fold(FollowInput.Pill.PlayFromHere(handle.row, newNonce()))

    /** A frame from the store. */
    fun heard(frame: PartyFrame) {
        when (frame) {
            is PartyFrame.Snapshot -> {
                fold(FollowInput.Snapshot(frame.playback?.toParty()))
                heardScreens(frame.screens)
            }
            is PartyFrame.Notice -> fold(FollowInput.Notice(frame.notice.toParty()))
            is PartyFrame.Screens -> heardScreens(frame.count)
        }
    }

    private fun heardScreens(count: Int) {
        val was = state.screens
        if (count == was && heardScreens) return
        heardScreens = true
        fold(FollowInput.Screens(count))
        if (was == 0 && count > 0) fold(FollowInput.Watching(true))
        else if (count == 0 && was > 0) fold(FollowInput.Watching(false))
    }

    private fun heard(event: PlayerEvent) {
        if (driving) return
        when (event) {
            is Touch -> touched(event)
            is PlayerEvent.Moved -> {
                if (event.state != PlayState.PLAYING) return
                if (config.log?.rows?.getOrNull(event.row)?.let { it != LogRowKind.Word } != true) return
                fold(FollowInput.Reached(event.row, newNonce()))
            }
        }
    }

    private fun touched(touch: Touch) {
        val input: FollowTouch = when (touch) {
            is Touch.Press -> FollowTouch.Press(touch.row, touch.state.party())
            is Touch.Scrub -> return scrub(touch.row)
            is Touch.Release -> {
                pendingScrub = null
                lastScrubAt = null
                FollowTouch.Release(touch.row, touch.state.party())
            }
            is Touch.Browse -> FollowTouch.Browse(touch.row)
            Touch.PeekOpen -> FollowTouch.PeekOpen
            Touch.PeekClose -> FollowTouch.PeekClose
        }
        fold(FollowInput.Touch(input, newNonce()))
    }

    /** Scrubs go out at most every [SCRUB_SPACING_MS]: the latest row waits for the next window. */
    private fun scrub(row: Int) {
        val t = now()
        val last = lastScrubAt
        if (last != null && t - last < SCRUB_SPACING_MS) {
            pendingScrub = row
            if (scrubWaiting) return
            scrubWaiting = true
            schedule(SCRUB_SPACING_MS - (t - last)) { flushScrub() }
            return
        }
        lastScrubAt = t
        fold(FollowInput.Touch(FollowTouch.Scrub(row), newNonce()))
    }

    private fun flushScrub() {
        scrubWaiting = false
        val row = pendingScrub ?: return
        pendingScrub = null
        lastScrubAt = now()
        fold(FollowInput.Touch(FollowTouch.Scrub(row), newNonce()))
    }

    private fun fold(input: FollowInput) {
        queue.addLast(input)
        if (folding) return
        folding = true
        try {
            while (queue.isNotEmpty()) {
                val next = queue.removeFirst()
                val before = state.room
                val result = follow(config, state, next)
                state = result.state
                for (effect in result.effects) apply(effect, before)
            }
        } finally {
            folding = false
        }
    }

    private fun apply(effect: FollowEffect, before: RoomPlayback?) {
        when (effect) {
            is FollowEffect.GlideTo -> move(effect.row, effect.then, glide = true)
            is FollowEffect.StepTo -> move(effect.row, effect.then, glide = false)
            is FollowEffect.HoldAtPick -> {
                drive { handle.hold(effect.row) }
                holdSerial += 1
                val mine = holdSerial
                // The wait starts once the floor is over and the phone stands still.
                val wait = (handle.holdLeft * 1000).toLong() + HOLD_WAIT_MS
                schedule(wait) { if (holdSerial == mine) fold(FollowInput.HoldLapsed(effect.row)) }
            }
            is FollowEffect.ReleaseHold -> {
                holdSerial += 1
                drive { handle.releaseHold() }
            }
            is FollowEffect.CatchUpAfterFloor -> {
                holdSerial += 1
                if (config.reduceMotion) {
                    move(landing(effect.row), FollowThen.Pause, glide = false)
                } else {
                    drive { handle.catchUp(effect.row) }
                }
            }
            is FollowEffect.NameMover -> name(effect.userId, before)
            is FollowEffect.Send -> {
                send(effect.command.toWire())
                val touch = effect.command as? MovePlaybackTouch
                if (touch != null) schedule(ECHO_LATE_MS) { fold(FollowInput.EchoLate(touch.nonce)) }
            }
            is FollowEffect.OutOfDate -> outOfDate = effect.value
            is FollowEffect.WordShown -> told(effect.word, effect.by)
            FollowEffect.WordCleared -> shown = null
            // A screen's alone: a phone is never opened to the word, and draws no pill.
            is FollowEffect.ShowWord, FollowEffect.HideWord, FollowEffect.ShowPill, FollowEffect.HidePill -> Unit
        }
    }

    private fun move(row: Int, then: FollowThen, glide: Boolean) = drive {
        if (then == FollowThen.Play && !config.reduceMotion) handle.play() else if (handle.state == PlayState.PLAYING) handle.pause()
        handle.seek(row, glide)
    }

    /** The last pick or end row at or before `row`, the first row where there is none. */
    private fun landing(row: Int): Int {
        val rows = config.log?.rows ?: return row
        return (row downTo 0).firstOrNull { rows.getOrNull(it)?.let { k -> k != LogRowKind.Word } == true } ?: 0
    }

    private inline fun drive(body: () -> Unit) {
        driving = true
        try {
            body()
        } finally {
            driving = false
        }
    }

    private fun told(word: PlaybackWord, by: String) {
        val mine = (config.self as? FollowSelf.Member)?.userId == by
        val label = clueName(word)
        val name = if (mine) null else nameOf(by)?.takeIf { it.isNotEmpty() }
        val line = when {
            mine -> Copy.endgame.remote.youreShowing(label = label)
            name != null -> Copy.endgame.remote.showing(name = name, label = label)
            else -> Copy.endgame.remote.onTv(label = label)
        }
        val again = shown?.word == word && shown?.by == by
        shown = RoomShownWord(word, by, mine, line)
        if (!mine && !again) say(line)
    }

    private fun name(userId: String, before: RoomPlayback?) {
        val name = nameOf(userId)?.takeIf { it.isNotEmpty() } ?: return
        val room = state.room ?: return
        if (room.word != null) return
        val verb = when {
            before?.fp == room.fp && before.state == room.state -> "moved"
            room.state == PlaybackState.Playing -> "played"
            else -> "paused"
        }
        serial += 1
        val next = RoomMover(userId, name, verb, serial)
        mover = next
        say(next.line)
        schedule(MOVER_BEAT_MS) { if (mover?.serial == next.serial) mover = null }
    }

    companion object {
        /** How long the mover's line stands (iOS RoomFollowTiming.moverBeat). */
        const val MOVER_BEAT_MS = 1_800L

        /** When an unanswered touch counts as late (PROTOCOL.md §9a). */
        const val ECHO_LATE_MS = 2_000L

        /** How long a hold at a pick, once standing, waits for the pacing device's cue. */
        const val HOLD_WAIT_MS = 3_000L

        /** The least time between two scrubs sent (PROTOCOL.md §9a: at most 4 a second). */
        const val SCRUB_SPACING_MS = 250L

        /** The rows' kinds as the fold reads them. */
        fun kinds(rows: List<crossy.store.endgame.LogRow>): List<LogRowKind> = rows.map {
            when (it) {
                is crossy.store.endgame.LogRow.Word -> LogRowKind.Word
                is crossy.store.endgame.LogRow.Pick -> LogRowKind.Pick
                is crossy.store.endgame.LogRow.End -> LogRowKind.End
            }
        }
    }
}

// ---- The wire's shapes and the fold's ------------------------------------------------------------

private fun PlayState.party() = if (this == PlayState.PLAYING) PlaybackState.Playing else PlaybackState.Paused

private fun WireState.party() = if (this == WireState.PLAYING) PlaybackState.Playing else PlaybackState.Paused

private fun PlaybackState.wire() = if (this == PlaybackState.Playing) WireState.PLAYING else WireState.PAUSED

private fun WireVia.party() = when (this) {
    WireVia.PRESS -> PlaybackVia.Press
    WireVia.SCRUB -> PlaybackVia.Scrub
    WireVia.RELEASE -> PlaybackVia.Release
    WireVia.CUE -> PlaybackVia.Cue
}

private fun PlaybackVia.wire() = when (this) {
    PlaybackVia.Press -> WireVia.PRESS
    PlaybackVia.Scrub -> WireVia.SCRUB
    PlaybackVia.Release -> WireVia.RELEASE
    PlaybackVia.Cue -> WireVia.CUE
}

internal fun WireWord.party() = PlaybackWord(if (dir == Direction.ACROSS) WordDirection.Across else WordDirection.Down, num)

internal fun PlaybackWord.wire() = WireWord(if (dir == WordDirection.Across) Direction.ACROSS else Direction.DOWN, num)

private fun WireRoom.toParty() = RoomPlayback(rev, touchRev, fp, row, state.party(), by, word?.party())

private fun WireNotice.toParty() = PlaybackNotice(rev, touchRev, fp, row, state.party(), by, via.party(), nonce, word?.party())

private fun crossy.party.MovePlaybackMessage.toWire(): WireMove = when (this) {
    is MovePlaybackTouch -> WireMove.touch(fp, row, state.wire(), via.wire(), nonce, word?.wire())
    is MovePlaybackCue -> WireMove.cue(fp, row, since, nonce)
    else -> error("unknown movePlayback")
}
