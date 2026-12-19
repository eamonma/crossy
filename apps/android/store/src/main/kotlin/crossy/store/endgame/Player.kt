// The play's one position, as a controller, on the Metronome clock ([Timeline]). Every frame a view
// draws asks `frame(t)` once and paints the log, the board, the captions and the head from that one
// answer. Twin of apps/ios Sources/CrossyUI/EndgamePlayer.swift, the reference.
//
// **Where the board comes from.** During play the board is the clock's own position and the log is
// drawn from it like a chat feed, each row gliding in as the board reaches it, so the board may be up
// to one row ahead of the log. Under a finger, in a glide and at rest the board is read off the log
// by one map, `scrub`: a row's own position on its centre, and between two rows the keystrokes land
// evenly. Where control changes hands the board never jumps: a finger taking hold during play puts
// the log where the board is (`unscrub`), and a pause glides the log forward onto the row in flight
// while the board goes on to that row's position. Never back.
//
// **Speed.** `chosenSpeed` is the control's step; `boost` doubles it while a finger holds, never past
// 4x; `rate` is what plays. A change of rate builds the play again at that rate and goes on from the
// same position, the captions and the stamp keeping their age in wall seconds.
//
// Pure over the time it is handed (seconds): a view passes the frame time, the tests pass numbers. A
// motion that runs out (play reaching the finished board, a glide landing) reports `finished` on its
// frame and the view commits it outside the frame (`settle`).
//
// **Who moves it.** Two hands, kept apart. The person's gestures on the open endgame go through the
// methods under "The person's hand" and the drag, and each reports one [Touch]. Code that drives the
// play goes through [PlayerHandle], which reports the row and the state and never a touch. The
// motion primitives under them (`play`, `pause`, `land`, `glide`, `step`) report nothing themselves.

package crossy.store.endgame

import kotlin.math.abs
import kotlin.math.exp

