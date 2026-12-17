// The play's clock: Metronome (design/post-game/ENDGAME-SURFACE.md section 7.1). Pure: rows, a play
// log, numbers and a speed in; a timeline out. No Android, no wall clock. [Player] runs it against
// the display's frame time. Twin of apps/ios Sources/CrossyUI/EndgameClock.swift, the reference.
//
//   one unit      the board advances a keystroke at a time, at one STEP for the whole play: the
//                 count over KEY_RATE, held between PLAY_FLOOR and PLAY_CEIL, over the count. The
//                 first keystroke lands START after play is pressed.
//   a beat        a keystroke GAP or more solve seconds after the one before takes the longer of
//                 STEP and BEAT instead, and wears a "+M:SS" stamp. All beats together keep to
//                 BEAT_SHARE of the keystrokes' play; past it each shrinks by the same factor.
//   a caption     a pick's sentence appears on the first play second the board reaches its row's
//                 position, and its squares stay lit for its read time: the longer of LIGHT_MIN and
//                 its words over READ_RATE, in wall seconds. Then it fades over FADE. The last
//                 caption never fades.
//   two at once   a caption due while one other is read appears beside it, on time: both rows lit,
//                 the board keeping pace (owner ruling 2026-12-13). The caption room is two fixed
//                 halves; each caption keeps the half it appeared in (`slots`).
//   a collision   a third caption, due while two are read, waits for the older of the two. The
//                 keystrokes between it and the newer slow first, slow to quick, none past
//                 OPEN_STEP; what is left holds the board on the keystroke before its own (or,
//                 sharing the last one's keystroke, just after it), at most HOLD_CAP; past that the
//                 older read is cut short by the rest. The only automatic stop.
//   the end       the last RIT_KEYS keystrokes slow to RIT_STEP, a ritardando. The finished board
//                 then holds, lit under the finish, until the captions up have been read and one
//                 beside the finish has faded (at least END_MIN wall seconds), and play ends.
//
// **Two clocks.** Play seconds move the board, the beats and the row glides; speed scales them.
// Reading is in wall seconds and does not scale. A timeline is built for one speed, so a read time
// is stored in its play seconds as `read * speed`, and a change of speed builds the play again
// (which moves collisions) and goes on from the same position: `state(u)` says where the play
// stands, and a timeline built with that [Resume] carries on from it with both captions and the
// stamp keeping their age in wall seconds and their halves, so a read is never cut short or started
// over, and a hold under way keeps what is left of HOLD_CAP.
//
// **Rows arrive like a chat feed** ([Feed]): each row glides in under the line over ROW_GLIDE,
// ease-out, ending on the play second the board reaches its position; a pick row ends on its
// caption's appearance. So during play the log rests on the last row that arrived and the board may
// be up to one row ahead of it.
//
// The device decides no moment here. Where a row sits is the wire's (`positions`); how long it takes
// to show is this file.

