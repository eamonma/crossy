// The titles reveal (design/post-game/ENDGAME.md section 5.9; ENDGAME-SURFACE.md rules 17 and 19):
// what it stages and when, how a title lands and settles, what light each square takes, and how the
// deed's squares rise as porcelain tiles and glaze at the name. Pure: a clock in, values out.
// :ui's TitlesReveal draws it. Twin of the iOS and web reveals.
//
// One title is a delayed reveal: its name, as the award's; its line, the deed, while its squares lift
// out of the board as bisque, colourless; a held beat; then who it is, and the squares glaze in their
// colour and drop back flush. Nothing before the name says who: no colour on the board, the tiles or
// the screen, and the owner's buzz in the beat is private. Every title gets the same steps (rule 19).
// Alone the name is never in doubt, so the reveal flips: the line, a beat, then the title, which
// stays big.
//
// The title lands like an anvil: it falls big from above, overshoots a little and stops dead, and
// the board flinches once. It holds still at least a second, then settles into the band under the
// board within 600 ms as the deed's squares lift. Under Reduce Motion nothing falls, lifts, turns
// or flinches: the title is there big and crossfades to the band, and the tiles crossfade from bisque
// to glaze.
//
// Titles play in the order sent, the rarest last, at most five. A room's moment names nobody: its
// squares lift in bisque and glaze no one, no phone is singled out, and the whole cast lands with
// it. After the titles, the closing line naming everyone, then rest, where every square a person
// earned stays glazed in their colour (a shared title in equal diagonal bands of its people's).
//
// At the finish it is a ceremony (owner ruling 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21): it plays
// only on a phone that saw the finish land, nothing steps it on or out, and it holds the room until it
// is over. A room opened afterwards plays nothing by itself, and a phone that catches up once the
// ceremony is over never starts it ([missed]).
//
// The sound is silent; its cue points stay in [cue] for when it has one.

package crossy.store.endgame

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToLong
import kotlin.math.sin

object Reveal {
    /** From the reveal's start to the first title, the board stepping back. Live, the reveal starts
     *  as the finish's bloom settles, about 3 s after the last square, so the first title lands about
     *  4.25 s after it, as the TV's does. */
    const val LEAD = 1.25
    /** The held beat before the name. */
    const val BEAT = 1.0
    /** The live reveal starts about this long after the last square: the finish's bloom settling. */
    const val AFTER_FINISH = 3.0
    /** The name's stand. */
    const val NAME = 1.5
    /** Between one card and the next: its fade out. */
    const val GAP = 0.4
    /** The closing line stands its reading time and this. */
    const val CLOSING_HOLD = 0.6
    /** At rest the board comes back over this, and then the page is the endgame's again. */
    const val REST_IN = 0.9

    /** How far the board steps back for a title, and the socket a lifted tile leaves. */
    const val DIM = 0.84
    const val SOCKET = 0.92

    /** The reading rule (ENDGAME-SURFACE.md 2.8 rule 5): to find a line and read its words. */
    const val READ_LEAD = 0.5
    const val READ_RATE = 2.8
    const val STAND_MIN = 1.6
    const val STAND_MAX = 4.5

    /** At most this many titles play (ENDGAME.md 5.9). */
    const val MOST = 5

    /** A line's reading time: READ_LEAD plus its words at READ_RATE, STAND_MIN to STAND_MAX. */
    fun readFor(text: String?): Double {
        val words = text?.trim()?.split(Regex("\\s+"))?.count { it.isNotEmpty() } ?: 0
        return (READ_LEAD + words / READ_RATE).coerceIn(STAND_MIN, STAND_MAX)
    }

    // Scenes

    /** How this phone takes part in the finish's ceremony. In a room with a TV the TV stages and the
     *  phone stays quiet, but for its owner's buzz in the beat and colour at the name (rule 17).
     *  Together remotely, each phone is its own stage. Solo, the title is the reveal. */
    enum class Scene {
        TV,
        REMOTE,
        SOLO,
        ;

        /** The phone leaves the staging to the TV. */
        val quiet: Boolean get() = this == TV

        /** A private buzz in the beat: there is someone to keep it from. */
        val buzz: Boolean get() = this == TV || this == REMOTE
    }

