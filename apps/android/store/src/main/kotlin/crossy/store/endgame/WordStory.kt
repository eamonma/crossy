// Story, the word view, as data (design/post-game/ENDGAME-SURFACE.md section 5), the twin of iOS
// EndgameWordStory.swift and EndgameWordDetail.swift's state: one word's keystrokes cut into goes, the
// word as each go left it, one person's back-to-back goes merged into a row, the Steady replay clock,
// a row's go replayed on its own, the tape that is that clock's time axis, the ring of words, and the
// view's replay state. Pure over the play log.
//
// A go is presentation: one person's run of keystrokes in the word, unbroken by anyone else or by
// GO_GAP of solve-clock quiet. Story groups what the device holds and changes no pick and no
// sentence.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.EndgameKeystroke
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Story's numbers (ENDGAME-SURFACE.md section 7, part "word"). Provisional, from the prototype. */
object StoryNumbers {
    /** Solve-clock quiet that ends a go (TAKE_GAP). */
    const val GO_GAP = 20.0
    /** A keystroke in a word's replay (WORD_STEP). */
    const val WORD_STEP = 0.25
    /** A change of go in a word's replay (GO_BEAT). */
    const val GO_BEAT = 0.25
    /** The longest a word's replay runs (WORD_CAP). */
    const val WORD_CAP = 12.0
    /** The longest one row's go runs when its row is tapped (ROW_CAP). */
    const val ROW_CAP = 2.0
    /** The shortest step a long replay takes (WORD_FLOOR). */
    const val WORD_FLOOR = 0.08
    /** The ink of letters a go left alone (REST_INK). */
    const val REST_INK = 0.2
    /** The ink of rows not played yet (AHEAD). */
    const val AHEAD = 0.4
    /** The ink of ticks not played yet (TAPE_AHEAD). */
    const val TAPE_AHEAD = 0.3
}

/** The keystrokes in a word's squares, in log order. */
fun wordKeystrokes(log: PlayLog, cells: List<Int>): List<EndgameKeystroke> {
    val inWord = cells.toSet()
    return log.events.filter { it.cell in inWord }
}

// ---- Goes ------------------------------------------------------------------------------------------