package crossy.store.endgame

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/** The clock's numbers (ENDGAME-SURFACE.md section 7.1). Provisional, tuned in device review. */
data class ClockNumbers(
    /** KEY_RATE: keystrokes a play second, the rate a play aims for. */
    val keyRate: Double,
    /** PLAY_FLOOR: the least the keystrokes play, in play seconds. */
    val floor: Double,
    /** PLAY_CEIL: the most the keystrokes play, in play seconds. */
    val ceil: Double,
    /** START: from pressing play to the first keystroke, in play seconds. */
    val start: Double,
    /** GAP: a solve-clock gap between two keystrokes that earns a beat, in solve seconds. */
    val gap: Double,
    /** BEAT: the play a gap takes, in play seconds. */
    val beat: Double,
    /** BEAT_SHARE: all beats together, as a share of the keystrokes' play. */
    val beatShare: Double,
    /** ROW_GLIDE: a row's arrival under the line, ease-out, in play seconds. */
    val rowGlide: Double,
    /** READ_RATE: words a wall second a caption is read at. */
    val readRate: Double,
    /** LIGHT_MIN: the shortest read time, in wall seconds. */
    val lightMin: Double,
    /** ARRIVE: a caption's arrival, and the page giving way under it, in wall seconds. For a view. */
    val arrive: Double,
    /** FADE: a caption's dissolve after its read time, in wall seconds. */
    val fade: Double,
    /** STAMP: how long a "+M:SS" stamp stays, in wall seconds. */
    val stamp: Double,
    /** PRESS: the stamp landing, in wall seconds. For a view. */
    val press: Double,
    /** OPEN_STEP: the slowest a keystroke plays while a third caption waits for a read, in play
     *  seconds. Named for the opening, where the rule began. */
    val openStep: Double,
    /** RIT_KEYS: the keystrokes the ending's ritardando slows. */
    val ritKeys: Int,
    /** RIT_STEP: the last keystroke's step, at the ritardando's end, in play seconds. */
    val ritStep: Double,
    /** END_MIN: the least the finished board holds once the last keystroke lands, in wall seconds. */
    val endMin: Double,
    /** HOLD_CAP: the most a collision holds the board once the keystrokes before it have slowed, in
     *  wall seconds. Past it the older read is cut short. */
    val holdCap: Double,
    /** STAND: how long a moment told at an instant stands, in wall seconds (section 2.8, rule 5). */
    val stand: Double = 2.4,
    /** STAND_MIN: the least a moment stands before the next takes its place, in wall seconds. */
    val standMin: Double = 1.6,
    /** STAND_MAX: the most a moment stands; a longer stretch is told at its end, in wall seconds. */
    val standMax: Double = 3.5,
    /** RESOLVE: how long a moment told live stands once its stretch is over, in wall seconds. */
    val resolve: Double = 1.2,
    /** QUIET_BEAT: a picked silence's beat, told while the board is quiet, in play seconds. */
    val quietBeat: Double = 1.4,
    /** END_KEYS: the end zone's keystrokes. */
    val zoneKeys: Int = 12,
    /** END_ZONE: the end zone's wall seconds before the last letter; the longer of the two. */
    val zone: Double = 4.0,
    /** END_HOLD: the finished board's hold for the finish alone, in wall seconds. */
    val endHold: Double = 2.5,
) {
    companion object {
        /** iOS's, which the owner approved on the phone (section 7.1). READ_RATE 2.8 was already
         *  Android's: a caption at the phone's 17 sp wraps to three lines. */
        val ANDROID = ClockNumbers(
            keyRate = 8.0, floor = 12.0, ceil = 75.0, start = 0.3, gap = 45.0, beat = 0.4, beatShare = 0.1,
            rowGlide = 0.18, readRate = 2.8, lightMin = 2.0, arrive = 0.22, fade = 0.3, stamp = 1.2,
            press = 0.12, openStep = 0.75, ritKeys = 6, ritStep = 0.5, endMin = 1.0, holdCap = 0.5,
        )
    }
}

object Clock {
    /** A caption's read time in wall seconds: the longer of LIGHT_MIN and its words over READ_RATE.
     *  Words are the rendered caption's runs of non-space characters. */
    fun readTime(text: String, n: ClockNumbers = ClockNumbers.ANDROID): Double =
        maxOf(n.lightMin, wordsIn(text) / n.readRate)

    /** Each row's position: the keystrokes landed once its moment has passed. A pick's moment is its
     *  own `atSeconds`, wherever its row sits; a vote that closes between two keystrokes falls
     *  between them. Never behind the row before. */
    fun positions(rows: List<LogRow>, log: PlayLog): DoubleArray {
        val out = DoubleArray(rows.size)
        var reached = 0.0
        var pos = 0.0
        rows.forEachIndexed { i, row ->
            val own = if (row is LogRow.Pick) maxOf(row.t, row.pick.pick.atSeconds) else row.t
            reached = maxOf(reached, own)
            pos = maxOf(pos, log.toPosition(reached), log.landedBy(reached).toDouble())
            out[i] = pos
        }
        return out
    }

    /** Ease-out cubic over 0 to 1: a row's glide, and the curve a caption arrives on. */
    /** How long a moment stands, in wall seconds, and whether it is told live (section 2.8, rule 5).
     *  [liveSpan] is the wall seconds its stretch plays, null for a moment at an instant. A stretch is
     *  told live when it and RESOLVE fit in STAND_MAX, standing at least STAND_MIN; otherwise it is
     *  told at its end, as an instant. An instant stands STAND. Never set by the sentence's words. */
    fun standTime(liveSpan: Double?, n: ClockNumbers = ClockNumbers.ANDROID): Pair<Double, Boolean> {
        if (liveSpan == null || liveSpan + n.resolve > n.standMax + 1e-9) {
            return n.stand.coerceIn(n.standMin, n.standMax) to false
        }
        return maxOf(n.standMin, liveSpan + n.resolve) to true
    }