class Player(
    val log: PlayLog,
    val rows: List<LogRow>,
    val numbers: ClockNumbers = ClockNumbers.ANDROID,
    speed: Double = STANDARD_SPEED,
    /** GLIDE: travel to a stepped row, in seconds. A pause glides forward in 0.6 of it. */
    private val glideSeconds: Double = 0.3,
    /** The run-up to the first row, in log units. */
    val runUp: Double = RUN_UP,
    /** A log this close to a row's centre, in log units, is at rest on it. */
    val atRest: Double = 1.5,
) {
    /** The speed control's choice. */
    var chosenSpeed: Double = speed
        private set

    /** A finger holds the play at twice the chosen speed. */
    var boosted: Boolean = false
        private set

    /** Play seconds a wall second, now: the chosen speed, doubled while held, never past 4x. */
    val rate: Double get() = if (boosted) boostedSpeed(chosenSpeed) else chosenSpeed

    /** The whole play from the top at the current rate: rest, "plays in", and where play starts. */
    var timeline: Timeline = Timeline(rows, log, numbers, speed)
        private set

    /** Each row's position: the keystrokes landed once its moment has passed. */
    val positions: DoubleArray = timeline.positions

    /** Row centres in log units, measured by the log's layout. Until then a stand-in at the word
     *  row's height, so the controller is never without a path. */
    var centres: DoubleArray = DoubleArray(rows.size) { 22.0 + 44.0 * it }
        private set

    /** Where the log sits when nothing moves it, and where a finger has it. A finished room opens at
     *  rest on the finished board. */
    var y: Double = centres.lastOrNull() ?: 0.0
        private set

    data class PlayClock(
        val u0: Double,
        val t0: Double,
        val offset0: Double,
        /** A follower's hold: play goes no further than this play second, still playing, until
         *  released. Solo play never sets it. */
        val cap: Double? = null,
        /** A follower's catch-up: once play reaches `cap`, the end of a pick's floor, it travels to
         *  this row and plays on ([settle]). */
        val thenTo: Int? = null,
    )

    data class Glide(
        val from: Double,
        val to: Double,
        val t0: Double,
        val duration: Double,
        val row: Int,
        /** A pause: the board goes from where it stood to the row's own position at the glide's
         *  pace, instead of being read off the log. */
        val settle: Double? = null,
        /** A seek during play: play goes on from the row once the glide lands. */
        val play: Boolean = false,
    )

    sealed interface Motion {
        data object Still : Motion
        data class Dragging(val startY: Double) : Motion
        data class Playing(val clock: PlayClock) : Motion
        data class Gliding(val glide: Glide) : Motion
    }

    var motion: Motion = Motion.Still
        private set

    /** The play running: the whole timeline, or one built again after a change of rate. */
    private class Run(val timeline: Timeline, var feed: Feed)

    private var run: Run? = null

    /** The finish caption, up at rest after a play ends until the log moves, in its half. */
    private data class FinishUp(val row: Int, val index: Int, val age: Double, val at: Double, val slot: Int)

    private var finish: FinishUp? = null

    /** One frame: the log, the board, and what that place means. */
    data class Frame(
        /** Where the line sits on the log. */
        val y: Double,
        /** The position the board shows. */
        val pos: Double,
        /** The row whose squares are lit: during play a caption's for its read time, at rest the row
         *  on the line; -1 for none. */
        val lit: Int,
        /** The row in full ink. */
        val ink: Int,
        /** Under a finger: squares change with no fade. */
        val instant: Boolean,
        /** Forward play: the flash may show whose hand a keystroke was. */
        val forward: Boolean,
        val playing: Boolean,
        val playSecond: Double,
        /** The motion has run out and waits to be settled. */
        val finished: Boolean,
        /** The caption up: during play, and the finish at rest after a play until the log moves. */
        val caption: CaptionUp?,
        /** The "+M:SS" stamp up, during play. */
        val stamp: StampUp?,
        /** Wall seconds of play left from here at the current rate. */
        val left: Double,
        /** Squares whose standing letter is correct at the board's position. */
        val placed: Int,
        /** The solve clock at the board's position, in seconds. */
        val clock: Double,
        /** The caption up beside `caption`, older, during play. */
        val partner: CaptionUp? = null,
        /** The partner's row while it is read, lit with `lit`; -1 for none. */
        val litAlso: Int = -1,
    )

    // ---- Layout --------------------------------------------------------------------------------

    /** The log's measured row centres. The log keeps its place: the same row, fraction for
     *  fraction. */
    fun layout(next: DoubleArray) {
        if (next.size != rows.size || next.contentEquals(centres)) return
        val (row, f) = locate(centres, y, runUp)
        centres = next
        run?.let { it.feed = Feed(it.timeline, next, numbers.rowGlide, runUp) }
        val centre = next[row]
        val from = if (row == 0) centre - runUp else next[row - 1]
        y = from + (centre - from) * f
        (motion as? Motion.Gliding)?.glide?.let { g ->
            motion = Motion.Gliding(g.copy(from = y, to = next[g.row]))
        }
    }

    val endRow: Int get() = rows.size - 1
    private val top: Double get() = (centres.firstOrNull() ?: 0.0) - runUp
    private val bottom: Double get() = centres.lastOrNull() ?: 0.0

    /** The whole play in wall seconds at the current rate. */
    val length: Double get() = timeline.wall(timeline.total)

    // ---- The board off the log -----------------------------------------------------------------

    /** The board for a place on the log: a row's own position on its centre, the keystrokes between
     *  two rows landing evenly as the next approaches. `snap` holds a log that close to a centre on
     *  it. */
    fun scrub(at: Double, snap: Double = 0.0): Double {
        if (centres.isEmpty() || positions.size != centres.size) return 0.0
        val (row, f) = locate(centres, at, runUp)
        if (snap > 0) {
            if (abs(centres[row] - at) <= snap) return positions[row]
            if (row > 0 && abs(centres[row - 1] - at) <= snap) return positions[row - 1]
        }
        val from = if (row == 0) 0.0 else positions[row - 1]
        return from + (positions[row] - from) * f
    }

    /** The place on the log for a board position: `scrub`'s inverse. */
    fun unscrub(p: Double): Double {
        if (centres.isEmpty() || positions.size != centres.size) return 0.0
        val r = rowAhead(p)
        val centre = centres[r]
        val from = if (r == 0) centre - runUp else centres[r - 1]
        val a0 = if (r == 0) 0.0 else positions[r - 1]
        val f = if (positions[r] > a0) ((p - a0) / (positions[r] - a0)).coerceIn(0.0, 1.0) else 1.0
        return from + (centre - from) * f
    }

    /** The row the board is in flight to: the first whose position it has not passed. */
    private fun rowAhead(p: Double): Int {
        val i = positions.indexOfFirst { it >= p - 1e-9 }
        return if (i < 0) positions.size - 1 else i
    }

    /** The play second for a log at rest or between rows, for play to start from. */
    private fun playSecondAt(at: Double): Double {
        if (centres.isEmpty()) return 0.0
        val near = rowNearest(centres, at)
        if (abs(centres[near] - at) <= atRest) return timeline.arrivals[near]
        return timeline.uFirst(scrub(at))
    }

    // ---- The frame -----------------------------------------------------------------------------

    fun frame(t: Double): Frame {
        when (val m = motion) {
            Motion.Still -> return stillFrame(t)
            is Motion.Dragging -> {
                // Under a finger the scrub is exact: no snap, so taking hold never moves the board.
                val u = playSecondAt(y)
                return make(
                    y, scrub(y), -1, rowNearest(centres, y), instant = true, playing = false, u = u,
                    finished = false, caption = null, left = timeline.wall(maxOf(0.0, timeline.total - u)),
                )
            }
            is Motion.Gliding -> {
                val g = m.glide
                val x = if (g.duration > 0) ((t - g.t0) / g.duration).coerceIn(0.0, 1.0) else 1.0
                val at = g.from + (g.to - g.from) * Clock.easeOut(x)
                val pos = g.settle?.let { it + (positions[g.row] - it) * Clock.easeOut(x) } ?: scrub(at)
                val u = playSecondAt(at)
                return make(
                    at, pos, -1, rowNearest(centres, at), instant = false, playing = false, u = u,
                    finished = x >= 1, caption = null, left = timeline.wall(maxOf(0.0, timeline.total - u)),
                )
            }
            is Motion.Playing -> {
                val r = run ?: return stillFrame(t)
                val tl = r.timeline
                val u = playSecond(m.clock, tl, t)
                val at = r.feed.y(u) + offset(m.clock, t)
                val partner = tl.partner(u)
                val pos = tl.pos(u)
                return Frame(
                    y = at, pos = pos, lit = tl.lit(u), ink = maxOf(0, rowCrossed(centres, at)), instant = false,
                    forward = true, playing = true, playSecond = minOf(u, tl.total),
                    finished = u >= tl.total || (m.clock.thenTo != null && u >= (m.clock.cap ?: Double.POSITIVE_INFINITY) - 1e-9),
                    caption = tl.caption(u), stamp = tl.stamp(u), left = tl.wall(maxOf(0.0, tl.total - u)),
                    placed = placed(pos), clock = log.toSeconds(pos), partner = partner,
                    litAlso = if (partner != null && partner.reading) partner.row else -1,
                )
            }
        }
    }

    /** At rest, or a play whose clock is gone: the board off the log where it sits. */
    private fun stillFrame(t: Double): Frame {
        val near = rowNearest(centres, y)
        val lit = if (centres.isEmpty() || abs(centres[near] - y) > atRest) -1 else near
        val u = playSecondAt(y)
        val up = finish?.let { CaptionUp(it.row, it.index, it.age + maxOf(0.0, t - it.at), 1.0, false, it.slot) }
        return make(
            y, scrub(y, atRest), lit, near, instant = false, playing = false, u = u, finished = false,
            caption = up, left = timeline.wall(maxOf(0.0, timeline.total - u)),
        )
    }

    private fun make(
        y: Double,
        pos: Double,
        lit: Int,
        ink: Int,
        instant: Boolean,
        playing: Boolean,
        u: Double,
        finished: Boolean,
        caption: CaptionUp?,
        left: Double,
    ) = Frame(
        y = y, pos = pos, lit = lit, ink = ink, instant = instant, forward = false, playing = playing,
        playSecond = u, finished = finished, caption = caption, stamp = null, left = left,
        placed = placed(pos), clock = log.toSeconds(pos),
    )

    private fun placed(pos: Double): Int = log.placedAt(log.indexAt(pos))

    private fun playSecond(clock: PlayClock, tl: Timeline, t: Double): Double {
        val u = clock.u0 + maxOf(0.0, t - clock.t0) * tl.speed
        return clock.cap?.let { minOf(u, it) } ?: u
    }

    /** The correction melts away over the first frames. */
    private fun offset(clock: PlayClock, t: Double): Double {
        val value = clock.offset0 * exp(-maxOf(0.0, t - clock.t0) / 0.05)
        return if (abs(value) < 0.05) 0.0 else value
    }

    // ---- Intents -------------------------------------------------------------------------------

    val isPlaying: Boolean get() = motion is Motion.Playing

    /** Play from where the log sits; from the top on the end row. The end row arrives as the last
     *  keystroke lands, before the finished board's hold, so that is where the top begins. Or, with
     *  [fromPos], from that position (a moment's lead-in). The play tells only what lies ahead of
     *  where it starts (ENDGAME-SURFACE.md section 2.8, honest rewind). */
    fun play(t: Double, fromPos: Double? = null) {
        val shown = frame(t).y
        var u = playSecondAt(shown)
        if (fromPos == null && u >= timeline.landed - 0.01) u = 0.0
        val start = fromPos ?: if (u <= 1e-9) 0.0 else timeline.pos(u)
        val tl = Timeline(rows, log, numbers, rate, from = start)
        val u0 = if (start <= 1e-9) 0.0 else tl.uFirst(start)
        val feed = Feed(tl, centres, numbers.rowGlide, runUp)
        run = Run(tl, feed)
        finish = null
        val from = if (fromPos == null && u <= 1e-9 && start <= 1e-9) top else shown
        motion = Motion.Playing(PlayClock(u0, t, from - feed.y(u0)))
    }

    /** Where "show me that again" plays from (section 2.8, rule 2): at rest on a moment's row, its
     *  lead-in, at least one keystroke before it opens. Null anywhere else. */
    fun leadIn(t: Double): Double? {
        if (playState != PlayState.PAUSED || centres.isEmpty()) return null
        val here = frame(t).y
        val row = rowNearest(centres, here)
        if (abs(centres[row] - here) > atRest) return null
        val pick = (rows[row] as? LogRow.Pick)?.pick?.pick ?: return null
        if (pick.slot == "finish") return null
        val open = Live.span(pick, log)?.open ?: Live.moment(pick, log).toDouble()
        return minOf(log.toPosition(pick.playFromSeconds), open - 1).coerceAtLeast(0.0)
    }

    /** Pause. During play the log glides forward onto the row in flight in 0.6 of GLIDE while the
     *  board goes on to that row's position, so the two land its last letters together. Never back.
     *  Otherwise the log settles on its nearest row. */
    fun pause(t: Double) {
        (motion as? Motion.Gliding)?.glide?.takeIf { it.play }?.let {
            motion = Motion.Gliding(it.copy(play = false))
            return
        }
        val r = run
        if (!isPlaying || r == null) {
            val here = frame(t).y
            y = here
            glide(rowNearest(centres, here), t, glideSeconds * 0.6)
            return
        }
        val f = frame(t)
        val row = minOf(endRow, maxOf(rowAhead(f.pos), r.feed.heading(f.playSecond)))
        y = f.y
        run = null
        finish = null
        if (abs(centres[row] - f.y) < atRest && f.pos >= positions[row] - 1e-9) {
            land(row)
        } else {
            motion = Motion.Gliding(Glide(f.y, centres[row], t, glideSeconds * 0.6, row, settle = f.pos))
        }
    }

    fun toggle(t: Double) = if (isPlaying) pause(t) else play(t)

    // ---- Speed ---------------------------------------------------------------------------------

    /** The speed control's choice, taken up at once; a play goes on from the same position. */
    fun choose(speed: Double, t: Double) {
        if (speed <= 0 || abs(speed - chosenSpeed) <= 1e-9) return
        retime(t) { chosenSpeed = speed }
    }

    /** A finger holding the board: twice the chosen speed while it lasts. */
    fun boost(on: Boolean, t: Double) {
        if (on == boosted) return
        retime(t) { boosted = on }
    }

    /** Change the rate, building the play again at it. A running play goes on from the same
     *  position, its captions and stamp keeping their age in wall seconds. */
    private fun retime(t: Double, change: () -> Unit) {
        val m = motion
        val r = run
        val before = if (m is Motion.Playing && r != null) {
            frame(t) to r.timeline.state(playSecond(m.clock, r.timeline, t))
        } else {
            null
        }
        val old = rate
        change()
        if (abs(rate - old) <= 1e-9) return
        timeline = Timeline(rows, log, numbers, rate)
        if (before == null) return
        val next = Timeline(rows, log, numbers, rate, before.second)
        val feed = Feed(next, centres, numbers.rowGlide, runUp)
        run = Run(next, feed)
        motion = Motion.Playing(PlayClock(next.resumedAt, t, before.first.y - feed.y(next.resumedAt)))
    }

    // ---- Steps and rows ------------------------------------------------------------------------

    /** Step between picks: a ring through the picks and the end row. `travel` glides there (a button,
     *  a swipe); otherwise it lands at once (a key, a screen reader). Returns the row. */
    fun step(direction: Int, t: Double, travel: Boolean = true): Int {
        val target = stepRow(rows, currentRow(t), direction)
        if (travel) glide(target, t) else land(target)
        return target
    }

    /** The row the log is on or travelling to, for a step to count from. */
    fun currentRow(t: Double): Int {
        (motion as? Motion.Gliding)?.let { return it.glide.row }
        val f = frame(t)
        return if (f.lit >= 0) f.lit else f.ink
    }

    /** Bring a row under the line at once. */
    fun land(row: Int) {
        if (row !in centres.indices) return
        y = centres[row]
        run = null
        finish = null
        motion = Motion.Still
    }

    /** Travel to a row, the board read off the log all the way. */
    fun glide(row: Int, t: Double, duration: Double = glideSeconds) {
        if (row !in centres.indices) return
        val from = frame(t).y
        y = from
        run = null
        finish = null
        if (abs(centres[row] - from) < atRest) {
            land(row)
            return
        }
        motion = Motion.Gliding(Glide(from, centres[row], t, duration, row))
    }

    // ---- Under a finger ------------------------------------------------------------------------

    /** A finger on the log takes over at once and pauses play. During play the log is put where the
     *  board is, so the board holds still: the log moves at most the row in flight. */
    fun beginDrag(t: Double) {
        val f = frame(t)
        val here = when (val m = motion) {
            is Motion.Playing -> unscrub(f.pos)
            is Motion.Gliding -> if (m.glide.settle != null) unscrub(f.pos) else f.y
            else -> f.y
        }
        y = here
        run = null
        finish = null
        motion = Motion.Dragging(here)
        scrubRow = rowNearest(centres, here)
        report(t)
    }

    /** The finger's travel since it went down; down the screen is back in the log. Each row it
     *  crosses is a [Touch.Scrub]. */
    fun drag(translation: Double) {
        val m = motion as? Motion.Dragging ?: return
        y = rubberBand(m.startY - translation, top, bottom)
        val row = rowNearest(centres, y)
        if (row != scrubRow) {
            scrubRow = row
            touched(Touch.Scrub(row), seen)
        }
    }

    /** Let go: the log carries on to where the finger's momentum would take it, and snaps to a row.
     *  A [Touch.Release] on the row it snaps to. */
    fun endDrag(predicted: Double, t: Double) {
        val m = motion as? Motion.Dragging ?: return
        val target = (m.startY - predicted).coerceIn(centres.firstOrNull() ?: top, bottom)
        val row = rowNearest(centres, target)
        val distance = abs(centres[row] - y)
        // A short settle for a nudge, longer for a fling, never past half a second.
        glide(row, t, minOf(0.5, maxOf(0.18, 0.12 + distance / 1800)))
        touched(Touch.Release(currentRow(t), playState), t)
    }

    /** The row the finger last scrubbed to. */
    private var scrubRow = -1

    // ---- Settling ------------------------------------------------------------------------------

    /** A motion that has run out becomes rest: play hands the log back at rest on the finished board
     *  with the finish caption up, and a glide lands on its row. */
    fun settle(t: Double) {
        val f = frame(t)
        if (!f.finished) return
        when (val m = motion) {
            is Motion.Playing -> {
                // A follower's catch-up: the pick's floor is over, so travel on and play.
                m.clock.thenTo?.let { row ->
                    seek(row, glide = true, t)
                    return
                }
                land(endRow)
                f.caption?.let { finish = FinishUp(it.row, it.index, it.age, t, it.slot) }
            }
            is Motion.Gliding -> {
                land(m.glide.row)
                if (m.glide.play) play(t)
            }
            else -> Unit
        }
    }

    // ---- A model built again -------------------------------------------------------------------

    /**
     * Take up where another player stood. The surface builds its rows again when the roster changes,
     * and the new rows have a new player: it takes the old one's speed and hold, its measured layout,
     * its place on the log and its motion, so nothing on screen moves. A sentence's length sets its
     * read time, so play goes on from the same position on this player's own captions, the captions
     * up keeping their age in wall seconds and their halves. Should the rows differ, it lands on the
     * same row, playing if the old one was.
     */
    fun resume(old: Player, t: Double) {
        ears = old.ears
        peek = old.peek
        if (old.chosenSpeed != chosenSpeed || old.boosted != boosted) {
            chosenSpeed = old.chosenSpeed
            boosted = old.boosted
            timeline = Timeline(rows, log, numbers, rate)
        }
        if (old.rows.size != rows.size) {
            val was = old.rows[old.currentRow(t)]
            val row = rows.indexOfFirst { same(it, was) }.takeIf { it >= 0 }
                ?: rows.indexOfFirst { it.t >= was.t }.takeIf { it >= 0 } ?: endRow
            if (old.centres.size == centres.size) layout(old.centres)
            land(row)
            if (old.playState == PlayState.PLAYING) play(t)
            return
        }
        layout(old.centres)
        y = old.y
        finish = old.finish
        val m = old.motion
        val oldRun = old.run
        if (m !is Motion.Playing || oldRun == null) {
            motion = m
            return
        }
        val f = old.frame(t)
        val u = old.playSecond(m.clock, oldRun.timeline, t)
        if (u >= oldRun.timeline.total - 0.01) {
            land(endRow)
            return
        }
        val next = Timeline(rows, log, numbers, rate, oldRun.timeline.state(u))
        val feed = Feed(next, centres, numbers.rowGlide, runUp)
        run = Run(next, feed)
        finish = null
        motion = Motion.Playing(PlayClock(next.resumedAt, t, f.y - feed.y(next.resumedAt)))
    }

    // ---- The person's hand ------------------------------------------------------------------------
    //
    // The person's gestures on the open endgame, each its primitive and then one [Touch], its row and
    // state where the player is after it. Only the endgame's own view calls these. A drag on the log
    // reports from `beginDrag`, `drag` and `endDrag` above.

    /** The play button, Space: play or pause. A [Touch.Press]. */
    fun pressToggle(t: Double) {
        val lead = leadIn(t)
        if (lead != null) play(t, lead) else toggle(t)
        touched(Touch.Press(currentRow(t), playState), t)
    }

    /** A step button, a step key, a step swipe ([step]). A [Touch.Press]. Returns the row. */
    fun pressStep(direction: Int, t: Double, travel: Boolean): Int {
        val row = step(direction, t, travel)
        touched(Touch.Press(currentRow(t), playState), t)
        return row
    }

    /** A tap on a row (`travel`), Up or Down, a moment in the list: go to `row`. A [Touch.Browse];
     *  nothing for a row the log does not have. */
    fun browse(row: Int, t: Double, travel: Boolean) {
        if (row !in centres.indices) return
        if (travel) glide(row, t) else land(row)
        touched(Touch.Browse(currentRow(t)), t)
    }

    /** A word open, and whether closing it plays on; null when none is. */
    private var peek: Boolean? = null

    /** A word's detail opens: play pauses, to go on when it closes. A [Touch.PeekOpen]; another word
     *  while one is open is the same peek, and reports nothing. */
    fun openPeek(t: Double) {
        if (peek != null) return
        val resume = playState == PlayState.PLAYING
        peek = resume
        if (resume) pause(t)
        touched(Touch.PeekOpen, t)
    }

    /** The word's detail closes, and play goes on if it was on. A [Touch.PeekClose]; nothing when no
     *  word is open. */
    fun closePeek(t: Double) {
        val resume = peek ?: return
        peek = null
        if (resume) play(t)
        touched(Touch.PeekClose, t)
    }

    // ---- Driven by code ----------------------------------------------------------------------------

    /** Playing, or gliding to a row to play on from; otherwise paused. */
    val playState: PlayState
        get() {
            val toPlay = (motion as? Motion.Gliding)?.glide?.play == true
            return if (isPlaying || toPlay) PlayState.PLAYING else PlayState.PAUSED
        }

    /** Go to `row` ([PlayerHandle.seek]): glide there as a step does, or land at once, keeping the
     *  play state. On the end row play stops at rest. Reports no touch. */
    fun seek(row: Int, glide: Boolean, t: Double) {
        if (row !in centres.indices) return
        val playing = playState == PlayState.PLAYING
        if (glide) glide(row, t) else land(row)
        if (playing && row != endRow) {
            val m = motion
            if (m is Motion.Gliding) motion = Motion.Gliding(m.glide.copy(play = true)) else play(t)
        }
        report(t)
    }

    // ---- A follower's hold and catch-up ([PlayerHandle]) -------------------------------------------

    /** Where a pick's floor ends on the running play: the end of its standing time, or its arrival
     *  where it is not told (a pick this build cannot say, or one kept out of play). */
    private fun floorEnd(row: Int, tl: Timeline): Double {
        tl.captions.firstOrNull { it.row == row }?.let { return it.at + it.light }
        return if (row in tl.arrivals.indices) tl.arrivals[row] else tl.total
    }

    /** Stand at the end of `row`'s floor once play gets there, still playing; never back. Nothing
     *  while paused. */
    fun hold(row: Int, t: Double) {
        val m = motion as? Motion.Playing ?: return
        val r = run ?: return
        if (row !in rows.indices) return
        val u = playSecond(m.clock, r.timeline, t)
        motion = Motion.Playing(m.clock.copy(cap = maxOf(floorEnd(row, r.timeline), u), thenTo = null))
    }

    /** Wall seconds until a hold stands still: what is left of the pick's floor. Zero when standing,
     *  or with no hold. */
    fun holdLeft(t: Double): Double {
        val m = motion as? Motion.Playing ?: return 0.0
        val cap = m.clock.cap ?: return 0.0
        if (m.clock.thenTo != null) return 0.0
        val r = run ?: return 0.0
        return maxOf(0.0, r.timeline.wall(cap - playSecond(m.clock, r.timeline, t)))
    }

    /** Play on from where a hold stood, with no jump. */
    fun releaseHold(t: Double) {
        val m = motion as? Motion.Playing ?: return
        if (m.clock.cap == null) return
        val r = run ?: return
        val u = playSecond(m.clock, r.timeline, t)
        val y = frame(t).y
        motion = Motion.Playing(PlayClock(u, t, y - r.feed.y(u)))
    }

    /** Finish the floor of the pick being read, then travel to `row` and play on; onto the end row,
     *  come to rest there. With no floor under way (or a hold whose floor is over), travel at once. */
    fun catchUp(row: Int, t: Double) {
        if (row !in rows.indices) return
        val m = motion as? Motion.Playing
        val r = run
        if (m == null || r == null) {
            if (playState != PlayState.PLAYING) play(t)
            seek(row, glide = true, t)
            return
        }
        val u = playSecond(m.clock, r.timeline, t)
        var end = u
        if (m.clock.cap == null) {
            val up = r.timeline.caption(u)
            if (up != null && up.reading) {
                val c = r.timeline.captions[up.index]
                end = c.at + c.light
            }
        }
        if (end <= u + 1e-6) {
            seek(row, glide = true, t)
            return
        }
        motion = Motion.Playing(m.clock.copy(cap = end, thenTo = row))
    }

    // ---- Listening ---------------------------------------------------------------------------------

    /** The subscribers and the row and state last reported to them. A player built again takes them
     *  over ([resume]), so a subscriber goes on hearing. */
    private class Ears {
        val listeners = ArrayList<(PlayerEvent) -> Unit>()
        var last: PlayerEvent.Moved? = null

        fun tell(event: PlayerEvent) = listeners.toList().forEach { it(event) }
    }

    private var ears = Ears()

    /** The last time handed to a report, for a drag (whose frame does not depend on it). */
    private var seen = 0.0

    /** Hear the row and state as they change, and the person's touches. Returns the cancel. */
    fun subscribe(t: Double, listener: (PlayerEvent) -> Unit): () -> Unit {
        val e = ears
        if (e.listeners.isEmpty()) e.last = PlayerEvent.Moved(currentRow(t), playState)
        e.listeners += listener
        return { e.listeners -= listener }
    }

    /** Time has passed: report the row or the state if either has changed. The view calls it once a
     *  frame, after `settle`, so a row is reported as play passes it and not every frame. */
    fun tick(t: Double) = report(t)

    private fun report(t: Double) {
        seen = t
        val e = ears
        if (e.listeners.isEmpty()) return
        val now = PlayerEvent.Moved(currentRow(t), playState)
        if (now == e.last) return
        e.last = now
        e.tell(now)
    }

    /** A gesture applied: its row and state first, then the touch. */
    private fun touched(touch: Touch, t: Double) {
        report(t)
        if (ears.listeners.isNotEmpty()) ears.tell(touch)
    }

    /** Whether the board shows its rest state: the finished board, the log at rest on its last row,
     *  nothing playing (the pick dots). */
    fun atRestOnFinish(t: Double): Boolean {
        val f = frame(t)
        return !f.playing && f.lit == endRow && f.pos >= log.count
    }

    companion object {
        /** Until the viewer changes it. */
        const val STANDARD_SPEED = 1.0

        /** HOLD: the most a hold may reach. */
        const val MOST_SPEED = 4.0

        /** A hold plays at twice the chosen speed, never past [MOST_SPEED]. */
        fun boostedSpeed(chosen: Double): Double = minOf(MOST_SPEED, chosen * 2)

        /** Past either end the log gives a little and no more. */
        fun rubberBand(y: Double, lo: Double, hi: Double): Double = when {
            y < lo -> lo - (lo - y) * 0.3 / (1 + (lo - y) / 300)
            y > hi -> hi + (y - hi) * 0.3 / (1 + (y - hi) / 300)
            else -> y
        }

        private fun same(a: LogRow, b: LogRow): Boolean = when {
            a is LogRow.Word && b is LogRow.Word -> a.event == b.event
            a is LogRow.Pick && b is LogRow.Pick -> a.pick.pick.slot == b.pick.pick.slot && a.pick.pick.atSeconds == b.pick.pick.atSeconds
            a is LogRow.End && b is LogRow.End -> true
            else -> false
        }
    }
}