    /** The scene from what the phone knows: alone in the room, at the finish or not, and how many TVs
     *  are paired. Null for a room opened afterwards: it plays nothing by itself. */
    fun scene(solo: Boolean, live: Boolean, screens: Int): Scene? = when {
        !live -> null
        solo -> Scene.SOLO
        screens > 0 -> Scene.TV
        else -> Scene.REMOTE
    }

    /** Whether the ceremony is already over [sinceFinish] seconds after the last square: a phone
     *  that catches up then (a late reconnect) never starts it. It is the moment of finish. */
    fun missed(seq: Sequence, sinceFinish: Double): Boolean = sinceFinish >= AFTER_FINISH + seq.restAt + REST_IN

    /** The finish the ceremony runs from, in wall seconds: the moment this phone heard the last square
     *  land, or, when it caught up with the finish from a snapshot (a reconnect), the server's finish
     *  time [completedAt] where it can be read. */
    fun finishClock(firedAt: Double, heardLive: Boolean, completedAt: Double?): Double =
        if (heardLive || completedAt == null) firedAt else completedAt

    /** Whether the phone's own page shows no one's colour now (ENDGAME.md rulings 50 and 52): a quiet
     *  phone keeps its board and the log under it plain until its reveal is over, so nothing on it
     *  says who before the TV names them. A stage covers the page itself; with no reveal, nothing. */
    fun plainPage(scene: Scene?, over: Boolean): Boolean = scene?.quiet == true && !over

    // The sequence

    enum class Step { TITLE, DEED, BEAT, NAME }

    data class StepSpan(val step: Step, val start: Double, val end: Double)

    enum class CardKind { TITLE, CLOSING }

    data class Card(
        val kind: CardKind,
        /** Whom it names: one person, two or more together, nobody for a room's moment; everyone for
         *  the closing line. */
        val userIds: List<String>,
        /** The squares it lifts, in the order sent. */
        val cells: List<Int>,
        /** The title's name, or the closing line. */
        val title: String,
        /** The title's line; the closing card's solve time. */
        val deed: String?,
        val start: Double,
        val end: Double,
        /** A title's steps; the closing card has none. */
        val steps: List<StepSpan>,
        /** The title's kind (`vectors/endgame/titles/kinds.json`), for drawing only: its animal. */
        val titleKind: String? = null,
    ) {
        fun step(s: Step): StepSpan? = steps.firstOrNull { it.step == s }
    }

    data class Sequence(
        val cards: List<Card>,
        val restAt: Double,
        val solo: Boolean,
        val beat: Double,
        /** The room's people, in the roster's order. */
        val members: List<String>,
        /** One title's moment played again alone (the Marquee): no closing line, never a ceremony. */
        val moment: Boolean = false,
    )

    /**
     * The reveal for [titles], or null when there are none: a room without titles plays no reveal and
     * its endgame is exactly what it was. [closing] is the closing line; [closingLine] the words under
     * it (the solve time in prose), if any.
     */
    fun sequence(
        titles: List<SaidTitle>,
        members: List<String>,
        solo: Boolean,
        beat: Double,
        closing: String,
        closingLine: String?,
        lead: Double = LEAD,
    ): Sequence? {
        if (titles.isEmpty()) return null
        val (cards, after) = titleCards(titles.take(MOST), solo, beat, lead)
        var t = after
        val words = listOfNotNull(closing, closingLine).joinToString(" ")
        val closingLength = readFor(words) + CLOSING_HOLD
        cards += Card(CardKind.CLOSING, members, emptyList(), closing, closingLine, round(t), round(t + closingLength), emptyList())
        t += closingLength + GAP
        return Sequence(cards, round(t), solo, beat, members)
    }

    /** From a Marquee credit to its moment: the board steps back this long before the title. */
    const val MOMENT_LEAD = 0.3
    /** A moment played again is quicker to the name. */
    const val MOMENT_BEAT = 0.5
    /** After its card, the moment holds this long, then gives the page back over REST_IN. */
    const val MOMENT_HOLD = 0.2