    fun easeOut(x: Double): Double {
        val inv = 1 - x.coerceIn(0.0, 1.0)
        return 1 - inv * inv * inv
    }
}

/** A pick's caption. */
data class Caption(
    /** The pick's row. */
    val row: Int,
    /** The position it belongs to. */
    val pos: Double,
    /** The play second it appears. */
    val at: Double,
    /** Its read time, in wall seconds. */
    val read: Double,
    /** Its read time in this timeline's play seconds: `read * speed`. */
    val light: Double,
    /** The position it opens at: its own, or where its stretch opens when it is told live. */
    val open: Double = pos,
    /** Told while it happens (section 2.8, rule 10). */
    val live: Boolean = false,
    /** The finish, which alone stands in the end zone. */
    val finish: Boolean = false,
)

/** A long gap, played as one beat. */
data class Beat(
    val u0: Double,
    val u1: Double,
    /** The gap's length on the solve clock, what the stamp reads. */
    val seconds: Double,
    /** The position that lands as it ends. */
    val pos: Double,
    /** The play second its stamp appears: `u0`, or earlier on a play resumed mid-stamp. */
    val shownAt: Double,
    /** A picked silence told in this beat: the caption says it, so no stamp does (rule 12). */
    val told: Boolean = false,
)

/** A collision: the board held still from `u0` to `u1` for the caption on `row`. */
data class Hold(val u0: Double, val u1: Double, val row: Int)

/** A caption due before a read it must wait for is over, and how the play met it: shown beside the
 *  one being read, or (a third) the keystrokes before it slowed, the board held and the older read
 *  cut short. In play seconds. */
data class Collision(
    val row: Int,
    /** What it would have waited, held flat: `slowed + held + cut`, or the overlap when paired. */
    val wanted: Double,
    val slowed: Double,
    val held: Double,
    val cut: Double,
    /** Shown beside the caption being read, with no wait. */
    val paired: Boolean,
)

/** The caption up at a play second, for a view to draw. */
data class CaptionUp(
    val row: Int,
    /** Its place in `captions`. */
    val index: Int,
    /** Wall seconds since it appeared. */
    val age: Double,
    /** 1 while it is read, then falling linearly to 0 over FADE (a view eases it). The last caption
     *  stays at 1. */
    val opacity: Double,
    /** Within its read time: its squares are lit. */
    val reading: Boolean,
    /** Its half of the caption room ([Timeline.slots]), 0 on top, for its whole life. */
    val slot: Int = 0,
)

/** The stamp up at a play second. */
data class StampUp(val index: Int, val seconds: Double, val age: Double)

/** Where a play stands, to build it again from. Speed-free: a position and wall seconds. */
data class Resume(
    val pos: Double,
    /** The last caption to have appeared, and how long it has been read. */
    val caption: Mark?,
    /** The stamp up, and how long it has shown. */
    val stamp: Mark?,
    /** The caption before `caption`, beside it or gone. */
    val partner: Mark? = null,
    /** Wall seconds the finished board has held, on a play built again on it. */
    val held: Double = 0.0,
    /** The position the play was started from: what it tells is what lies ahead of it. */
    val from: Double = 0.0,
) {
    data class Mark(
        val index: Int,
        val age: Double,
        /** Its stand, in wall seconds, and where it opened and whether live, as it was told. */
        val read: Double = 0.0,
        val open: Double = 0.0,
        val live: Boolean = false,
        /** A caption that has been read and has gone stays gone, whatever its read time on the new
         *  timeline (a name can lengthen it). */
        val gone: Boolean = false,
        val slot: Int = 0,
    )
}

/** One play's time at one speed: knots of (play second, position), every caption, beat and hold, and
 *  each row's arrival. Built whole from the top, or from a [Resume]. */
