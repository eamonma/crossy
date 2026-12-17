// PROTOTYPE, debug builds only. The titles reveal's Anvil (the web prototype's node 1b.1,
// apps/web/src/demo/reveal) on a phone: what the reveal stages and when, how the title lands and
// settles, and what light each square and face takes at a moment. Pure: a clock in, values out.
// The twin of the iOS lab's TitlesAnvil.swift; TitlesAnvilStage.kt draws it.
//
// One title is a delayed reveal: the title, as the award's name; the deed, its squares replaying
// in neutral ink; a held beat; then the name in the person's colour. Nothing before the name says
// who. Every title gets the same steps (ENDGAME-SURFACE.md rule 19). Solo flips it: the name is
// never in doubt, so the title is the reveal, and it stays big.
//
// The anvil: the title falls big from above, overshoots a little and stops dead, and the board
// flinches once. It holds still at least a second, then settles into the caption band as the
// deed's squares light. Under Reduce Motion it is simply there, big, and crossfades into the band.

package crossy.app.titles

import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToLong

object Anvil {
    /** The last square lands this long into the scene's clock. */
    const val LAND = 0.8
    const val BLOOM_UP = 0.35
    const val BLOOM_HOLD = 2.4
    /** The first title: after the finish's bloom and a dimmed hold of 1.5 s. */
    const val FIRST = 0.8 + 2.75 + 1.5
    const val BEAT = 1.0
    const val LATER_BEAT = 0.4
    const val NAME = 1.5
    const val GAP = 0.4
    const val FINALE = LAND + BLOOM_UP + BLOOM_HOLD

    /** A line's reading time: 0.5 s plus its words at 2.8 a second, 1.6 to 4.5 s. */
    fun readFor(text: String?): Double = Reel.readTime(text?.let(Reel::words) ?: 0)

    // The sequence

    enum class Step { TITLE, DEED, BEAT, NAME }
    data class StepSpan(val step: Step, val start: Double, val end: Double)
    enum class CardKind { REVEAL, ROOM, BOWS, CLOSING }

    data class Card(
        val kind: CardKind,
        /** Whom it names: one person, a shared credit's people, the bows, everyone. */
        val userIds: List<String>,
        val cells: List<Int>,
        /** The award's name, the room title or the closing line; null for the bows. */
        val title: String?,
        val deed: String?,
        val atSeconds: Double?,
        val shared: Boolean,
        val start: Double,
        val end: Double,
        val steps: List<StepSpan>,
    ) {
        fun step(s: Step): StepSpan? = steps.firstOrNull { it.step == s }
    }

    data class Sequence(val cards: List<Card>, val restAt: Double, val solo: Boolean, val beat: Double)

    data class Titled(
        val userIds: List<String>,
        val cells: List<Int>,
        val atSeconds: Double,
        val shared: Boolean,
        val name: Sentence,
        val detail: Sentence,
    )

    /** In replay order: by moment; at one moment the shared credit first, then the room's member
     * order (ENDGAME.md 5.9). Never by a count. */
    fun replayOrder(titles: Titles, members: List<String>): List<Titled> {
        fun seat(id: String?) = id?.let { members.indexOf(it) }?.takeIf { it >= 0 } ?: members.size
        val all = titles.credits.map { Titled(listOf(it.userId), it.cells, it.atSeconds, false, it.name, it.detail) } +
            titles.shared.map { Titled(it.userIds, it.cells, it.atSeconds, true, it.name, it.detail) }
        return all.withIndex().sortedWith(
            compareBy<IndexedValue<Titled>> { it.value.atSeconds }
                .thenBy { if (it.value.shared) 0 else 1 }
                .thenBy { seat(it.value.userIds.firstOrNull()) }
                .thenBy { it.index },
        ).map { it.value }
    }

    /** The prototype's own words, not in the catalog. */
    const val BOWS_LEAD = "Also in the room"