    /** One title's moment, played again alone on this phone's stage (the Marquee, owner ruling
     *  2026-12-19): its name, its line, a shorter beat, who; no curtain call, no closing line. */
    fun moment(said: SaidTitle, members: List<String>, solo: Boolean): Sequence {
        val (cards, _) = titleCards(listOf(said), solo, MOMENT_BEAT, MOMENT_LEAD)
        return Sequence(cards, round(cards.last().end + MOMENT_HOLD), solo, MOMENT_BEAT, members, moment = true)
    }

    /** The titles' cards from [lead], and where the next card would start. */
    private fun titleCards(titles: List<SaidTitle>, solo: Boolean, beat: Double, lead: Double): Pair<MutableList<Card>, Double> {
        val cards = mutableListOf<Card>()
        var t = lead
        for (said in titles) {
            val start = t
            val lengths = if (solo) {
                listOf(Step.DEED to readFor(said.line), Step.BEAT to beat, Step.TITLE to max(NAME, readFor(said.name)))
            } else {
                listOf(Step.TITLE to readFor(said.name), Step.DEED to readFor(said.line), Step.BEAT to beat, Step.NAME to NAME)
            }
            val steps = lengths.map { (step, len) -> StepSpan(step, round(t), round(t + len)).also { t += len } }
            cards += Card(CardKind.TITLE, said.title.userIds, said.title.cells, said.name, said.line, round(start), round(t), steps, said.title.kind)
            t += GAP
        }
        return cards to t
    }

    /** Whom a card lands on: its people, or for a room's moment, which names nobody, the whole cast. */
    fun named(card: Card, members: List<String>): List<String> = card.userIds.ifEmpty { members }

    /** Where a deed's names land on the board, in squares: across at its centre, on the row line
     *  above its squares, or under them when they start near the top edge. */
    data class NameTag(val x: Double, val row: Int, val below: Boolean)

    /** Null when the squares cannot carry the names and they go in the band: a title with none, or
     *  one whose squares start near the top and reach the bottom row, which leaves the board no
     *  room (the full house, each person's first square, often does). */
    fun nameTag(cells: List<Int>, cols: Int, rows: Int): NameTag? {
        if (cells.isEmpty() || cols <= 0) return null
        val top = cells.minOf { it / cols }
        val bottom = cells.maxOf { it / cols }
        val below = top < 3
        if (below && bottom + 1 >= rows) return null
        val x = cells.map { (it % cols) + 0.5 }.average()
        return NameTag(x, if (below) bottom + 1 else top, below)
    }

    // Where the reveal is

    enum class Phase { LEAD, CARD, GAP, REST }

    data class Position(
        val phase: Phase,
        val index: Int,
        val card: Card?,
        val step: Step?,
        /** Seconds since the step began (the card, for the closing card; the gap, in a gap; rest). */
        val since: Double,
        val progress: Double,
    )

    fun position(seq: Sequence, t: Double): Position {
        val first = seq.cards.first()
        if (t < first.start) return Position(Phase.LEAD, -1, null, null, t, clamp01(t / first.start))
        if (t >= seq.restAt) return Position(Phase.REST, -1, null, null, t - seq.restAt, 1.0)
        for (i in seq.cards.indices.reversed()) {
            val card = seq.cards[i]
            if (t < card.start) continue
            if (t >= card.end) {
                val to = seq.cards.getOrNull(i + 1)?.start ?: seq.restAt
                return Position(Phase.GAP, i, card, card.steps.lastOrNull()?.step, t - card.end, clamp01((t - card.end) / max(to - card.end, 1e-6)))
            }
            val span = card.steps.firstOrNull { t >= it.start && t < it.end }
                ?: return Position(Phase.CARD, i, card, null, t - card.start, clamp01((t - card.start) / (card.end - card.start)))
            return Position(Phase.CARD, i, card, span.step, t - span.start, clamp01((t - span.start) / (span.end - span.start)))
        }
        return Position(Phase.LEAD, -1, null, null, t, 0.0)
    }

    /** Where a tap takes the clock from [t]: the next step, the next card, or rest. */
    fun next(seq: Sequence, t: Double): Double {
        if (t >= seq.restAt) return t
        val marks = seq.cards.flatMap { c -> listOf(c.start) + c.steps.map { it.start } } + seq.restAt
        return marks.firstOrNull { it > t + 1e-6 } ?: seq.restAt
    }