class Timeline(
    rows: List<LogRow>,
    log: PlayLog,
    val numbers: ClockNumbers = ClockNumbers.ANDROID,
    speed: Double = 1.0,
    resume: Resume? = null,
    from: Double = 0.0,
) {
    /** Play seconds a wall second. */
    val speed: Double = maxOf(1e-6, speed)

    /** Each row's position ([Clock.positions]). */
    val positions: DoubleArray = Clock.positions(rows, log)

    /** The play second each row arrives under the line. */
    val arrivals: DoubleArray
    val captions: List<Caption>
    val beats: List<Beat>
    val holds: List<Hold>

    /** Every caption due before a read it must wait for was over, in log order. */
    val collisions: List<Collision>

    /** Each caption's half of the caption room for its whole life: the top, unless the one before
     *  it is still up as it appears, then the other. */
    val slots: List<Int>

    /** The keystrokes' play: the count over KEY_RATE, between the floor and the ceiling. */
    val keyPlay: Double

    /** STEP: one keystroke's play. */
    val step: Double

    /** Play seconds from the top to the end of play. */
    val total: Double

    /** Built from a [Resume]: the play second it goes on from. Zero otherwise. */
    val resumedAt: Double

    private val us: DoubleArray
    private val ps: DoubleArray

    /** Built from a [Resume] while a caption waited: its row and the wall seconds it had held. */
    private val carried: Pair<Int, Double>?

    /** Play seconds from the top to the frame the last keystroke lands. */
    val landed: Double get() = uFirst(ps.last())

    /** The position the play was started from (section 2.8, rule 1). */
    val from: Double

    /** The play second the end zone begins: the last END_KEYS keystrokes or the last END_ZONE wall
     *  seconds, whichever is longer (rule 3). */
    val endZone: Double

    init {
        val n = numbers
        val s = this.speed
        val at = positions
        val count = log.count
        val ts = DoubleArray(count) { log.timeOf(it) }
        keyPlay = if (count == 0) 0.0 else (count / n.keyRate).coerceIn(n.floor, n.ceil)
        step = if (count == 0) 0.0 else keyPlay / count
        // What play crosses going forward: what lies past where it was started. A play built again
        // keeps its start, so it tells what the play it goes on from would.
        val start = resume?.from ?: from
        this.from = start

        // Picked silences told in their own beat: before position p, the quiet from keystroke p - 1
        // to keystroke p, when play will cross it and outside the end zone.
        val quiet = HashSet<Int>()
        rows.forEachIndexed { i, row ->
            if (row !is LogRow.Pick || row.pick.pick.kind != "silence") return@forEachIndexed
            val p = Math.round(minOf(at[i], count.toDouble())).toInt()
            if (p >= 2 && p <= count - n.zoneKeys && p - 1 > start + 1e-9) quiet += p
        }

        // Gaps that earn a beat: before position p, from keystroke p - 1 to keystroke p.
        val gaps = if (count < 2) emptyList() else (2..count).filter { ts[it - 1] - ts[it - 2] >= n.gap }
        val shared = gaps.filter { it !in quiet }
        val asked = shared.size * n.beat
        val allowed = n.beatShare * keyPlay
        val beat = if (asked > allowed && shared.isNotEmpty()) allowed / shared.size else n.beat
        val isGap = gaps.toHashSet()

        val us = arrayListOf(0.0)
        val ps = arrayListOf(0.0)
        var u = 0.0
        for (p in 1..count) {
            var rise = when {
                p == 1 -> n.start
                p in quiet -> maxOf(step, n.quietBeat)
                p in isGap -> maxOf(step, beat)
                else -> step
            }
            // The ritardando: the last RIT_KEYS keystrokes slow, quadratically, to RIT_STEP.
            val j = p - (count - n.ritKeys)
            if (p > 1 && j >= 1 && n.ritKeys > 0) {
                val x = j.toDouble() / n.ritKeys
                rise = maxOf(rise, step + (n.ritStep - step) * x * x)
            }
            // Every position keeps a moment of its own, so a resume can find it.
            u += maxOf(rise, 1e-6)
            us += u
            ps += p.toDouble()
        }
        val landedAt = us.last()
        val endZone = if (count == 0) 0.0 else minOf(uFirst(us, ps, maxOf(0, count - n.zoneKeys).toDouble()), landedAt - n.zone * s)
        this.endZone = endZone
        val resumedAt = resume?.let { uFirst(us, ps, it.pos) } ?: 0.0

        // The moments play crosses, each standing for the screen's time (rules 1, 3, 5, 10).
        var told = ArrayList<Caption>()
        rows.forEachIndexed { i, row ->
            // A pick this build cannot say has no caption: its row arrives with its position and
            // lights its squares at rest, and it is never told in play.
            if (row !is LogRow.Pick || !row.pick.said) return@forEachIndexed
            val pick = row.pick.pick
            val p = minOf(at[i], count.toDouble())
            val finish = pick.slot == "finish"
            val mark = resume?.caption
            if (mark != null && mark.index == i) {
                // The caption up when the play was built again: as it was told, with its age.
                told += Caption(i, p, resumedAt - mark.age * s, mark.read, mark.read * s, mark.open, mark.live, finish)
                return@forEachIndexed
            }
            var open = p
            var live = false
            var read = if (finish) n.endHold else Clock.standTime(null, n).first
            if (!finish) {
                Live.span(pick, log)?.let { span ->
                    // Told live from where the stretch opens; a stretch that runs on past its own
                    // moment (a repair) and cannot be told whole is told live from that moment.
                    val c = minOf(span.close, count.toDouble())
                    for (o in listOf(minOf(span.open, p), p)) {
                        if (o >= c - 1e-9) continue
                        val wall = (uFirst(us, ps, c) - uFirst(us, ps, o)) / s
                        val stood = Clock.standTime(wall, n)
                        read = stood.first
                        if (stood.second) {
                            open = o
                            live = true
                            break
                        }
                    }
                }
            }
            // The rewind: only a moment whose start lies ahead plays.
            if (open <= start + 1e-9) return@forEachIndexed
            val shown = uFirst(us, ps, open)
            // The end belongs to the finish.
            if (!finish && shown + read * s > endZone + 1e-9) return@forEachIndexed
            told += Caption(i, p, shown, read, read * s, open, live, finish)
        }
        // One at a time: a moment opening while another stands takes its place, once that one has
        // stood STAND_MIN. Until then it waits, the board keeping pace, and if the wait would carry
        // it into the end zone it is not told (rule 6).
        told.sortWith(compareBy<Caption>({ it.at }, { it.row }))
        if (resume != null) {
            val mark = resume.caption
            val up = mark?.let { m -> told.firstOrNull { it.row == m.index } }
            told = if (mark != null && up != null) {
                // Built again: the moment up is told as it was; what opened after it may wait for it.
                val since = uFirst(us, ps, mark.open)
                ArrayList(listOf(up) + told.filter { it.row != mark.index && (it.at > since + 1e-9 || (abs(it.at - since) <= 1e-9 && it.row > mark.index)) })
            } else {
                ArrayList(told.filter { it.at > resumedAt + 1e-9 })
            }
        }
        val strip = ArrayList<Caption>()
        for (c0 in told) {
            var c = c0
            val last = strip.lastOrNull()
            if (last != null && c.at < last.at + last.light - 1e-9) {
                val free = last.at + minOf(last.light, n.standMin * s)
                if (c.at < free) {
                    if (!c.finish && free + c.light > endZone + 1e-9) continue
                    c = c.copy(at = free)
                }
                val light = maxOf(0.0, c.at - last.at)
                strip[strip.size - 1] = last.copy(read = light / s, light = light)
            }
            strip += c
        }
        val captions = strip

        // The end: the finished board holds END_HOLD for the finish alone (rule 4). A play built
        // again on the finished board keeps only what is left.
        if (count > 0) {
            val held = resume?.let { if (it.pos >= count - 1e-9) it.held else 0.0 } ?: 0.0
            val holdTo = landedAt + maxOf(0.0, n.endHold - held) * s
            if (holdTo > landedAt + 1e-9) {
                us += holdTo
                ps += count.toDouble()
            }
        }

        // Beats, read off the final knots. A silence told in its beat wears no stamp (rule 12).
        val quietTold = captions.filter { it.live && Math.round(it.pos).toInt() in quiet }.map { Math.round(it.pos).toInt() }.toSet()
        val beats = gaps.map { p ->
            val u0 = uLast(us, ps, (p - 1).toDouble())
            Beat(u0, uFirst(us, ps, p.toDouble()), ts[p - 1] - ts[p - 2], p.toDouble(), u0, p in quietTold)
        }.toMutableList()
        resume?.stamp?.let { mark ->
            if (mark.index in beats.indices) beats[mark.index] = beats[mark.index].copy(shownAt = resumedAt - mark.age * s)
        }

        // Each row arrives as the board reaches its position.
        val arrivals = DoubleArray(rows.size)
        rows.indices.forEach { i ->
            val a = uFirst(us, ps, minOf(at[i], count.toDouble()))
            arrivals[i] = maxOf(a, if (i == 0) 0.0 else arrivals[i - 1])
        }

        this.us = us.toDoubleArray()
        this.ps = ps.toDoubleArray()
        this.captions = captions
        this.holds = emptyList()
        this.collisions = emptyList()
        this.slots = List(captions.size) { 0 }
        this.carried = null
        this.beats = beats
        this.arrivals = arrivals
        this.resumedAt = resumedAt
        total = maxOf(us.last(), arrivals.lastOrNull() ?: 0.0)
    }

    /** Wall seconds for a span of play seconds. */
    fun wall(du: Double): Double = du / speed

    /** The board's position at play second `u`. */
    fun pos(u: Double): Double {
        if (u <= us[0]) return ps[0]
        if (u >= us[us.size - 1]) return ps[ps.size - 1]
        var lo = 0
        var hi = us.size - 1
        while (lo < hi) {
            val mid = (lo + hi + 1) / 2
            if (us[mid] <= u) lo = mid else hi = mid - 1
        }
        val span = us[lo + 1] - us[lo]
        return if (span > 0) ps[lo] + (ps[lo + 1] - ps[lo]) * (u - us[lo]) / span else ps[lo + 1]
    }

    /** The first play second the board reaches position `p`. */
    fun uFirst(p: Double): Double = uFirst(us.asList(), ps.asList(), p)

    /** The last play second the board stands at or before position `p`. */
    fun uLast(p: Double): Double = uLast(us.asList(), ps.asList(), p)

    /** The caption up at `u`: whole for its read time, then fading over FADE, then gone until the
     *  next. The last caption never fades. */
    fun caption(u: Double): CaptionUp? {
        val i = captions.indexOfLast { it.at <= u + 1e-9 }
        if (i < 0) return null
        return up(i, u, last = i == captions.size - 1)
    }

    /** The caption up beside the newest at `u`: the one before it, while it is read or fading out.
     *  Null when the newest is alone. */
    fun partner(@Suppress("UNUSED_PARAMETER") u: Double): CaptionUp? = null

    private fun up(i: Int, u: Double, last: Boolean): CaptionUp? {
        val c = captions[i]
        val age = maxOf(0.0, u - c.at) / speed
        val reading = age < c.read - 1e-12
        if (reading || last) return CaptionUp(c.row, i, age, 1.0, reading, slots[i])
        val out = 1 - (age - c.read) / maxOf(1e-6, numbers.fade)
        return if (out > 0) CaptionUp(c.row, i, age, out, false, slots[i]) else null
    }

    /** The row whose squares are lit at `u`: the newest caption's, for its read time. Else -1. */
    fun lit(u: Double): Int {
        val c = caption(u) ?: return -1
        return if (c.reading) c.row else -1
    }

    /** Every row whose squares are lit at `u`: the newest caption's and its partner's, each for its
     *  read time, the older first. */
    fun litRows(u: Double): List<Int> {
        val newest = lit(u)
        val out = if (newest >= 0) mutableListOf(newest) else mutableListOf()
        val p = partner(u)
        if (p != null && p.reading && p.row != newest) out.add(0, p.row)
        return out
    }

    /** The stamp up at `u`, for STAMP wall seconds from its beat. */
    fun stamp(u: Double): StampUp? {
        val i = beats.indexOfLast { it.shownAt <= u + 1e-9 }
        if (i < 0 || beats[i].told) return null
        val age = maxOf(0.0, u - beats[i].shownAt) / speed
        return if (age < numbers.stamp) StampUp(i, beats[i].seconds, age) else null
    }

    /** Where the play stands at `u`, to go on from on another timeline. */
    fun state(u: Double): Resume {
        val up = caption(u)
        val last = captions.indexOfLast { it.at <= u + 1e-9 }
        // A mark names its caption by row, so a timeline built again finds it among its own.
        val caption = if (last >= 0) {
            val c = captions[last]
            Resume.Mark(c.row, maxOf(0.0, u - c.at) / speed, c.read, c.open, c.live, up?.index != last, slots[last])
        } else {
            null
        }
        val stamp = stamp(u)?.let { Resume.Mark(it.index, it.age) }
        // What the finished board has held already, so a play built again on it keeps only the rest.
        val held = if (u > landed + 1e-12) (u - landed) / speed else 0.0
        return Resume(pos(u), caption, stamp, null, held, from)
    }

    private companion object {
        /** The first play second the knots reach position `p`. Positions never fall. */
        fun uFirst(us: List<Double>, ps: List<Double>, p: Double): Double {
            var lo = 0
            var hi = ps.size
            while (lo < hi) {
                val mid = (lo + hi) / 2
                if (ps[mid] >= p - 1e-9) hi = mid else lo = mid + 1
            }
            if (lo >= ps.size) return us.last()
            if (lo == 0) return us[0]
            val dp = ps[lo] - ps[lo - 1]
            return if (dp > 0) us[lo - 1] + (us[lo] - us[lo - 1]) * (p - ps[lo - 1]) / dp else us[lo]
        }

        /** The last play second the knots are at or before position `p`. */
        fun uLast(us: List<Double>, ps: List<Double>, p: Double): Double {
            var lo = 0
            var hi = ps.size
            while (lo < hi) {
                val mid = (lo + hi) / 2
                if (ps[mid] <= p + 1e-9) lo = mid + 1 else hi = mid
            }
            val j = lo - 1
            if (j < 0) return us.first()
            if (abs(ps[j] - p) <= 1e-9 || j == ps.size - 1) return us[j]
            val dp = ps[j + 1] - ps[j]
            return us[j] + (us[j + 1] - us[j]) * (p - ps[j]) / dp
        }

        /**
         * Slow the keystrokes a waiting caption reads over: those landing past position `origin` (the
         * newer caption up), through position `through`, by up to `d` seconds in all. Each keystroke k
         * has a weight that falls from the first to the last, `through - k + 1`, so the play goes slow
         * to quick, and takes `min(room, level * weight)` more, its room what keeps it under `most`. A
         * play built again past `origin` (`after`) slows only what is still to come, the keystroke in
         * flight in proportion, and with the same weights lands on the same level: it goes on exactly
         * as the play would. Returns the seconds added.
         */
        fun stretch(
            us: MutableList<Double>,
            ps: MutableList<Double>,
            origin: Double,
            after: Double,
            through: Double,
            d: Double,
            most: Double,
        ): Double {
            val first = ceil(origin - 1e-9).toInt() + 1
            val last = floor(through + 1e-9).toInt()
            if (first > last || d <= 1e-12) return 0.0
            // The keystroke in flight is cut where the play stands, so only its rest grows.
            val j0 = ps.indexOfFirst { it > after + 1e-9 }
            if (j0 > 0 && ps[j0 - 1] < after - 1e-9 && ps[j0] - ps[j0 - 1] > 0) {
                val f = (after - ps[j0 - 1]) / (ps[j0] - ps[j0 - 1])
                us.add(j0, us[j0 - 1] + (us[j0] - us[j0 - 1]) * f)
                ps.add(j0, after)
            }
            // Each piece: the knot that ends it, its weight and its room.
            class Piece(val knot: Int, val weight: Double, val room: Double)
            val pieces = ArrayList<Piece>()
            for (k in first..last) {
                val end = k.toDouble()
                if (end <= after + 1e-9) continue
                val j = ps.indexOfFirst { abs(it - end) <= 1e-9 }
                if (j <= 0) continue
                val share = minOf(1.0, end - maxOf(after, end - 1))
                val rise = (us[j] - us[j - 1]) / maxOf(1e-12, share)
                pieces += Piece(j, share * (last - k + 1), share * maxOf(0.0, most - rise))
            }
            if (pieces.isEmpty()) return 0.0
            // The level, found by halving: the seconds `min(room, level * weight)` adds up to.
            fun added(level: Double) = pieces.sumOf { minOf(it.room, level * it.weight) }
            val full = pieces.sumOf { it.room }
            val extra: List<Double> = if (d >= full - 1e-12) {
                pieces.map { it.room }
            } else {
                var lo = 0.0
                var hi = 1.0
                while (added(hi) < d) hi *= 2
                repeat(80) {
                    val mid = (lo + hi) / 2
                    if (added(mid) < d) lo = mid else hi = mid
                }
                pieces.map { minOf(it.room, hi * it.weight) }
            }
            var shift = 0.0
            var next = 0
            for (j in us.indices) {
                while (next < pieces.size && j == pieces[next].knot) {
                    shift += extra[next]
                    next += 1
                }
                us[j] = us[j] + shift
            }
            return extra.sum()
        }

        /** Hold the knots still at position `p` for `d` seconds, from the last second they stand
         *  there; everything after moves later. Returns where the hold starts. */
        fun insertFlat(us: MutableList<Double>, ps: MutableList<Double>, p: Double, d: Double): Double {
            val from = uLast(us, ps, p)
            var lo = 0
            var hi = ps.size
            while (lo < hi) {
                val mid = (lo + hi) / 2
                if (ps[mid] <= p + 1e-9) lo = mid + 1 else hi = mid
            }
            val j = lo - 1
            if (j < 0) return from
            for (k in j + 1 until us.size) us[k] = us[k] + d
            if (abs(ps[j] - p) <= 1e-9) {
                us.add(j + 1, from + d)
                ps.add(j + 1, p)
            } else {
                us.addAll(j + 1, listOf(from, from + d))
                ps.addAll(j + 1, listOf(p, p))
            }
            return from
        }
    }
}