enum class PlayState { PLAYING, PAUSED }

/** What a [PlayerHandle] subscriber hears: the row or state changed, or the person did something. */
sealed interface PlayerEvent {
    /** The current row (an index into the log's rows) or the state changed. */
    data class Moved(val row: Int, val state: PlayState) : PlayerEvent
}

/** What the person did on the open endgame, classified. A row and state are where the player is
 *  after the touch. Hover, a held board's 2x, the speed control and anything else are no touch. */
sealed interface Touch : PlayerEvent {
    /** Play, pause, a step button, a step key or a step swipe. */
    data class Press(val row: Int, val state: PlayState) : Touch

    /** A drag on the log, each row it crosses. */
    data class Scrub(val row: Int) : Touch

    /** The finger lifts at the end of that drag. */
    data class Release(val row: Int, val state: PlayState) : Touch

    /** A tap on a row, Up or Down, a moment in the list. */
    data class Browse(val row: Int) : Touch

    /** A word's detail opens. */
    data object PeekOpen : Touch

    /** It closes. */
    data object PeekClose : Touch
}

/**
 * The endgame player's one door for code that drives it, the same shape on the web, iOS and Android.
 *
 * - `seek(row, glide)`: go to a row of the log. `glide` travels there the way a step does; otherwise
 *   it lands at once. The play state holds, except on the end row, where play stops at rest.
 * - `play()`, `pause()`: from the current position. Each does nothing in the state it asks for.
 * - `row`: the current row, an index into the log's rows ([Player.currentRow]). `state`: playing or
 *   paused.
 * - `hold(row)`, `releaseHold()`, `catchUp(row)`, `holdLeft`: a follower's (vectors/party/README.md):
 *   stand at the end of a pick's floor while the room's pace catches up, play on, or finish the floor
 *   and travel to the room. Solo play never calls them.
 * - `subscribe(listener)`: hear [PlayerEvent.Moved] when the row or state changes (a row as play
 *   passes it, not every frame) and a [Touch] when the person does something. Returns the cancel.
 *
 * A call through here never reports a touch, so the player moved by code never reads as the person
 * moving it. It knows nothing of where its calls come from or where its events go. Call it on the
 * thread the view draws on. `clock` is the view's time in seconds; `redraw` lets the view draw a
 * move it did not make.
 */