    /** Whether the reveal is over and the page is the endgame's again. */
    fun done(seq: Sequence, t: Double): Boolean = t >= seq.restAt + REST_IN - 1e-9

    /** What one phone does at [t]: [buzz] in the beat of its owner's own title, privately; [mine]
     *  from its owner's name to the next card, the screen in their colour. */
    data class ScreenView(val pos: Position, val buzz: Boolean, val mine: Boolean)

    fun view(scene: Scene, seq: Sequence, t: Double, me: String?): ScreenView {
        val pos = position(seq, t)
        val card = pos.card
        val named = me != null && card != null && card.kind == CardKind.TITLE && me in card.userIds
        val landing = if (seq.solo) Step.TITLE else Step.NAME
        return ScreenView(
            pos,
            buzz = scene.buzz && named && pos.phase == Phase.CARD && pos.step == Step.BEAT,
            mine = !seq.solo && named && ((pos.phase == Phase.CARD && pos.step == landing) || pos.phase == Phase.GAP),
        )
    }

    /** How much the stage covers the page: the log and its controls step away while a staging phone
     *  plays the titles, and come back at rest. A quiet phone is never covered (rule 17). */
    fun cover(scene: Scene, seq: Sequence, t: Double, reduced: Boolean): Double {
        if (scene.quiet) return 0.0
        val first = seq.cards.first().start
        return when {
            t < first -> if (reduced) (if (t >= first / 2) 1.0 else 0.0) else easeInOut(t / first)
            t < seq.restAt -> 1.0
            reduced -> if (t >= seq.restAt + REST_IN / 2) 0.0 else 1.0
            else -> 1 - easeInOut((t - seq.restAt) / REST_IN)
        }
    }

    // The anvil

    /** The settle may take this long at most; the anvil's takes SETTLE. */
    const val SETTLE_BUDGET = 0.6
    const val SETTLE = 0.55
    /** Reduce Motion's crossfade from big to the band. */
    const val CROSSFADE = 0.45
    /** When the title hits, seconds into its title step, and how long until it is still. */
    const val IMPACT = 0.34
    const val STOP = 0.16
    const val STILL_AT = IMPACT + STOP
    /** Where the fall starts, in screen heights above; the overshoot and the flinch, likewise. */
    private const val FROM = -0.9
    private const val OVERSHOOT = 0.014
    private const val FLINCH = 0.011

    data class Pose(
        /** 1 the big pose, 0 the band's own. Eased. */
        val big: Double,
        val opacity: Double,
        /** The fall, in screen heights, negative above. */
        val drop: Double,
        val sx: Double,
        val sy: Double,
        /** The board's flinch, in screen heights, down positive. */
        val flinch: Double,
        /** Reduce Motion's crossfade: 0 all big, 1 all band. */
        val cross: Double,
    ) {
        companion object {
            val BAND = Pose(0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)
        }
    }

    /** When the settle starts, seconds into the card: with the deed. Alone the title stays big. */
    fun settleAt(card: Card, solo: Boolean): Double? =
        if (solo) null else card.step(Step.DEED)?.let { it.start - card.start }

    /** A title's pose [since] seconds into its card; its title step at [titleAt], its settle at
     *  [settle] (null: it stays big). */
    fun pose(since: Double, titleAt: Double, settle: Double?, reduced: Boolean): Pose {
        val s = since - titleAt
        val q = settle?.let { since - it } ?: -1.0
        if (reduced) {
            val cross = if (q < 0) 0.0 else clamp01(q / CROSSFADE)
            return Pose.BAND.copy(big = if (cross >= 1) 0.0 else 1.0, opacity = if (s >= 0) 1.0 else 0.0, cross = cross)
        }
        if (q >= SETTLE) return Pose.BAND
        val settling = q >= 0
        val after = s - IMPACT
        val drop = when {
            s < 0 -> FROM
            s < IMPACT -> FROM * (1 - (s / IMPACT).pow(2))
            else -> OVERSHOOT * bump(after, STOP, 0.05)
        }
        val squash = if (after > 0) bump(after, 0.12, 0.03) else 0.0
        return Pose(
            big = 1 - (if (settling) easeInOut(q / SETTLE) else 0.0),
            opacity = if (s < 0) 0.0 else easeOut(s / 0.08),
            drop = drop,
            sx = 1 + 0.03 * squash,
            sy = 1 - 0.06 * squash,
            flinch = if (after > 0) FLINCH * bump(after, 0.26, 0.05) else 0.0,
            cross = 0.0,
        )
    }