/** The log's path during play, in log units: one glide a row, each ending on its arrival, a later
 *  one taking over from wherever the earlier stood. */
class Feed(tl: Timeline, centres: DoubleArray, glide: Double, runUp: Double = RUN_UP) {
    data class Glide(val t0: Double, val t1: Double, val from: Double, val to: Double)

    val glides: List<Glide>

    /** Where the log sits before the first row arrives. */
    val top: Double = (centres.firstOrNull() ?: runUp) - runUp

    init {
        val out = ArrayList<Glide>()
        tl.arrivals.forEachIndexed { i, a ->
            if (i >= centres.size) return@forEachIndexed
            val t0 = a - glide
            val from = out.lastOrNull { it.t0 <= t0 }?.let { eval(it, t0) } ?: top
            out += Glide(t0, a, from, centres[i])
        }
        glides = out
    }

    private fun last(u: Double): Int {
        var lo = 0
        var hi = glides.size
        while (lo < hi) {
            val mid = (lo + hi) / 2
            if (glides[mid].t0 <= u) lo = mid + 1 else hi = mid
        }
        return lo - 1
    }

    /** The row the log is arriving at or resting on at `u`, or -1 before the first. */
    fun heading(u: Double): Int = last(u)

    /** Where the line sits on the log at play second `u`. */
    fun y(u: Double): Double {
        val i = last(u)
        return if (i < 0) top else eval(glides[i], u)
    }