class WordStory(
    val clue: ClueRef,
    val cells: List<Int>,
    /** The word's keystrokes, in order. */
    val keys: List<EndgameKeystroke>,
    /** When the log says the word was finished: its word row's time. */
    val finishedAt: Double?,
    goGap: Double = StoryNumbers.GO_GAP,
) {
    /** One person's run of keystrokes in the word. [range] indexes [keys]. */
    data class Go(val id: Int, val userId: String, val range: IntRange, val at: Double, val last: Double)

    /** One square of the word after a go. */
    sealed interface Mark {
        data object Empty : Mark
        /** A letter this go did not touch. */
        data class Stands(val letter: String, val correct: Boolean, val by: String) : Mark
        /** A letter this go left standing. */
        data class Typed(val letter: String, val correct: Boolean) : Mark
        /** This go erased the letter and left the square empty. */
        data class Erased(val letter: String) : Mark
    }

    /** One letter's stay in one square: from the keystroke that wrote it to the one that ended it
     *  ([keys]' size if it stands). */
    data class Band(val square: Int, val from: Int, val to: Int, val correct: Boolean)

    val goes: List<Go>
    /** The word after each go, one mark a square. */
    val after: List<List<Mark>>
    val bands: List<Band>

    init {
        val place = HashMap<Int, Int>()
        cells.forEachIndexed { i, c -> place.putIfAbsent(c, i) }
        val starts = SteadyClock.goStarts(keys, goGap).toSet()
        val goes = ArrayList<Go>()
        var start = 0
        for (i in keys.indices) {
            if (i + 1 == keys.size || (i + 1) in starts) {
                goes += Go(goes.size, keys[start].userId, start..i, keys[start].atSeconds, keys[i].atSeconds)
                start = i + 1
            }
        }
        this.goes = goes

        val standing = arrayOfNulls<EndgameKeystroke>(cells.size)
        val wroteAt = IntArray(cells.size)
        val after = ArrayList<List<Mark>>()
        val bands = ArrayList<Band>()
        for (go in goes) {
            val touched = HashMap<Int, Mark>()
            for (i in go.range) {
                val e = keys[i]
                val square = place[e.cell] ?: continue
                val before = standing[square]
                val letter = before?.value
                if (before != null && letter != null) {
                    bands += Band(square, wroteAt[square], i, before.correct)
                    if (e.value == null) touched[square] = Mark.Erased(letter)
                }
                val value = e.value
                if (value != null) {
                    standing[square] = e
                    wroteAt[square] = i
                    touched[square] = Mark.Typed(value, e.correct)
                } else {
                    standing[square] = null
                }
            }
            after += standing.indices.map { square ->
                touched[square] ?: standing[square]?.let { e ->
                    e.value?.let { Mark.Stands(it, e.correct, e.userId) }
                } ?: Mark.Empty
            }
        }
        for (square in standing.indices) {
            val e = standing[square] ?: continue
            if (e.value != null) bands += Band(square, wroteAt[square], keys.size, e.correct)
        }
        this.after = after
        this.bands = bands
    }

    /** The go a step sits in: the one that holds the last keystroke landed. Null before the first. */
    fun goAtStep(step: Int): Int? {
        if (step <= 0 || keys.isEmpty()) return null
        val last = min(step, keys.size) - 1
        return goes.indexOfFirst { last in it.range }.takeIf { it >= 0 }
    }

    /** A wrong letter appeared in this go, or one was replaced or erased in it. */
    fun eventful(go: Int): Boolean {
        val range = goes[go].range
        return bands.any { !it.correct && (it.from in range || it.to in range) }
    }

    val firstAt: Double? get() = keys.firstOrNull()?.atSeconds
    val lastAt: Double? get() = keys.lastOrNull()?.atSeconds

    /** Someone typed in the word after the log has it finished. */
    val changedAfterFinish: Boolean
        get() {
            val finished = finishedAt ?: return false
            val last = lastAt ?: return false
            return last > finished + 0.5
        }

    /** Letters typed in the word, wrong ones included; erasures are not letters. */
    val typed: Int get() = keys.count { it.value != null }

    /** People who typed in the word. */
    val people: Int get() = keys.map { it.userId }.toSet().size
}

// ---- The rows, back-to-back goes merged ------------------------------------------------------------

/** The page's rows. Consecutive goes by one person merge into one row when no wrong letter appeared
 *  or was fixed in any of them. A row always remains where the word changed hands, where a wrong
 *  letter appeared and where one was fixed. */
class StoryRows(story: WordStory) {
    data class Row(
        val id: Int,
        /** The goes in this row: indices into the story's goes. */
        val goes: IntRange,
        val userId: String,
        /** Indices into the story's keys, first to last. */
        val range: IntRange,
        /** The solve clock at its first and last keystroke. */
        val at: Double,
        val last: Double,
        /** The word as the row's last go left it. Every letter the row typed is its own. */
        val marks: List<WordStory.Mark>,
    ) {
        /** A row of more than one go: its time is a span. */
        val merged: Boolean get() = goes.last > goes.first
    }

    val rows: List<Row>

    init {
        val groups = ArrayList<IntRange>()
        for (i in story.goes.indices) {
            val open = groups.lastOrNull()
            if (open != null && story.goes[open.first].userId == story.goes[i].userId &&
                !story.eventful(i) && open.all { !story.eventful(it) }
            ) {
                groups[groups.size - 1] = open.first..i
            } else {
                groups += i..i
            }
        }
        rows = groups.mapIndexed { id, group ->
            val first = story.goes[group.first]
            val last = story.goes[group.last]
            val marks = story.after[group.last].toMutableList()
            // A letter an earlier go of the row typed, still standing, is the row's own.
            for (go in group.first until group.last) {
                story.after[go].forEachIndexed { square, mark ->
                    val now = marks[square]
                    if (mark is WordStory.Mark.Typed && now is WordStory.Mark.Stands) {
                        marks[square] = WordStory.Mark.Typed(now.letter, now.correct)
                    } else if (mark is WordStory.Mark.Erased && now is WordStory.Mark.Empty) {
                        marks[square] = WordStory.Mark.Erased(mark.letter)
                    }
                }
            }
            Row(id, group, first.userId, first.range.first..last.range.last, first.at, last.last, marks)
        }
    }