    // The words' light

    /** How far each part of the band is up: the title, the deed, the name; and how far into the beat. */
    data class Lines(val title: Double, val deed: Double, val name: Double, val beat: Double)

    fun lines(seq: Sequence, pos: Position, t: Double, reduced: Boolean): Lines {
        val card = pos.card ?: return Lines(0.0, 0.0, 0.0, 0.0)
        val out = if (pos.phase == Phase.GAP) (if (reduced) 0.0 else 1 - easeOut(pos.progress * 1.4)) else 1.0
        val since = t - card.start
        if (card.steps.isEmpty()) {
            val up = fade(since, 0.0, 0.5, reduced) * out
            return Lines(up, fade(since, 0.15, 0.5, reduced) * out, up, 0.0)
        }
        fun at(s: Step) = (card.step(s)?.start ?: card.start) - card.start
        val beatSpan = card.step(Step.BEAT)!!
        val beat = clamp01((t - beatSpan.start) / (beatSpan.end - beatSpan.start))
        // The held beat: the words step back while the tiles hang, and come up with the name.
        val held = if (pos.phase == Phase.CARD && pos.step == Step.BEAT) 1 - 0.45 * (if (reduced) 1.0 else easeOut(beat * 2.5)) else 1.0
        return Lines(
            title = fade(since, at(Step.TITLE), 0.55, reduced) * out * held,
            deed = fade(since, at(Step.DEED), 0.45, reduced) * out * held,
            name = if (seq.solo) 0.0 else fade(since, at(Step.NAME), 0.32, reduced) * out,
            beat = beat,
        )
    }

    // The board's light

    /** One square under the stage: a veil in the ground's colour that steps it back, and a person's
     *  colour over it ([who], at [tint]). */
    data class Light(val veil: Double = 0.0, val who: String? = null, val tint: Double = 0.0)

    /**
     * Each square's light at [t]. [owners] is whose each square is (its first right letter's writer),
     * for the closing line, which names everyone; null where it is not known.
     */
    fun light(seq: Sequence, pos: Position, t: Double, reduced: Boolean, owners: (Int) -> String?): (Int) -> Light {
        when (pos.phase) {
            Phase.LEAD -> {
                val veil = if (reduced) DIM else DIM * easeInOut(t / (seq.cards.first().start * 0.8))
                return { Light(veil = veil) }
            }
            Phase.REST -> {
                val k = if (reduced) 1.0 else easeOut(pos.since / REST_IN)
                val closing = closingTint(seq.cards.last(), seq.restAt, reduced, gapProgress = 1.0)
                return { cell -> owners(cell)?.let { Light(0.0, it, closing * (1 - k)) } ?: Light() }
            }
            else -> Unit
        }
        val card = pos.card!!
        if (card.kind == CardKind.CLOSING) {
            val since = t - card.start
            val up = fade(since, 0.0, 0.6, reduced)
            val tint = closingTint(card, t, reduced, if (pos.phase == Phase.GAP) pos.progress else 0.0)
            return { cell -> Light(veil = DIM * (1 - up), who = owners(cell), tint = if (owners(cell) != null) tint else 0.0) }
        }
        val deed = card.step(Step.DEED)!!
        val own = card.cells.toSet()
        val deeper = if (pos.phase == Phase.CARD && pos.step == Step.BEAT && !reduced) DIM + (1 - DIM) * 0.15 * pos.progress else DIM
        // A lifted tile leaves its socket dark, with no light and no colour of its own.
        val socket = t >= deed.start && pos.phase == Phase.CARD
        return { cell -> Light(veil = if (cell in own) (if (socket) SOCKET else DIM) else deeper) }
    }