    fun sequence(
        room: TitledRoom,
        beat: Double,
        say: (Sentence) -> String? = TitleWords::say,
        closing: (Boolean) -> String = TitleWords::closing,
    ): Sequence {
        val members = room.people.map { it.userId }
        val nameOf = { id: String -> room.person(id)?.name ?: id }
        val solo = members.size == 1
        val cards = mutableListOf<Card>()
        var t = FIRST

        fun push(
            kind: CardKind, userIds: List<String>, cells: List<Int>, title: String?, deed: String?,
            at: Double?, shared: Boolean, steps: List<Pair<Step, Double>>?, length: Double = 0.0,
        ) {
            val start = t
            val spans = mutableListOf<StepSpan>()
            if (steps != null) for ((step, len) in steps) {
                spans += StepSpan(step, round(t), round(t + len))
                t += len
            } else t += length
            cards += Card(kind, userIds, cells, title, deed, at, shared, round(start), round(t), spans)
            t += GAP
        }

        for (title in replayOrder(room.titles, members)) {
            val name = say(title.name)
            val deed = say(title.detail)
            val steps = if (solo) {
                listOf(Step.DEED to readFor(deed), Step.BEAT to beat, Step.TITLE to max(NAME, readFor(name)))
            } else {
                listOf(Step.TITLE to readFor(name), Step.DEED to readFor(deed), Step.BEAT to beat, Step.NAME to NAME)
            }
            push(CardKind.REVEAL, title.userIds, title.cells, name, deed, title.atSeconds, title.shared, steps)
        }
        room.titles.room?.let { r ->
            val name = say(r.name)
            val deed = say(r.detail)
            push(CardKind.ROOM, emptyList(), r.cells, name, deed, r.atSeconds, false, null, readFor("${name ?: ""} ${deed ?: ""}"))
        }
        if (room.titles.bows.isNotEmpty()) {
            val bows = room.titles.bows.sortedBy { members.indexOf(it) }
            push(CardKind.BOWS, bows, emptyList(), null, null, null, false, null, readFor((listOf(BOWS_LEAD) + bows.map(nameOf)).joinToString(" ")))
        }
        val last = closing(solo)
        push(
            CardKind.CLOSING, members, emptyList(), last, null, null, false, null,
            readFor(if (solo) last else (listOf(last) + members.map(nameOf)).joinToString(" ")) + 0.6,
        )
        return Sequence(cards, round(t), solo, beat)
    }

    // Where the reveal is

    enum class Phase { LEAD, CARD, GAP, REST }

    data class Position(
        val phase: Phase,
        val index: Int,
        val card: Card?,
        val step: Step?,
        /** Seconds since the step began (the card, for an end card; the gap, in a gap). */
        val since: Double,
        val progress: Double,
    )

    fun position(seq: Sequence, t: Double): Position {
        val first = seq.cards.firstOrNull()
        if (first == null || t < first.start) {
            return Position(Phase.LEAD, -1, null, null, t, if (first == null) 1.0 else clamp01(t / first.start))
        }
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

    /** Where Next takes the clock from [t]: the next step, the next card, or the rest. */
    fun next(seq: Sequence, t: Double): Double {
        if (t >= seq.restAt) return t
        val marks = seq.cards.flatMap { c -> listOf(c.start) + c.steps.map { it.start } } + seq.restAt
        return marks.firstOrNull { it > t + 1e-6 } ?: seq.restAt
    }

    // Scenes, for one phone

    /** The settings the web prototype stages that a phone is part of. In a room with a TV the
     * phone stays quiet while the TV stages (ENDGAME-SURFACE.md rule 17); remotely it is its own
     * stage; later alone, the same with a shorter beat and no buzz; solo, the title is the reveal. */
    enum class Scene(val label: String) {
        TV("Room with a TV"), REMOTE("Together remotely"), LATER("Later, alone"), SOLO("Solo");

        val beat: Double get() = if (this == LATER) LATER_BEAT else BEAT
        /** Later there is nobody to keep it from; alone there never was. */
        val buzz: Boolean get() = this == TV || this == REMOTE
        val quiet: Boolean get() = this == TV
    }

    data class ScreenView(val pos: Position, val buzz: Boolean, val mine: Boolean)

    fun view(scene: Scene, seq: Sequence, t: Double, owner: String): ScreenView {
        val pos = position(seq, t)
        val named = pos.card?.let { it.kind == CardKind.REVEAL && owner in it.userIds } ?: false
        val landing = if (seq.solo) Step.TITLE else Step.NAME
        return ScreenView(
            pos,
            buzz = scene.buzz && pos.phase == Phase.CARD && pos.step == Step.BEAT && named,
            mine = !seq.solo && named && ((pos.phase == Phase.CARD && pos.step == landing) || pos.phase == Phase.GAP),
        )
    }

    // The anvil's pose

    /** The settle may take this long at most; the anvil's takes 0.55 s. */
    const val SETTLE_BUDGET = 0.6
    const val SETTLE = 0.55
    const val CROSSFADE = 0.45
    /** When the title hits, seconds into its title step, and how long until it is still. */
    const val IMPACT = 0.34
    const val STOP = 0.16
    const val STILL_AT = IMPACT + STOP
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
        /** Reduce Motion's crossfade, 0 all big, 1 all band. */
        val cross: Double,
    ) {
        companion object {
            val BAND = Pose(0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)
        }
    }

