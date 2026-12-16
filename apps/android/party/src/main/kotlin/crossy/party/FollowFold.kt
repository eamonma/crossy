package crossy.party

// The follower's fold (vectors/party/README.md, "The follower"): pure, no clock, no IO, no
// randomness. The two times it knows arrive as inputs (`EchoLate`, `HoldLapsed`), every nonce rides
// in on the input that may send, and the effects say where to go, never how long it takes.

/** Fold one input into the follower's state, with the effects the platform runs, in order. */
fun follow(config: FollowConfig, state: FollowState, input: FollowInput): FollowResult =
    Fold(config, state).apply { step(input) }.result()

private class Fold(private val config: FollowConfig, private var s: FollowState) {
    private val effects = mutableListOf<FollowEffect>()

    private val log: FollowLog? get() = config.log
    private val isScreen: Boolean get() = config.self is FollowSelf.Screen

    fun result() = FollowResult(s, effects.toList())

    fun step(input: FollowInput) {
        when (input) {
            is FollowInput.Notice -> {
                // Ordering 1: a stale rev is discarded whole, the word included.
                if (input.notice.rev <= s.lastRev) return
                val before = s.room
                notice(input.notice)
                word(before, s.room, fromNotice = true)
            }
            is FollowInput.Snapshot -> {
                val before = s.room
                snapshot(input.playback)
                word(before, input.playback, fromNotice = false)
            }
            is FollowInput.Touch -> touch(input.touch, input.nonce)
            is FollowInput.Reached -> reached(input.row, input.nonce)
            is FollowInput.Watching -> watching(input.on)
            is FollowInput.Pill -> pill(input)
            is FollowInput.Screens -> screens(input.count)
            is FollowInput.EchoLate -> echoLate(input.nonce)
            is FollowInput.HoldLapsed -> holdLapsed(input.row)
        }
    }

    // ---- terms ----

    /** This device's rows differ from the room's. A device with no log is never out of date. */
    private fun outOfDate(room: RoomPlayback? = s.room): Boolean {
        val log = log ?: return false
        return room != null && room.fp != log.fp
    }

    /** A `following` member or a screen (which is always following). */
    private val follows: Boolean get() = isScreen || s.mode == FollowMode.Following

    private fun thenOf(state: PlaybackState) =
        if (state == PlaybackState.Playing) FollowThen.Play else FollowThen.Pause

    /** Move to the room: glide to its position, or under Reduce Motion step to the pick or end at or
     *  before it. A room nobody pressed rests on the end row. */
    private fun moveToRoom() {
        val rows = log?.rows ?: return
        val room = s.room
        val row = room?.row ?: endRow(rows)
        val then = room?.let { thenOf(it.state) } ?: FollowThen.Pause
        moveTo(rows, row, then)
    }

    private fun moveTo(rows: List<LogRowKind>, row: Int, then: FollowThen) {
        val target = if (config.reduceMotion) landingAtOrBefore(rows, row) else row
        effects += if (config.reduceMotion) FollowEffect.StepTo(target, then) else FollowEffect.GlideTo(target, then)
        s = s.copy(at = target, holding = null)
    }

    private fun endRow(rows: List<LogRowKind>): Int =
        rows.indexOfLast { it == LogRowKind.End }.takeIf { it >= 0 } ?: rows.lastIndex

    private fun landingAtOrBefore(rows: List<LogRowKind>, row: Int): Int =
        (minOf(row, rows.lastIndex) downTo 0).firstOrNull { rows[it] != LogRowKind.Word } ?: 0

    /** Name the mover, unless the mover is this member itself. */
    private fun nameMover() {
        val by = s.room?.by ?: return
        val self = config.self
        if (self is FollowSelf.Member && self.userId == by) return
        effects += FollowEffect.NameMover(by)
    }

    /** A member steps out: the pill shows, and predictions, hold, peek and finger clear. */
    private fun stepOut() {
        s = s.copy(mode = FollowMode.Out, pending = emptyList(), holding = null, peek = null, dragging = false)
        effects += FollowEffect.ShowPill
    }

    /** The cue rule, for a room that is playing. */
    private fun cueRule() {
        val room = s.room ?: return
        if (room.state != PlaybackState.Playing) return
        val r = room.row
        val held = s.holding
        when {
            held != null && r == held -> {
                effects += FollowEffect.ReleaseHold(held)
                s = s.copy(holding = null)
            }
            held != null && r > held -> catchUp(r)
            held == null && r > s.at -> catchUp(r)
        }
    }

    private fun catchUp(row: Int) {
        effects += FollowEffect.CatchUpAfterFloor(row)
        s = s.copy(at = row, holding = null)
    }

    // ---- notices and snapshots ----