    private fun closingTint(card: Card, t: Double, reduced: Boolean, gapProgress: Double): Double =
        0.4 * fade(t - card.start, 0.0, 0.6, reduced) * (1 - 0.2 * gapProgress)

    // The porcelain

    /** The tiles drop back flush within this long of the name. */
    const val DROP_BUDGET = 0.6

    /** The lift runs with the deed, in the order sent; the glaze with the name, a little quicker. */
    private data class Pace(val step: Double, val most: Double, val rise: Double)
    private val LIFT = Pace(0.12, 0.9, 0.34)
    private val GLAZE = Pace(0.05, 0.3, 0.16)
    /** Each tile drops this long after its glaze starts, over this long. */
    private const val DROP_AT = 0.1
    private const val DROP_FOR = 0.18
    /** Reduce Motion's crossfades. */
    private const val CROSS_IN = 0.45
    private const val CROSS_GLAZE = 0.3

    data class Tile(
        val cell: Int,
        /** Its own opacity: up over its socket with the deed, away in the gap. */
        val opacity: Double,
        /** How far up out of the board, 0 flush to 1 up. Drawn by transform alone. */
        val lift: Double,
        /** How far glazed, 0 bisque to 1 glazed. */
        val glaze: Double,
        /** Whose colours the glaze takes: one person's, or a shared title's in equal bands. Empty while
         *  bisque, and always for a room's moment. */
        val who: List<String>,
        /** A small turn while up, in degrees, the same every time. */
        val turn: Double,
    )

    /** One earned square at rest: glazed in its people's colours. */
    data class RestTile(val cell: Int, val who: List<String>)

    /** One band of a shared glaze, as a share of the tile's diagonal from its top left corner. */
    data class Band(val from: Double, val to: Double)

    /** Equal lengths of the diagonal, one a person: no share larger. */
    fun bands(n: Int): List<Band> = (0 until max(0, n)).map { Band(it.toDouble() / n, (it + 1).toDouble() / n) }

    /** A small turn per square, the same every time: at most a degree and a half either way. */
    fun turnOf(cell: Int): Double {
        val x = sin(cell * 12.9898 + 4.1414) * 43758.5453
        return ((x - floor(x)) * 2 - 1) * 1.5
    }

    /** The board at rest: every square a person earned, glazed in that title's people's colours; a
     *  square earned twice in the glaze it took last. A room's moment glazes no one. */
    fun restTiles(titles: List<SaidTitle>): List<RestTile> {
        val at = LinkedHashMap<Int, List<String>>()
        for (t in titles.take(MOST)) {
            if (t.title.userIds.isEmpty()) continue
            for (cell in t.title.cells) {
                at.remove(cell)
                at[cell] = t.title.userIds
            }
        }
        return at.map { (cell, who) -> RestTile(cell, who) }
    }

    /** Each square's place in a sweep's order: when it starts, seconds in. */
    private fun starts(cells: List<Int>, p: Pace): Map<Int, Double> {
        val gap = if (cells.size <= 1) 0.0 else min(p.step, p.most / (cells.size - 1))
        return cells.withIndex().associate { (i, c) -> c to i * gap }
    }

    private fun sweep(cells: List<Int>, since: Double, p: Pace): Map<Int, Double> =
        starts(cells, p).mapValues { (_, at) -> easeOut((since - at) / p.rise) }