    /** When the settle starts, seconds after the card: with the deed. Solo stays big. */
    fun settleAt(card: Card, solo: Boolean): Double? =
        if (solo) null else card.step(Step.DEED)?.let { it.start - card.start }

    /** A title's pose [since] seconds after its card began; its title step at [titleAt], its
     * settle at [settle] (null: it stays big). */
    fun pose(since: Double, titleAt: Double, settle: Double?, reduced: Boolean): Pose {
        val s = since - titleAt
        val q = settle?.let { since - it } ?: -1.0
        if (reduced) {
            val cross = if (q < 0) 0.0 else clamp01(q / CROSSFADE)
            return Pose.BAND.copy(big = if (cross >= 1) 0.0 else 1.0, opacity = if (s >= 0) 1.0 else 0.0, cross = cross)
        }
        if (q >= SETTLE) return Pose.BAND
        val settling = q >= 0
        val p = if (settling) q / SETTLE else 0.0
        val after = s - IMPACT
        val drop = when {
            s < 0 -> FROM
            s < IMPACT -> FROM * (1 - (s / IMPACT).pow(2))
            else -> OVERSHOOT * bump(after, STOP, 0.05)
        }
        val squash = if (after > 0) bump(after, 0.12, 0.03) else 0.0
        return Pose(
            big = 1 - (if (settling) easeInOut(p) else 0.0),
            opacity = if (s < 0) 0.0 else easeOut(s / 0.08),
            drop = drop,
            sx = 1 + 0.03 * squash,
            sy = 1 - 0.06 * squash,
            flinch = if (after > 0) FLINCH * bump(after, 0.26, 0.05) else 0.0,
            cross = 0.0,
        )
    }

    // The lines and the light

    data class Lines(val title: Double, val deed: Double, val name: Double, val beat: Double, val finish: Double)

    fun lines(seq: Sequence, pos: Position, t: Double, reduced: Boolean): Lines {
        val finish = when {
            t < LAND -> 0.0
            reduced -> if (t < FINALE + 0.6) 1.0 else 0.0
            else -> min(easeOut((t - LAND) / 0.6), 1 - easeOut((t - FINALE) / 0.6))
        }
        val card = pos.card ?: return Lines(0.0, 0.0, 0.0, 0.0, finish)
        val out = if (pos.phase == Phase.GAP) (if (reduced) 0.0 else 1 - easeOut(pos.progress * 1.4)) else 1.0
        val since = t - card.start
        if (card.steps.isEmpty()) {
            val up = fade(since, 0.0, 0.5, reduced) * out
            return Lines(up, fade(since, 0.15, 0.5, reduced) * out, up, 1.0, finish)
        }
        fun at(s: Step) = (card.step(s)?.start ?: card.start) - card.start
        val beatSpan = card.step(Step.BEAT)!!
        val beat = clamp01((t - beatSpan.start) / (beatSpan.end - beatSpan.start))
        // The held beat: the words step back while the evidence stays lit, and come up with the name.
        val held = if (pos.step == Step.BEAT) 1 - 0.45 * (if (reduced) 1.0 else easeOut(beat * 2.5)) else 1.0
        return Lines(
            title = fade(since, at(Step.TITLE), 0.55, reduced) * out * held,
            deed = fade(since, at(Step.DEED), 0.45, reduced) * out * held,
            name = if (seq.solo) out else fade(since, at(Step.NAME), 0.32, reduced) * out,
            beat = beat,
            finish = finish,
        )
    }

    /** How far each face is lit in its colour: dark and equal through every title until the name
     * lights one; the end cards light whom they name; the rest lets go. */
    fun faceLight(seq: Sequence, pos: Position, t: Double, reduced: Boolean): (String) -> Double {
        val l = lines(seq, pos, t, reduced)
        return { id ->
            val card = pos.card
            when {
                (pos.phase != Phase.CARD && pos.phase != Phase.GAP) || card == null -> 0.0
                card.kind == CardKind.REVEAL -> if (id in card.userIds) (if (seq.solo) l.title else l.name) else 0.0
                id in card.userIds -> l.name
                card.kind == CardKind.ROOM -> 0.35 * l.title
                else -> 0.0
            }
        }
    }

    /** One square's light: a veil that steps it back, the deed's neutral ink, a person's colour
     * (by whose it is), the finish's gold. */
    data class Light(
        val veil: Double = 0.0,
        val lit: Double = 0.0,
        val who: String? = null,
        val tint: Double = 0.0,
        val gold: Double = 0.0,
        val letter: Boolean = true,
    )