    /** The row a step sits in. Null before the first keystroke. */
    fun rowAtStep(step: Int, story: WordStory): Int? {
        val go = story.goAtStep(step) ?: return null
        return rows.indexOfFirst { go in it.goes }.takeIf { it >= 0 }
    }

    /** The row Story marks: while a row's go plays on its own, that row from its first step; else the
     *  row the step is in. None at rest. */
    fun marked(step: Int, replaying: Int?, atRest: Boolean, story: WordStory): Int? {
        if (atRest) return null
        return replaying ?: rowAtStep(step, story)
    }

    companion object {
        /** A time as the column sets it: a span on two lines, broken before its last time. */
        fun linesOfTime(time: String): List<String> {
            val cut = time.lastIndexOf(' ')
            if (cut < 0) return listOf(time)
            return listOf(time.substring(0, cut), time.substring(cut + 1))
        }
    }
}

// ---- The Steady clock ------------------------------------------------------------------------------

/** Story's replay clock: the playhead keeps one speed. Every keystroke takes one step; a change of
 *  go costs one beat; nothing else pauses. A replay that would run past the cap takes a shorter step
 *  for the whole of it, down to a floor. Times are play seconds: the speed scales them. */
data class SteadyClock(
    /** The step every keystroke takes in this replay, after the cap. */
    val step: Double,
    val beat: Double,
    /** Whether each keystroke opens a go. */
    val opens: List<Boolean>,
) {
    /** A go's beat as a share of one keystroke's step: on the tape, the gap between two goes. */
    val beatRatio: Double get() = if (step > 0) beat / step else 0.0

    /** Seconds from a run's start to each keystroke from [from] up to [to] (the word's end when
     *  null). The first lands one step in, and a beat later if it opens a go. */
    fun lands(from: Int, to: Int? = null): List<Double> {
        val end = min(to ?: opens.size, opens.size)
        val start = max(0, from)
        if (start >= end) return emptyList()
        var t = 0.0
        return (start until end).map { i ->
            t += step + if (opens[i] && i > 0) beat else 0.0
            t
        }
    }

    /** How long a run lasts: its last landing and a closing step to see it. */
    fun duration(from: Int, to: Int? = null): Double = (lands(from, to).lastOrNull() ?: 0.0) + step

    /** Keystrokes landed [elapsed] seconds into a run. */
    fun step(elapsed: Double, from: Int, to: Int? = null): Int =
        from + lands(from, to).count { it <= elapsed + 1e-9 }

    /** The playhead as a position: whole keystrokes landed, and how far the next is on its way. Past
     *  the last landing the closing step carries it one further, across the run's last bar. */
    fun position(elapsed: Double, from: Int, to: Int? = null): Double {
        val lands = lands(from, to)
        val landed = lands.count { it <= elapsed + 1e-9 }
        if (landed >= lands.size) {
            val last = lands.lastOrNull() ?: 0.0
            val closing = if (step > 0) (elapsed - last) / step else 1.0
            return (from + lands.size) + closing.coerceIn(0.0, 1.0)
        }
        val before = if (landed == 0) 0.0 else lands[landed - 1]
        val next = lands[landed]
        val f = if (next > before) (elapsed - before) / (next - before) else 1.0
        return (from + landed) + f.coerceIn(0.0, 1.0)
    }

    companion object {
        /** The word's clock: Story's step and beat, shortened for all of it past the cap. */
        fun of(
            keys: List<EndgameKeystroke>,
            goGap: Double = StoryNumbers.GO_GAP,
            step: Double = StoryNumbers.WORD_STEP,
            beat: Double = StoryNumbers.GO_BEAT,
            cap: Double = StoryNumbers.WORD_CAP,
        ): SteadyClock {
            val opens = BooleanArray(keys.size)
            for (i in goStarts(keys, goGap)) opens[i] = true
            val n = max(1, keys.size).toDouble()
            val beats = max(0, opens.count { it } - 1) * beat
            val fits = (cap - beats) / n
            val s = if (n * step + beats > cap) min(step, max(StoryNumbers.WORD_FLOOR, fits)) else step
            return SteadyClock(s, beat, opens.toList())
        }

        /** The keystrokes that open a go: the first, and any by another person than the one before
         *  or after [goGap] seconds or more of solve-clock quiet. */
        fun goStarts(keys: List<EndgameKeystroke>, goGap: Double): List<Int> = keys.indices.filter { i ->
            i == 0 || keys[i].userId != keys[i - 1].userId || keys[i].atSeconds - keys[i - 1].atSeconds >= goGap
        }
    }
}

