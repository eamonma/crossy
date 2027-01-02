// Where everything on a strip is: what each board has, and what is there at a given millisecond. A change holds from its
// board on, until a later board changes the same property.
package crossy.boards

/** A thing on a board, or at one moment. What is drawn for it is found by its [id]. */
data class ThingAt(
    val id: String,
    val shown: Double,
    val way: Way,
    val state: Double,
    val strength: Double,
    val colors: BoardColors?,
    val frame: ArtFrame,
)

/** A square, and how far its letter has gone or how brightly it shines. */
data class SquareAt(val cell: Int, val p: Double)

data class BoardMoment(
    /** The board that is there, or on its way. */
    val k: Int,
    /** What is there, the lowest first. */
    val things: List<ThingAt>,
    val dark: Double,
    val gone: List<SquareAt>,
    val lit: List<SquareAt>,
)

/** All that is on one board, its own and what holds from the boards before. */
data class BoardOn(
    val things: List<ThingAt>,
    /** The maker's words for each of them. */
    val alts: List<String?>,
    val dark: Double,
    val gone: List<Int>,
    val lit: List<Int>,
    /** What the letters that shine spell. */
    val line: String?,
)

/** How long a board takes to come, where nothing says. */
private const val PLAIN_MS = 1000.0
private val StripBoard.takes: Double get() = ms ?: PLAIN_MS

/** The whole of it, in ms. */
val Strip.length: Double get() = boards.drop(1).sumOf { it.takes + (it.hold ?: 0.0) }

fun Strip.board(k: Int): BoardOn {
    val there = things.mapNotNull { thing -> held(thing, k).let { held -> held.thing(thing.id)?.let { it to held.alt } } }
    val lit = lastSaid(k) { it.lit }
    return BoardOn(
        things = there.map { it.first }, alts = there.map { it.second }, dark = lastSaid(k) { it.dark }?.to ?: 0.0,
        gone = lastSaid(k) { it.gone }?.cells.orEmpty(), lit = lit?.cells.orEmpty(),
        line = lit?.line?.takeIf { lit.cells.isNotEmpty() },
    )
}

/** Where everything is, [ms] after the strip began. */
fun Strip.moment(ms: Double, grid: SquareGrid): BoardMoment {
    var k = 0
    var from = 0.0
    // The board whose time it is: on its way until `ms` of its own, and then there until `hold` is over.
    while (k < boards.lastIndex && ms > from) {
        k += 1
        val whole = boards[k].takes + (boards[k].hold ?: 0.0)
        if (k == boards.lastIndex || ms <= from + whole) break
        from += whole
    }
    val takes = boards[k].takes
    return if (k == 0 || ms - from >= takes) still(k) else between(k, (ms - from) / takes, grid)
}

private const val LESS_MOTION_MS = 600.0

/** Where somebody asks for less motion: how solid the last board is over the first. Nothing else changes. */
fun lessMotion(ms: Double): Double = gentle((ms / LESS_MOTION_MS).coerceIn(0.0, 1.0))

private fun Strip.still(k: Int): BoardMoment {
    val board = board(k)
    fun whole(cells: List<Int>) = cells.map { SquareAt(it, 1.0) }
    return BoardMoment(k, board.things, board.dark, whole(board.gone), whole(board.lit))
}

/** The board at [k] is [p] of its way here. */
private fun Strip.between(k: Int, p: Double, grid: SquareGrid): BoardMoment {
    val board = boards[k]
    fun <Said> said(at: Int, what: (StripBoard) -> Said?): Said? = lastSaid(at, what)
    return BoardMoment(
        k = k,
        things = things.mapNotNull { between(held(it, k - 1).thing(it.id), held(it, k), it.id, board.things[it.id], p) },
        dark = lerp(
            said(k - 1) { it.dark }?.to ?: 0.0, said(k) { it.dark }?.to ?: 0.0, gentle((board.dark?.changes ?: Part.WHOLE).along(p)),
        ),
        gone = between(said(k - 1) { it.gone }?.cells.orEmpty(), said(k) { it.gone }?.cells.orEmpty(), board.gone, p, grid),
        lit = between(said(k - 1) { it.lit }?.cells.orEmpty(), said(k) { it.lit }?.cells.orEmpty(), board.lit, p, grid),
    )
}