    /** The deed's replay lights the squares in the title's order, about a second for the run; the
     * name's flood takes a third of a second. Reduce Motion lights them all at once. */
    fun sweep(cells: List<Int>, since: Double, reduced: Boolean, step: Double, most: Double, rise: Double): Map<Int, Double> {
        val gap = if (cells.size <= 1) 0.0 else min(step, most / (cells.size - 1))
        return cells.withIndex().associate { (i, cell) ->
            cell to if (reduced) (if (since >= 0) 1.0 else 0.0) else easeOut((since - i * gap) / rise)
        }
    }

    fun light(seq: Sequence, room: TitledRoom, pos: Position, t: Double, reduced: Boolean, dim: Double, tiles: Tiles = Tiles.FLAT): (Int) -> Light {
        val writer = { cell: Int -> room.owners.getOrNull(cell)?.let { room.people.getOrNull(it)?.userId } }
        val lastCell = room.filled.indices.maxByOrNull { room.filled[it] } ?: -1
        fun base(cell: Int) = Light(letter = cell != lastCell || t >= LAND)

        when (pos.phase) {
            Phase.LEAD -> {
                // The finish: the last square lands, the board blooms gold, lifts, and steps back.
                val up = if (reduced) (if (t >= LAND) 1.0 else 0.0) else easeOut((t - LAND) / BLOOM_UP)
                val lift = if (reduced) (if (t >= FINALE) 1.0 else 0.0) else easeOut((t - FINALE) / 0.6)
                val gold = if (t < LAND) 0.0 else 0.36 * up * (1 - lift)
                val veil = if (reduced) (if (t >= FINALE) dim else 0.0) else dim * easeOut((t - FINALE) / 1.2)
                return { cell ->
                    val last = if (cell == lastCell && t >= LAND && !reduced) max(0.0, 1 - (t - LAND) / 0.5) else 0.0
                    base(cell).copy(gold = gold, veil = veil, lit = last)
                }
            }
            Phase.REST -> {
                val k = if (reduced) 1.0 else easeOut(pos.since / 0.9)
                val titled = mutableMapOf<Int, String>()
                for (c in seq.cards) if (c.kind == CardKind.REVEAL) for (cell in c.cells) {
                    titled[cell] = writer(cell)?.takeIf { it in c.userIds } ?: c.userIds.first()
                }
                // Under Glaze the earned squares are glazed tiles, so the board under them stays plain.
                val glaze = tiles == Tiles.GLAZE
                return { cell ->
                    val who = titled[cell]
                    if (who != null && !glaze) base(cell).copy(who = who, tint = 0.55 * k, veil = dim * (1 - k))
                    else base(cell).copy(veil = dim * (1 - k) + 0.25 * k)
                }
            }
            else -> Unit
        }

        val card = pos.card!!
        val since = t - card.start
        val gapOut = if (pos.phase == Phase.GAP) (if (reduced) 0.0 else 1 - easeOut(pos.progress * 1.4)) else 1.0
        when (card.kind) {
            CardKind.ROOM -> {
                val up = fade(since, 0.0, 0.6, reduced) * gapOut
                val own = card.cells.toSet()
                return { cell ->
                    val who = writer(cell)
                    // Under Glaze its squares rise as bisque tiles out of dark sockets, in no one's colour.
                    if (tiles == Tiles.GLAZE && cell in own) base(cell).copy(veil = Glaze.SOCKET)
                    else base(cell).copy(who = who, tint = if (who != null) 0.4 * up else 0.0, lit = if (cell in own) 0.25 * up else 0.0, veil = dim * (1 - up))
                }
            }
            CardKind.CLOSING -> {
                val up = fade(since, 0.0, 0.6, reduced)
                val keep = if (pos.phase == Phase.GAP) 1 - pos.progress * 0.2 else 1.0
                return { cell ->
                    val who = writer(cell)
                    base(cell).copy(who = who, tint = if (who != null) 0.45 * up * keep else 0.0, veil = dim * (1 - up))
                }
            }
            CardKind.BOWS -> return { cell -> base(cell).copy(veil = dim) }
            CardKind.REVEAL -> Unit
        }

        val deed = card.step(Step.DEED)!!
        val landing = card.steps.last()
        val own = card.cells.toSet()
        val lit = sweep(card.cells, t - deed.start, reduced, 0.12, 0.9, 0.22)
        val flooded = sweep(card.cells, t - landing.start, reduced, 0.05, 0.32, 0.18)
        // A shared credit's squares flood in whoever of them wrote each one.
        fun colourOf(cell: Int) = writer(cell)?.takeIf { it in card.userIds } ?: card.userIds.firstOrNull()
        val deeper = if (pos.step == Step.BEAT && !reduced) dim + (1 - dim) * 0.15 * pos.progress else dim
        return { cell ->
            if (cell !in own) {
                base(cell).copy(veil = if (pos.step == Step.BEAT) deeper else dim)
            } else if (tiles == Tiles.GLAZE) {
                // The deed's squares are tiles (Glaze): the board under them is the socket each rose out
                // of, dark, with no light and no colour of its own.
                base(cell).copy(veil = if (t >= deed.start && pos.phase == Phase.CARD) Glaze.SOCKET else dim)
            } else {
                val l = (lit[cell] ?: 0.0) * gapOut
                if (seq.solo) {
                    // Alone the name is never in doubt: the deed replays in the solver's colour.
                    base(cell).copy(who = colourOf(cell), tint = l, veil = dim * (1 - l))
                } else {
                    val f = (if (t >= landing.start) flooded[cell] ?: 0.0 else 0.0) * gapOut
                    val back = if (pos.phase == Phase.GAP) dim * (1 - gapOut) else 0.0
                    base(cell).copy(lit = l * (1 - f), who = if (f > 0) colourOf(cell) else null, tint = f, veil = max(back, dim * (1 - l)))
                }
            }
        }
    }