    /**
     * The shown word, after an applied notice or snapshot moved the room from [before] to [after]:
     * for every device whatever its mode, rows, touches, finger or peek, and last in the step. A
     * screen opens or closes the word; a member is told it is up or down and is never opened to it.
     * A notice always shows a word it carries (a new rev with the same word plays it again); a
     * snapshot does not when the room it replaces carried the same word at the same rev.
     */
    private fun word(before: RoomPlayback?, after: RoomPlayback?, fromNotice: Boolean) {
        val shown = after?.word
        if (after != null && shown != null) {
            val unchanged = !fromNotice && before != null && before.rev == after.rev && before.word == shown
            if (unchanged) return
            effects += if (isScreen) FollowEffect.ShowWord(shown, after.by) else FollowEffect.WordShown(shown, after.by)
        } else if (before?.word != null) {
            effects += if (isScreen) FollowEffect.HideWord else FollowEffect.WordCleared
        }
    }

    /** A notice past `lastRev`: ordering, then following. */
    private fun notice(n: PlaybackNotice) {
        val wasOut = outOfDate()
        // Ordering 2: the room becomes the notice; a cue on this device's rows shows the pace alive.
        val paceBack = n.via == PlaybackVia.Cue && log != null && n.fp == log?.fp
        s = s.copy(room = n.playback, lastRev = n.rev, paceLost = s.paceLost && !paceBack)
        if (!orderOutOfDate(wasOut)) return
        // Ordering 4: an echo resolves this nonce and every earlier one, and moves nothing.
        val echoAt = s.pending.indexOf(n.nonce)
        if (echoAt >= 0) {
            s = s.copy(
                pending = s.pending.drop(echoAt + 1),
                myTouchRev = if (n.via != PlaybackVia.Cue) n.rev else s.myTouchRev,
            )
        }
        followRoom(touchMoved = n.via != PlaybackVia.Cue, isEcho = echoAt >= 0) {
            if (n.via == PlaybackVia.Cue) {
                cueRule()
            } else {
                moveToRoom()
                nameMover()
            }
        }
    }

    private fun snapshot(playback: RoomPlayback?) {
        val wasOut = outOfDate()
        s = s.copy(room = playback, lastRev = playback?.rev ?: 0, pending = emptyList(), myTouchRev = null)
        if (!orderOutOfDate(wasOut)) return
        followRoom(touchMoved = true, isEcho = false) { moveToRoom() }
    }

    /** Ordering 3: say when out of date changed. Returns whether the fold goes on (it has a log). */
    private fun orderOutOfDate(wasOut: Boolean): Boolean {
        val nowOut = outOfDate()
        if (nowOut != wasOut) effects += FollowEffect.OutOfDate(nowOut)
        return log != null
    }

    /** Following a notice or snapshot, after ordering. */
    private inline fun followRoom(touchMoved: Boolean, isEcho: Boolean, move: () -> Unit) {
        if (!follows) return
        if (isEcho || s.pending.isNotEmpty() || s.dragging) return
        val peek = s.peek
        when {
            outOfDate() -> if (!isScreen) stepOut()
            peek != null -> if (touchMoved) s = s.copy(peek = peek.copy(moved = true))
            else -> move()
        }
    }

    // ---- touches ----

    private fun touch(t: FollowTouch, nonce: String) {
        val log = log ?: return
        if (isScreen) return
        when (t) {
            is FollowTouch.ShowWord -> return wordTouch(log, t.word, nonce)
            FollowTouch.CloseWord -> return wordTouch(log, null, nonce)
            else -> Unit
        }
        val row = when (t) {
            is FollowTouch.Press -> t.row
            is FollowTouch.Scrub -> t.row
            is FollowTouch.Release -> t.row
            is FollowTouch.Browse -> t.row
            FollowTouch.PeekOpen, FollowTouch.PeekClose, is FollowTouch.ShowWord, FollowTouch.CloseWord -> null
        }
        if (row != null) s = s.copy(at = row)
        if (s.mode != FollowMode.Following) return
        when (t) {
            is FollowTouch.Press -> {
                s = s.copy(holding = null)
                send(log, t.row, t.state, PlaybackVia.Press, nonce)
            }
            is FollowTouch.Scrub -> {
                s = s.copy(dragging = true, holding = null)
                if (s.room != null) send(log, t.row, PlaybackState.Paused, PlaybackVia.Scrub, nonce)
            }
            is FollowTouch.Release -> {
                s = s.copy(dragging = false, holding = null)
                val via = if (s.room == null) PlaybackVia.Press else PlaybackVia.Release
                send(log, t.row, t.state, via, nonce)
            }
            is FollowTouch.Browse -> stepOut()
            FollowTouch.PeekOpen -> s = s.copy(peek = FollowPeek(moved = false))
            FollowTouch.PeekClose -> peekClose()
            is FollowTouch.ShowWord, FollowTouch.CloseWord -> Unit
        }
    }