class PlayerHandle(
    private val player: Player,
    private val redraw: () -> Unit = {},
    private val clock: () -> Double,
) {
    val row: Int get() = player.currentRow(clock())

    val state: PlayState get() = player.playState

    fun seek(row: Int, glide: Boolean) {
        player.seek(row, glide, clock())
        redraw()
    }

    fun play() {
        if (player.playState == PlayState.PLAYING) return
        val t = clock()
        player.play(t)
        player.tick(t)
        redraw()
    }

    fun pause() {
        if (player.playState == PlayState.PAUSED) return
        val t = clock()
        player.pause(t)
        player.tick(t)
        redraw()
    }

    /** A follower's hold: play goes on to the end of `row`'s pick floor (its caption's standing
     *  time), then stands there, still playing, until released or moved. Nothing while paused. */
    fun hold(row: Int) {
        player.hold(row, clock())
        redraw()
    }

    /** Wall seconds until a hold stands still, the rest of the pick's floor; zero when standing or
     *  with no hold. */
    val holdLeft: Double get() = player.holdLeft(clock())

    /** Play on from where a hold stood. */
    fun releaseHold() {
        val t = clock()
        player.releaseHold(t)
        player.tick(t)
        redraw()
    }

    /** A follower's catch-up: finish the pick floor under way, then travel to `row` and play on; onto
     *  the end row, rest there. */
    fun catchUp(row: Int) {
        val t = clock()
        player.catchUp(row, t)
        player.tick(t)
        redraw()
    }

    fun subscribe(listener: (PlayerEvent) -> Unit): () -> Unit = player.subscribe(clock(), listener)
}
