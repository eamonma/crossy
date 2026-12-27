// Which of a crew's laid puzzles each title's animal stands on (PROTOCOL.md section 12d, "Puzzles laid out"),
// pinned by vectors/crews/standing.json; the twin of packages/protocol/src/crews/tiles.ts. Pure.

package crossy.crews

/** The number of the puzzle each kind stands on: one of each, on the last of those shown whose rarest title is that
 *  kind. [leads] is each puzzle's, in the order they were laid, and [shown] how many of them are shown. */
fun standingOn(leads: List<String?>, shown: Int = leads.size): Map<String, Int> = buildMap {
    for ((index, kind) in leads.take(shown.coerceAtLeast(0)).withIndex()) if (kind != null) put(kind, index + 1)
}