    /** Every tile on the board at [t]. */
    fun tiles(seq: Sequence, pos: Position, t: Double, reduced: Boolean): List<Tile> {
        if (pos.phase == Phase.REST) {
            val show = if (reduced) clamp01(pos.since / CROSS_IN) else easeOut(min(1.0, pos.since / 0.6))
            val rest = seq.cards.filter { it.kind == CardKind.TITLE }.flatMap { c -> c.cells.map { c.userIds to it } }
            val at = LinkedHashMap<Int, List<String>>()
            for ((who, cell) in rest) if (who.isNotEmpty()) { at.remove(cell); at[cell] = who }
            return at.map { (cell, who) -> Tile(cell, show, 0.0, 1.0, who, 0.0) }
        }
        val card = pos.card
        if (pos.phase == Phase.LEAD || card == null || card.kind != CardKind.TITLE) return emptyList()
        val cells = card.cells.distinct()
        val deed = card.step(Step.DEED) ?: return emptyList()
        val sinceDeed = t - deed.start
        if (cells.isEmpty() || sinceDeed < 0) return emptyList()
        val gapOut = if (pos.phase == Phase.GAP) (if (reduced) 0.0 else 1 - easeOut(pos.progress * 1.4)) else 1.0
        // The landing: the name, or alone, the title.
        val landing = card.steps.last()
        val sinceLand = t - landing.start
        val up = sweep(cells, sinceDeed, LIFT)
        val glazeStart = starts(cells, GLAZE)
        val glazed = sweep(cells, sinceLand, GLAZE)
        // A room's moment names nobody, so it glazes no one.
        val glazes = card.userIds.isNotEmpty()
        return cells.map { cell ->
            val g = when {
                !glazes || sinceLand < 0 -> 0.0
                reduced -> fade(sinceLand, 0.0, CROSS_GLAZE, false)
                else -> glazed[cell] ?: 0.0
            }
            val who = if (g > 0) card.userIds else emptyList()
            if (reduced) {
                Tile(cell, fade(sinceDeed, 0.0, CROSS_IN, false) * gapOut, 0.0, g, who, 0.0)
            } else {
                val u = up[cell] ?: 0.0
                val dropT = if (sinceLand < 0) 0.0 else (sinceLand - (glazeStart[cell] ?: 0.0) - DROP_AT) / DROP_FOR
                val lift = u * (1 - easeIn(dropT))
                Tile(cell, min(1.0, u * 3) * gapOut, lift, g, who, turnOf(cell) * lift)
            }
        }
    }

    // Where the sound goes

    /** The cue points, kept for when the reveal has sound; nothing plays. */
    enum class Cue {
        /** The title lands. */
        IMPACT,
        /** A swell rising into the name. */
        SWELL,
        /** A bell as the name lands. */
        BELL,
        /** A porcelain click as the tiles drop back flush. */
        CLICK,
        /** Bells for the closing line. */
        CLOSE,
    }

    fun cue(seq: Sequence, t: Double): Cue? {
        var cue: Cue? = null
        for (card in seq.cards) {
            if (card.kind == CardKind.TITLE) {
                val title = card.step(Step.TITLE)
                if (!seq.solo && title != null && t >= title.start + IMPACT && t < title.start + IMPACT + 0.6) cue = Cue.IMPACT
                val landing = card.steps.last()
                if (t >= landing.start - 0.95 && t < landing.start) cue = Cue.SWELL
                if (t >= landing.start && t < landing.start + 0.9) cue = if (t >= landing.start + DROP_BUDGET / 2) Cue.CLICK else Cue.BELL
            }
            if (card.kind == CardKind.CLOSING && t >= card.start && t < card.start + 1.2) cue = Cue.CLOSE
        }
        return cue
    }

    // Easing

    fun clamp01(x: Double): Double = if (x.isNaN()) 0.0 else min(1.0, max(0.0, x))
    fun easeOut(x: Double): Double = 1 - (1 - clamp01(x)).pow(3)
    fun easeInOut(x: Double): Double {
        val c = clamp01(x)
        return if (c < 0.5) 4 * c * c * c else 1 - (-2 * c + 2).pow(3) / 2
    }
    /** A drop under gravity: slow to leave, quick to land. */
    private fun easeIn(x: Double): Double {
        val c = clamp01(x)
        return c * c * c
    }
    fun fade(since: Double, at: Double, over: Double, reduced: Boolean): Double =
        if (reduced) (if (since >= at) 1.0 else 0.0) else easeOut((since - at) / over)
    /** A single bump, 0 to 1 and back: up over [up], down over the rest of [over]. */
    fun bump(x: Double, over: Double, up: Double): Double =
        if (x <= 0 || x >= over) 0.0 else if (x < up) easeOut(x / up) else 1 - easeInOut((x - up) / (over - up))
    private fun round(x: Double) = (x * 1e6).roundToLong() / 1e6
}