    // Where the sound goes

    /** Prototype strings, not in the catalog: the visible cue labels, since no sound plays. */
    object Cue {
        const val IMPACT_LABEL = "Cue: the title lands (no sound yet)"
        const val RISE = "Cue: swell, rising into the name"
        const val LAND_LABEL = "Cue: bell, the name lands"
        const val CLICK = "Cue: porcelain click, the glazed squares drop back flush"
        const val CLOSE = "Cue: bells, the closing line"
        const val SILENT = "Silent"
    }

    fun cue(seq: Sequence, t: Double, tiles: Tiles = Tiles.FLAT): String? {
        var label: String? = null
        for (card in seq.cards) {
            if (card.kind == CardKind.REVEAL) {
                val title = card.step(Step.TITLE)
                if (!seq.solo && title != null && t >= title.start + IMPACT && t < title.start + IMPACT + 0.6) label = Cue.IMPACT_LABEL
                val landing = card.steps.last()
                if (t >= landing.start - 0.95 && t < landing.start) label = Cue.RISE
                // Glaze: the bell lands the name, then the porcelain click as the squares drop back flush.
                if (t >= landing.start && t < landing.start + 0.9) {
                    label = if (tiles == Tiles.GLAZE && t >= landing.start + Glaze.DROP_BUDGET / 2) Cue.CLICK else Cue.LAND_LABEL
                }
            }
            if (card.kind == CardKind.CLOSING && t >= card.start && t < card.start + 1.2) label = Cue.CLOSE
        }
        return label
    }

    // The lab's choices

    /** How the deed's squares are drawn: Anvil's flat light on the board, or Glaze's porcelain tiles. */
    enum class Tiles { FLAT, GLAZE }

    /** Read from the lab's intent extras. Faces: the room's faces under the band, off unless asked.
     * Glaze is approved, so its tiles are on unless asked for Anvil's flat squares. */
    data class Options(val scene: Scene, val faces: Boolean, val tiles: Tiles = Tiles.GLAZE) {
        companion object {
            fun read(scene: String?, faces: Boolean?, glaze: Boolean? = null): Options = Options(
                Scene.entries.firstOrNull { it.name.lowercase() == scene } ?: Scene.REMOTE,
                faces ?: false,
                if (glaze == false) Tiles.FLAT else Tiles.GLAZE,
            )
        }
    }

    // Easing

    fun clamp01(x: Double) = min(1.0, max(0.0, x))
    fun easeOut(x: Double) = 1 - (1 - clamp01(x)).pow(3)
    fun easeInOut(x: Double): Double {
        val c = clamp01(x)
        return if (c < 0.5) 4 * c * c * c else 1 - (-2 * c + 2).pow(3) / 2
    }
    fun fade(since: Double, at: Double, over: Double, reduced: Boolean) =
        if (reduced) (if (since >= at) 1.0 else 0.0) else easeOut((since - at) / over)
    /** A single bump, 0 to 1 and back: up over [up], down over the rest of [over]. */
    fun bump(x: Double, over: Double, up: Double): Double =
        if (x <= 0 || x >= over) 0.0 else if (x < up) easeOut(x / up) else 1 - easeInOut((x - up) / (over - up))
    private fun round(x: Double) = (x * 1e6).roundToLong() / 1e6
}
