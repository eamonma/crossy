// An account's own plan, to that account alone (PROTOCOL.md section 12f): the Kotlin twin of
// packages/protocol/src/plans/wire.ts, read as read.ts beside it reads it. A limit this build has no name
// for is left out, and so is a puzzle that does not read. A plan it has no name for is no answer.
//
// INV-6: the owner may not have solved these puzzles yet. No type here has a field for a letter, a clue or
// the words, and a pattern holding anything but squares is no pattern.

package crossy.protocol

public enum class Plan(public val wire: String) {
    FREE("free"),
    DELUXE("deluxe"),
}

public enum class LimitName(public val wire: String) {
    SLOP_PUZZLES("slopPuzzles"),
}

/** `GET /me/usage`. */
public data class Usage(
    val plan: Plan,
    /** Every limit on something the account can reach. Empty when there is none, and then no plan is shown. */
    val limits: List<LimitUsage>,
    /** The card that says the plan is now Deluxe is still to be shown. */
    val card: Boolean,
) {
    public companion object : ReceivedBody<Usage>("Usage", ::readUsage)
}

/** So many of a thing in a window of so many hours, which opens with the first use, and what is left. */
public data class LimitUsage(
    val name: LimitName,
    val count: Int,
    val hours: Int,
    val left: Int,
    /** When the whole count is back. Null until the first use. */
    val resetsAt: String?,
    /** The last use in this window. */
    val lastUsedAt: String?,
    /** The puzzles this window's uses made, oldest first, or null for a thing that makes none. One that was
     *  stopped, or is being made, is used and is not here. */
    val puzzles: List<UsedPuzzle>?,
)

/** A puzzle and the game to open. Its title is what its owner typed, or was made of it, so it is not
 *  printed (INV-S11). */
public data class UsedPuzzle(
    val gameId: String,
    val title: String?,
    /** `#` a black square and `.` a white one, a string for each row. */
    val mask: List<String>,
) {
    override fun toString(): String = "UsedPuzzle"
}

private fun readUsage(o: JsonRead) = Usage(
    plan = o.string("plan").let { plan -> Plan.entries.firstOrNull { it.wire == plan } } ?: o.wrong("plan", "no plan of ours"),
    limits = o.rows("limits", ::readLimit),
    card = o.bool("card"),
)

private fun readLimit(o: JsonRead): LimitUsage {
    fun count(key: String) = o.int(key).also { if (it < 0) o.wrong(key, "not a count") }
    return LimitUsage(
        name = o.string("name").let { name -> LimitName.entries.firstOrNull { it.wire == name } } ?: o.wrong("name", "no limit of ours"),
        count = count("count"),
        hours = count("hours"),
        left = count("left"),
        resetsAt = o.timeOrNull("resetsAt"),
        lastUsedAt = o.timeOrNull("lastUsedAt"),
        puzzles = o.rowsOrNull("puzzles", ::readUsedPuzzle),
    )
}

private fun readUsedPuzzle(o: JsonRead): UsedPuzzle {
    val mask = o.strings("mask")
    val cols = mask.firstOrNull()?.length ?: 0
    if (cols == 0 || !isMask(mask, mask.size, cols)) o.wrong("mask", "not a pattern")
    return UsedPuzzle(o.string("gameId"), o.stringOrNull("title"), mask)
}