/** What the last board up to [k] says of the letters or the light. The first never says any of it. */
private fun <Said> Strip.lastSaid(k: Int, what: (StripBoard) -> Said?): Said? =
    (k downTo 1).firstNotNullOfOrNull { what(boards[it]) }

// MARK: Things

/** What has been said of a thing by some board, whether or not it is there. */
private data class Held(
    val shown: Double = 0.0,
    val way: Way = Way.ONCE,
    val state: Double = 0.0,
    val strength: Double = 1.0,
    val colors: BoardColors? = null,
    val frame: ArtFrame? = null,
    val alt: String? = null,
) {
    fun then(said: ThingChange): Held = Held(
        said.shown ?: shown, said.way ?: way, said.state ?: state, said.strength ?: strength, said.colors ?: colors,
        said.frame ?: frame, said.alt ?: alt,
    )

    /** Null for one that is not there. */
    fun thing(id: String): ThingAt? =
        if (shown > 0 && frame != null) ThingAt(id, shown, way, state, strength, colors, frame) else null
}

private fun Strip.held(thing: Thing, k: Int): Held = (0..k).fold(Held()) { held, i ->
    val said = boards[i].things[thing.id] ?: return@fold held
    // What the first board says that is never on it: it would take a letter, or tell of the end.
    val isOnIt = i > 0 || said.shown == null
    held.then(if (isOnIt) said else said.copy(shown = if (said.shown!! > 0 && thing.over != Thing.Over.LETTERS) 1.0 else 0.0))
}

private fun between(before: ThingAt?, held: Held, id: String, said: ThingChange?, p: Double): ThingAt? {
    val q = (said?.changes ?: Part.WHOLE).along(p)
    val moved = (said?.moves ?: said?.changes ?: Part.WHOLE).along(p)
    val after = held.thing(id)
    val shown = lerp(before?.shown ?: 0.0, after?.shown ?: 0.0, q)
    if (shown <= 0) return null
    // What goes, goes as it was. What comes is as it will be, its own way still to go.
    if (after == null) return before?.copy(shown = shown, way = held.way)
    if (before == null) return after.copy(shown = shown, state = after.state * moved)
    val t = gentle(q)
    val (a, b) = before.frame to after.frame
    return after.copy(
        shown = shown, state = lerp(before.state, after.state, moved), strength = lerp(before.strength, after.strength, t),
        colors = mixed(before.colors, after.colors, q),
        frame = if (a == b) a else ArtFrame(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.w, b.w, t), lerp(a.h, b.h, t)),
    )
}

// MARK: Squares

/** Where some go and some come, the going has this much of the time. */
private const val GOING = 0.25

private fun between(was: List<Int>, now: List<Int>, said: SquaresChange?, p: Double, grid: SquareGrid): List<SquareAt> {
    val q = (said?.changes ?: Part.WHOLE).along(p)
    val stayed = was.intersect(now.toSet())
    val leaving = was.filter { it !in stayed }
    val coming = now.filter { it !in stayed }
    val isBoth = leaving.isNotEmpty() && coming.isNotEmpty()
    val gone = (if (isBoth) q / GOING else q).coerceIn(0.0, 1.0)
    val come = (if (isBoth) (q - GOING) / (1 - GOING) else q).coerceIn(0.0, 1.0)
    val turns = coming.withIndex().associate { (i, cell) -> cell to i }
    val there = now.map { cell -> SquareAt(cell, turns[cell]?.let { grid.listed(coming, it, said?.way, come) } ?: 1.0) }
    return (there + leaving.map { SquareAt(it, 1 - gentle(gone)) }).filter { it.p > 0 }
}
