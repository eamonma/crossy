// The solver-titles display map (design/post-game/TITLES.md; PROTOCOL.md §12; twin of apps/ios
// TitleLadder.swift): the client half of the award ladder. Who won what is decided server-side by the
// engine's TITLE_LADDER (packages/engine/src/titles.ts), the one authority, so no reducer twin exists
// here; this file maps a wire key and its evidence to copy/titles.yaml's messages, the words web, iOS
// and the server's share card read. Each rung passes its evidence the way its message takes it: a count
// to the plural messages, whole seconds as clock digits to the two duration rungs, and nothing to the
// two fixed lines. The labels are frozen in vectors/analysis/title-labels.json, which
// TitleLabelsVectorTests holds this map to.
//
// Forward compatibility is the whole shape: a client MUST ignore an unknown title key (§12, how the
// ladder grows without client lockstep), so `card` answers null for a key it does not know and the
// section simply renders one fewer card. Evidence rides as a count or null (INV-6, never a letter); a
// rung whose expected number did not arrive degrades to the label alone rather than inventing copy.

package crossy.ui

import crossy.ui.copy.Copy

/** One render-ready title card: whose it is, what the title is called, and the claim line that rides
 *  under the name. Twin of the iOS TitleCard. */
data class TitleCard(
    val userId: String,
    /** The title's display name (titles.*.label). */
    val label: String,
    /** The evidence-woven claim (titles.*.detail), or null when the rung cites a number the wire did
     *  not carry. */
    val detail: String?,
)

/** The pinned ladder's keys, in rank order (the TITLES.md ladder table; exactly the engine
 *  TITLE_LADDER's keys). [wire] is the lowercase-kebab key verbatim from the wire, compared exactly
 *  (INV-1). One entry per title, so [TitleLadder.words] is an exhaustive `when` with no fallback that
 *  could hide a missing title. */
enum class TitleKey(val wire: String) {
    SABOTEUR("saboteur"),
    ONE_HIT_WONDER("one-hit-wonder"),
    ICE_BREAKER("ice-breaker"),
    BULLSEYE("bullseye"),
    HEADLINER("headliner"),
    SPRINTER("sprinter"),
    MEDDLER("meddler"),
    MARATHONER("marathoner"),
    QUICK_STARTER("quick-starter"),
    CLOSER("closer"),
    SPECIALIST("specialist"),
    LONG_HAULER("long-hauler"),
    WANDERER("wanderer"),
    SCRIBBLER("scribbler"),
    COLLECTOR("collector"),
    WORKHORSE("workhorse"),
    ;

    companion object {
        /** The key for a wire string, or null for one this build does not know (PROTOCOL.md §12). */
        fun of(wire: String): TitleKey? = entries.firstOrNull { it.wire == wire }
    }
}

/** The pinned ladder's display map, keyed by the wire's title keys. Twin of the iOS TitleLadder. */
object TitleLadder {
    /** The sprinter's window in whole seconds: the engine's BURST_WINDOW_MS (30_000,
     *  packages/engine/src/analysis.ts) over 1000, the window its count was taken over. A test reads
     *  the engine's source so the two cannot drift. */
    const val SPRINTER_WINDOW_SECONDS: Int = 30

    /** The pinned wire keys, in ladder rank order. The wire already orders titles by rank, so this
     *  list pins the map's coverage, not the sort. */
    val keys: List<String> = TitleKey.entries.map { it.wire }

    /** The card for one wire title, or null for an unknown key (skipped silently, PROTOCOL.md §12
     *  forward compatibility). */
    fun card(title: RoomTitle): TitleCard? {
        val key = TitleKey.of(title.key) ?: return null
        val (label, detail) = words(key, title.evidence)
        return TitleCard(userId = title.userId, label = label, detail = detail)
    }

    /** A title's label and its detail line for [evidence], or a null detail when a counted rung's
     *  number did not arrive. The one map from a title to its messages. */
    fun words(key: TitleKey, evidence: Int?): Pair<String, String?> {
        val e = evidence
        return when (key) {
            TitleKey.SABOTEUR -> Copy.titles.saboteur.label to e?.let { Copy.titles.saboteur.detail(count = it) }
            // Evidence: none (the rung cites nothing); the line is the whole claim.
            TitleKey.ONE_HIT_WONDER -> Copy.titles.oneHitWonder.label to Copy.titles.oneHitWonder.detail
            // Evidence: the room's stall in whole seconds, read as a duration (within-sitting active
            // time since the D29 revisit, TITLES.md).
            TitleKey.ICE_BREAKER -> Copy.titles.iceBreaker.label to e?.let { Copy.titles.iceBreaker.detail(time = clock(it)) }
            TitleKey.BULLSEYE -> Copy.titles.bullseye.label to e?.let { Copy.titles.bullseye.detail(count = it) }
            TitleKey.HEADLINER -> Copy.titles.headliner.label to e?.let { Copy.titles.headliner.detail(count = it) }
            TitleKey.SPRINTER -> Copy.titles.sprinter.label to
                e?.let { Copy.titles.sprinter.detail(count = it, seconds = SPRINTER_WINDOW_SECONDS) }
            TitleKey.MEDDLER -> Copy.titles.meddler.label to e?.let { Copy.titles.meddler.detail(count = it) }
            // Evidence: the room's sitting count, floored at 2 by the gate. Two is its own message.
            TitleKey.MARATHONER -> Copy.titles.marathoner.label to e?.let {
                if (it == 2) Copy.titles.marathoner.detailBoth else Copy.titles.marathoner.detail(count = it)
            }
            TitleKey.QUICK_STARTER -> Copy.titles.quickStarter.label to e?.let { Copy.titles.quickStarter.detail(count = it) }
            TitleKey.CLOSER -> Copy.titles.closer.label to e?.let { Copy.titles.closer.detail(count = it) }
            TitleKey.SPECIALIST -> Copy.titles.specialist.label to e?.let { Copy.titles.specialist.detail(count = it) }
            // Evidence: the solver's span in whole seconds, read as a duration.
            TitleKey.LONG_HAULER -> Copy.titles.longHauler.label to e?.let { Copy.titles.longHauler.detail(time = clock(it)) }
            // Evidence: none; the territory is the claim.
            TitleKey.WANDERER -> Copy.titles.wanderer.label to Copy.titles.wanderer.detail
            // writes counts every event, clears included: letters put down, not kept.
            TitleKey.SCRIBBLER -> Copy.titles.scribbler.label to e?.let { Copy.titles.scribbler.detail(count = it) }
            TitleKey.COLLECTOR -> Copy.titles.collector.label to e?.let { Copy.titles.collector.detail(count = it) }
            TitleKey.WORKHORSE -> Copy.titles.workhorse.label to e?.let { Copy.titles.workhorse.detail(count = it) }
        }
    }

    /** Whole seconds as clock digits through the one CrossyUI moment formatter (RoomAnalysis.formatMSS):
     *  "M:SS", hours split out past sixty minutes ("1:01:40"), the digits the Analysis header shows. */
    private fun clock(totalSeconds: Int): String = RoomAnalysis.formatMSS(totalSeconds.toDouble())
}