// ---- A row's go, replayed on its own ---------------------------------------------------------------

/** What a tap on a row plays: the row's go (or merged goes) from its first keystroke to its end, at
 *  Story's step and beat. A run longer than ROW_CAP takes a shorter step and beat together. */
data class RowReplay(val row: Int, val from: Int, val to: Int, val clock: SteadyClock) {
    val duration: Double get() = clock.duration(from, to)

    companion object {
        fun of(
            row: StoryRows.Row,
            word: SteadyClock,
            step: Double = StoryNumbers.WORD_STEP,
            beat: Double = StoryNumbers.GO_BEAT,
            cap: Double = StoryNumbers.ROW_CAP,
        ): RowReplay {
            val from = row.range.first
            val to = row.range.last + 1
            val natural = SteadyClock(step, beat, word.opens)
            val length = natural.duration(from, to)
            val fit = if (length > cap) cap / length else 1.0
            return RowReplay(row.id, from, to, SteadyClock(step * fit, beat * fit, word.opens))
        }
    }
}

/** What a tap on a row does to Story's replay. */
enum class RowTap {
    /** Jump to the go's start and play it, to pause at its end. */
    PLAY,
    /** The row's go is playing: go straight to its end. */
    SKIP,
    /** Reduce Motion or a screen reader: land on the go's end, nothing travelling. */
    LAND;

    companion object {
        fun decide(tapped: Int, replaying: Int?, instant: Boolean): RowTap = when {
            instant -> LAND
            replaying == tapped -> SKIP
            else -> PLAY
        }
    }
}

// ---- The tape --------------------------------------------------------------------------------------

/** Where each keystroke's tick sits on the tape: evenly spaced, a change of go a gap as wide as the
 *  beat is to the step, so the tape is the Steady clock's time axis. A tick is played once the
 *  playhead has reached its leading edge. Units are the caller's (dp on Android). */
class TapeLayout(story: WordStory, fit: Float, beat: Double) {
    data class Tick(val x: Float, val width: Float)

    val ticks: List<Tick>
    val width: Float

    init {
        val n = max(1, story.keys.size).toFloat()
        val breaks = max(0, story.goes.size - 1).toFloat()
        val pitch = min(22f, max(0.8f, (fit - LEAD) / (n + breaks * beat.toFloat())))
        val gap = pitch * beat.toFloat()
        val bar = if (pitch >= 5f) pitch - 2f else if (pitch >= 2.4f) pitch - 0.8f else pitch
        val ticks = ArrayList<Tick>()
        var x = LEAD
        for (go in story.goes) {
            for (i in go.range) {
                ticks += Tick(x, bar)
                x += pitch
            }
            x += gap
        }
        this.ticks = ticks
        width = max(0f, x - gap - (pitch - bar))
    }