    /** Show on TV or Close: a paused press where the room is (its end row when nobody pressed), told
     *  at once. A member out of date sends nothing, and Close with nothing up or pending is a no-op. */
    private fun wordTouch(log: FollowLog, word: PlaybackWord?, nonce: String) {
        val self = config.self as? FollowSelf.Member ?: return
        val room = s.room
        if (outOfDate(room)) return
        if (word == null && room?.word == null && s.pending.isEmpty()) return
        val row = room?.row ?: endRow(log.rows)
        effects += FollowEffect.Send(MovePlaybackTouch(log.fp, row, PlaybackState.Paused, PlaybackVia.Press, nonce, word))
        s = s.copy(pending = s.pending + nonce, holding = null)
        if (word == null) {
            effects += FollowEffect.WordCleared
            return
        }
        if (s.mode == FollowMode.Following) moveTo(log.rows, row, FollowThen.Pause)
        effects += FollowEffect.WordShown(word, self.userId)
    }

    private fun peekClose() {
        val moved = s.peek?.moved ?: false
        s = s.copy(peek = null)
        if (s.pending.isNotEmpty()) return
        if (moved) {
            moveToRoom()
            nameMover()
        } else {
            cueRule()
        }
    }

    /** Send a touch with the input's nonce, which joins the end of `pending`. */
    private fun send(log: FollowLog, row: Int, state: PlaybackState, via: PlaybackVia, nonce: String) {
        effects += FollowEffect.Send(MovePlaybackTouch(log.fp, row, state, via, nonce))
        s = s.copy(pending = s.pending + nonce)
    }

    // ---- pacing ----

    private fun reached(row: Int, nonce: String) {
        s = s.copy(at = row)
        val log = log ?: return
        val room = s.room ?: return
        if (!follows || s.pending.isNotEmpty() || s.dragging || s.peek != null) return
        if (room.state != PlaybackState.Playing || outOfDate()) return
        val paces = isScreen || (s.screens == 0 && s.myTouchRev != null && s.myTouchRev == room.touchRev)
        if (paces) {
            // A pacer never holds; its cue is not a touch and does not join `pending`.
            if (row > room.row) effects += FollowEffect.Send(MovePlaybackCue(log.fp, row, nonce, since = s.lastRev))
            return
        }
        // With no screen nothing holds: the pacer is a phone that may sleep.
        if (s.screens > 0 && !s.paceLost && log.rows.getOrNull(row) == LogRowKind.Pick && row > room.row) {
            effects += FollowEffect.HoldAtPick(row)
            s = s.copy(holding = row)
        }
    }

    // ---- the toggle, the pill, the screen count, the two lapses ----

    private fun watching(on: Boolean) {
        if (isScreen || log == null) return
        when {
            on && s.mode == FollowMode.Alone -> {
                if (outOfDate()) {
                    stepOut()
                } else {
                    s = s.copy(mode = FollowMode.Following)
                    moveToRoom()
                }
            }
            !on && s.mode != FollowMode.Alone -> {
                if (s.mode == FollowMode.Out) effects += FollowEffect.HidePill
                s.holding?.let { effects += FollowEffect.ReleaseHold(it) }
                s = s.copy(mode = FollowMode.Alone, pending = emptyList(), holding = null, dragging = false, peek = null)
            }
        }
    }

    private fun pill(p: FollowInput.Pill) {
        val log = log ?: return
        if (isScreen || s.mode != FollowMode.Out) return
        when (p) {
            FollowInput.Pill.Back -> {
                if (outOfDate()) return
                s = s.copy(mode = FollowMode.Following)
                effects += FollowEffect.HidePill
                moveToRoom()
            }
            is FollowInput.Pill.PlayFromHere -> {
                // Allowed out of date: the one way a device re-anchors the room to its own rows.
                s = s.copy(mode = FollowMode.Following, pending = emptyList(), at = p.row, holding = null)
                effects += FollowEffect.HidePill
                send(log, p.row, PlaybackState.Playing, PlaybackVia.Press, p.nonce)
            }
        }
    }

    private fun screens(count: Int) {
        s = s.copy(screens = count, paceLost = false)
        val held = s.holding
        if (count == 0 && held != null) {
            effects += FollowEffect.ReleaseHold(held)
            s = s.copy(holding = null)
        }
    }

    private fun holdLapsed(row: Int) {
        if (s.holding != row) return
        effects += FollowEffect.ReleaseHold(row)
        s = s.copy(holding = null, paceLost = true)
    }

    private fun echoLate(nonce: String) {
        val at = s.pending.indexOf(nonce)
        if (at < 0) return
        s = s.copy(pending = s.pending.drop(at + 1))
        if (s.pending.isNotEmpty() || s.dragging || !follows) return
        if (outOfDate()) {
            if (!isScreen) stepOut()
        } else {
            moveToRoom()
            nameMover()
        }
    }
}