    companion object {
        fun eval(g: Glide, u: Double): Double {
            if (g.t1 <= g.t0) return g.to
            return g.from + (g.to - g.from) * Clock.easeOut((u - g.t0) / (g.t1 - g.t0))
        }
    }
}

/** The caption room: the log's space above the row on the line, where captions are set. Two fixed
 *  halves, SLOT_GAP apart; every caption is set in its half for its whole life, alone or not, so
 *  none changes size mid-read and a second never moves the first ([Timeline.slots]). In dp. */
object CaptionRoom {
    /** SLOT_GAP: between the room's two halves. */
    const val SLOT_GAP = 10.0

    /** One half: its top, from the room's, and its height. */
    data class Slot(val y: Double, val height: Double)

    /** Half `k` of a room `room` tall, 0 on top. */
    fun slot(k: Int, room: Double): Slot {
        val half = room / 2
        return Slot(if (k == 0) 0.0 else half + SLOT_GAP / 2, half - SLOT_GAP / 2)
    }

    /** The step a caption is set at: the first, largest, of `heights` (its height at each step down
     *  the scale) that fits a half `room` tall, else the smallest. Chosen before the caption is
     *  drawn, so it never shows clipped and then shrinks. */
    fun fit(heights: List<Double>, room: Double): Int {
        val i = heights.indexOfFirst { it <= room + 1e-6 }
        return if (i >= 0) i else heights.size - 1
    }

    /** How much of a caption shows `age` wall seconds after it appeared, with `out` of its fade
     *  left: its own opacity, and the veil over the page is made from it, so the two never part. */
    fun shown(age: Double, out: Double, arrive: Double): Double =
        Clock.easeOut(age / maxOf(1e-6, arrive)) * dissolve(out)

    /** How much of the page under the room gives way when `shown` of a caption is up: ahead of the
     *  caption in and behind it out, a cross-fade through the bare ground. */
    fun veil(shown: Double): Double {
        val left = 1 - shown.coerceIn(0.0, 1.0)
        return 1 - left * left
    }

    /** Where a caption comes in from: `travel` below, landing on a row's curve. */
    fun arrival(age: Double, arrive: Double, travel: Double = 6.0): Double =
        travel * (1 - Clock.easeOut(age / maxOf(1e-6, arrive)))

    /** Eased at both ends, so nothing starts or stops for the eye to catch. */
    fun dissolve(x: Double): Double {
        val c = x.coerceIn(0.0, 1.0)
        return c * c * (3 - 2 * c)
    }
}