    fun played(i: Int, head: Float): Boolean = ticks[i].x <= head

    /** Ticks played with the playhead at [x]. */
    fun stepAt(x: Float): Int {
        var lo = 0
        var hi = ticks.size
        while (lo < hi) {
            val mid = (lo + hi) / 2
            if (played(mid, x)) lo = mid + 1 else hi = mid
        }
        return lo
    }

    /** The end of a step's last bar: where the playhead parks once that step's go has played. */
    fun barEnd(step: Int): Float {
        if (step <= 0 || ticks.isEmpty()) return 0f
        val tick = ticks[min(step, ticks.size) - 1]
        return tick.x + tick.width
    }

    /** The playhead at a paced position: on the leading edge of the last tick landed, travelling to
     *  the next one's. After the run's last landing (at [closesAt]) the closing step carries it
     *  across that bar. A run that [leavesFrom] a step sets off from the end of that step's bar. */
    fun x(position: Double, closesAt: Int? = null, leavesFrom: Int? = null): Float {
        if (ticks.isEmpty()) return 0f
        fun edge(step: Int): Float = if (step > 0) ticks[min(step, ticks.size) - 1].x else 0f
        val end = min(closesAt ?: ticks.size, ticks.size)
        val whole = max(0, floor(position).toInt())
        if (whole >= end) {
            val from = edge(end)
            val closing = (position - end).coerceIn(0.0, 1.0).toFloat()
            return from + (barEnd(end) - from) * closing
        }
        val from = if (whole > 0 && whole == leavesFrom) barEnd(whole) else edge(whole)
        val to = edge(whole + 1)
        val x = from + (to - from) * (position - whole).coerceIn(0.0, 1.0).toFloat()
        // Short of the landing, the next tick stays dark, whatever the rounding.
        return min(x, Math.nextDown(to))
    }

    /** Where the playhead stands: under a thumb, never past the last bar's end; at rest on that end;
     *  in a run or parked, at its paced position. */
    fun head(position: Double, thumb: Float?, atRest: Boolean, closesAt: Int? = null, leavesFrom: Int? = null): Float = when {
        thumb != null -> thumb.coerceIn(0f, width)
        atRest -> width
        else -> x(position, closesAt, leavesFrom)
    }

    companion object {
        /** Room before the first tick, where the playhead stands before anything has landed. */
        const val LEAD = 5f
    }
}

// ---- Previous and next word ------------------------------------------------------------------------

/** Where a word sits in the order the log meets the words, and its neighbours. A ring. */
data class WordRing(val previous: ClueRef, val next: ClueRef) {
    companion object {
        fun of(order: List<ClueRef>, at: ClueRef): WordRing? {
            val i = order.indexOf(at)
            if (i < 0) return null
            return WordRing(order[(i - 1 + order.size) % order.size], order[(i + 1) % order.size])
        }
    }
}

// ---- One word's parts ------------------------------------------------------------------------------

/** What Story reads for one word: its goes, its rows and its clock. [rows] are the log's rows: the
 *  word was finished at the first word row that holds it. */
class StoryParts(clue: ClueRef, cells: List<Int>, log: PlayLog, logRows: List<LogRow>) {
    val story: WordStory
    val rows: StoryRows
    val clock: SteadyClock
    val count: Int get() = story.keys.size

    init {
        val finishedAt = logRows.firstOrNull { row -> row is LogRow.Word && row.words.any { it.clue == clue } }?.t
        story = WordStory(clue, cells, wordKeystrokes(log, cells), finishedAt)
        rows = StoryRows(story)
        clock = SteadyClock.of(story.keys)
    }
}

// ---- The view's replay -----------------------------------------------------------------------------

/** Story's replay state, on a reference clock in seconds: a run from a step at a rate, or a held
 *  step, or the word standing whole. A tapped row's go runs on its own and parks at its end. */
