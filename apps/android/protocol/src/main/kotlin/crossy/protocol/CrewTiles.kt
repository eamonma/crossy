// A crew's solved puzzles laid out round its table (PROTOCOL.md section 12d, "Puzzles laid out"): the Kotlin twin
// of `CrewTiles` in packages/protocol/src/crews/wire.ts, read as read.ts beside it reads one.
//
// INV-6: this is read by people who were not in the rooms. It has colours, squares and an order, and no field for a
// letter, a clue or a room's code. `at` and `places` are for an app from before stones, and are not read.

package crossy.protocol

/** A laid puzzle as a stone of its own size, `cols` by `rows` squares from its top left one. A square of a
 *  crossword is one unit, and the middle of the table's own square is 0, 0. */
public data class CrewStone(
    /** From 1, in the order they were solved, with none left out. One from before some of the others that joins the
     *  crew has each after it counted one higher, and one taken out has each counted one lower. */
    val number: Int,
    val x: Int,
    val y: Int,
    val cols: Int,
    val rows: Int,
    /** Which puzzle it is, since another may come to lie under the same number in the same place. Null from a server
     *  that does not say. */
    val gameId: String? = null,
)

private fun readCrewStone(o: JsonRead) =
    CrewStone(o.int("number"), o.int("x"), o.int("y"), o.int("cols"), o.int("rows"), o.stringOrNull("gameId"))

/** One solved puzzle, laid. */
public data class CrewTile(
    val number: Int,
    /** Its top left square on the floor. Null from a server that has no stones. */
    val stone: Place?,
    val face: CrewPuzzleFace,
    val solve: CrewSolve,
    val completedAt: String,
    /** The caller has a seat in the room and can go in. */
    val open: Boolean,
    /** In the order of their first square. */
    val people: List<Painter>,
    /** Row by row, an index into [people]. Null for a black square and for one nobody is known to have placed. */
    val squares: List<Int?>,
    /** The squares in the order they were placed. */
    val order: List<Int>,
    val lead: Lead?,
) {
    public data class Place(val x: Int, val y: Int)

    /** Somebody who placed a square, or whom its title is for. */
    public data class Painter(
        /** Null for someone with no chair in the crew. They are not named. */
        val userId: String?,
        /** The colour they wore in that room, or null when nothing says. */
        val slot: Int?,
    )

    /** The rarest title of its room. */
    public data class Lead(
        /** A title's kind. A string, since an app may be older than the kind. */
        val kind: String,
        /** Who it is for, as indexes into [people]. Empty for a moment of the whole room. */
        val by: List<Int>,
        /** The last square of what they did. Null for a title with no squares. */
        val cell: Int?,
    )
}

private fun readCrewTile(o: JsonRead): CrewTile {
    val face = readCrewPuzzleFace(o)
    // Whole, and not row by row: a square is an index into these.
    val people = o.all("people") { row ->
        CrewTile.Painter(row.stringOrNull("userId"), row.intOrNull("slot")?.also { if (it !in 0 until 12) row.wrong("slot", "not a colour") })
    }
    val all = 0 until face.rows * face.cols
    val squares = o.intsWithNulls("squares")
    if (squares.size != all.count() || squares.any { it != null && it !in people.indices }) o.wrong("squares", "not its people's")
    val order = o.ints("order")
    if (order.any { it !in all }) o.wrong("order", "not its squares")
    return CrewTile(
        number = o.int("number").also { if (it < 1) o.wrong("number", "not from 1") },
        stone = o.bodyOrNull("stone") { CrewTile.Place(it.int("x"), it.int("y")) },
        face = face, solve = readCrewSolve(o), completedAt = o.time("completedAt"), open = o.bool("open"),
        people = people, squares = squares, order = order,
        lead = o.bodyOrNull("lead") { lead ->
            CrewTile.Lead(lead.string("kind"), lead.ints("by"), lead.intOrNull("cell")).also {
                if (it.by.any { who -> who !in people.indices }) lead.wrong("by", "not its people")
                if (it.cell != null && it.cell !in all) lead.wrong("cell", "not its square")
            }
        },
    )
}

/** `GET /crews/{id}/tiles`: solved puzzles where they lie, the last solved first, fifty at a time. */
public data class CrewTiles(
    val tiles: List<CrewTile>,
    /** Every tile as a stone, those of other pages too, in the order of their numbers. Null from a server that has
     *  none: there is then no floor to draw. */
    val stones: List<CrewStone>?,
    /** Pass it as `before` for the next page. Null on the last. */
    val nextBefore: Int?,
) {
    public companion object : ReceivedBody<CrewTiles>("CrewTiles", { o ->
        CrewTiles(o.rows("tiles", ::readCrewTile), o.rowsOrNull("stones", ::readCrewStone), o.intOrNull("nextBefore"))
    })
}