data class StoryState(
    val run: Run? = Run(from = 0, at = 0.0, rate = 1.0),
    /** Keystrokes landed while the replay is held. Null with nothing held: the word stands whole. */
    val held: Int? = null,
    /** Held at the end of a tapped row's go, the playhead across that go's last bar. */
    val parked: Boolean = false,
    /** Where a thumb left the playhead on the tape. */
    val head: Float? = null,
) {
    /** A replay running: the step it ran from, when, at which rate, and the play seconds already
     *  run when it was last retimed. [go] is a tapped row's go, null for the word's replay. */
    data class Run(
        val from: Int,
        val at: Double,
        val rate: Double,
        val played: Double = 0.0,
        val go: RowReplay? = null,
        val leavesBarEnd: Boolean = false,
    ) {
        fun elapsed(t: Double): Double = played + max(0.0, t - at) * rate
        fun clock(word: SteadyClock): SteadyClock = go?.clock ?: word
        val to: Int? get() = go?.to
    }

    val running: Boolean get() = run != null

    /** The row whose go plays on its own, if one does. */
    val replaying: Int? get() = run?.go?.row

    /** The step whose last bar the playhead closes across. Null for the word's end. */
    val closesAt: Int? get() = if (run != null) run.to else if (parked) held else null

    val leavesFrom: Int? get() = if (run?.leavesBarEnd == true) run.from else null

    fun position(t: Double, clock: SteadyClock, count: Int): Double {
        if (run != null) return run.clock(clock).position(run.elapsed(t), run.from, run.to)
        val step = min(held ?: count, count).toDouble()
        return if (parked) step + 1 else step
    }

    fun step(t: Double, clock: SteadyClock, count: Int): Int {
        if (run != null) return min(count, run.clock(clock).step(run.elapsed(t), run.from, run.to))
        return min(held ?: count, count)
    }

    /** The running replay has played its last keystroke and its closing step. */
    fun done(t: Double, clock: SteadyClock): Boolean {
        val r = run ?: return false
        return r.elapsed(t) >= r.clock(clock).duration(r.from, r.to) - 1e-9
    }

    /** The word stands whole and nothing is held: the view at rest. */
    fun atRest(t: Double, clock: SteadyClock, count: Int): Boolean = !running && step(t, clock, count) >= count

    /** Stop on a step. */
    fun hold(step: Int, head: Float? = null): StoryState = StoryState(run = null, held = max(0, step), parked = false, head = head)

    /** The replay has run out: the word stands whole. */
    fun rest(): StoryState = StoryState(run = null, held = null)

    /** The running replay has run out: a row's go pauses at its end, the word's rests whole. */
    fun settle(): StoryState = run?.go?.let { park(it) } ?: rest()

    /** Run from the held step, or from the top when the word stands whole. */
    fun play(count: Int, t: Double, rate: Double = 1.0): StoryState {
        var from = held ?: count
        if (from >= count) from = 0
        val leaves = parked && from == held
        return StoryState(run = Run(from, t, rate, leavesBarEnd = leaves))
    }

    /** A tap on a row: play its go from the start, skip to its end if it is the one playing, or land
     *  on its end. */
    fun tap(go: RowReplay, instant: Boolean, t: Double, rate: Double = 1.0): Pair<StoryState, RowTap> {
        val tap = RowTap.decide(go.row, replaying, instant)
        val next = when (tap) {
            RowTap.PLAY -> StoryState(run = Run(go.from, t, rate, go = go))
            RowTap.SKIP, RowTap.LAND -> park(go)
        }
        return next to tap
    }

    private fun park(go: RowReplay): StoryState = hold(go.to).copy(parked = true)

    /** A change of speed scales play seconds from here on; the playhead stays where it stands. */
    fun retime(rate: Double, t: Double): StoryState {
        val old = run ?: return this
        return copy(run = old.copy(at = t, rate = rate, played = old.elapsed(t)))
    }

    companion object {
        /** A word opens with its replay running from the top. */
        fun opening(t: Double, rate: Double = 1.0): StoryState = StoryState(run = Run(0, t, rate))
    }
}
