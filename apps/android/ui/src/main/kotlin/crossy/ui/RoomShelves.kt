// The rooms list's shelf split (main 760e6e4, #234): live rooms lead, then solved, then
// host-ended, each gathered trailing. Twin of web homeData.partitionRooms and iOS
// RoomCardModel.shelved; the Android list classifies the wire GameSummary directly rather than a
// UI model, so the predicates and the partition live here as pure functions of one row. Kept out
// of the composables so the shelf logic is a plain JVM unit test (no device), the same posture as
// CellFill and GridGeometry.

package crossy.ui

import crossy.protocol.GameSummary

/** True when the game completed: the fact the trailing "Solved" shelf gathers on (§12). Null
 *  (ongoing, or an abandoned game that never completed) reads as not solved. */
val GameSummary.isCompleted: Boolean get() = completedAt != null

/** True when a host ended the game: the fact the trailing "Ended" shelf gathers on (§12). Mutually
 *  exclusive with [isCompleted] (a terminal room is one or the other, never both), so an abandoned
 *  room gathers into "Ended" rather than sitting in the live shelf its null completion once left it. */
val GameSummary.isAbandoned: Boolean get() = abandonedAt != null

/** True when the game is terminal (solved or ended): both dim the silhouette and read finished,
 *  the quiet the two trailing shelves share. Neither is ever in the live flow. */
val GameSummary.isTerminal: Boolean get() = isCompleted || isAbandoned

/** The three shelves the rooms list renders, in render order (live, then solved, then ended). An
 *  empty group draws no header, so an all-live shelf carries no trailing sections. */
data class RoomShelves(
    val live: List<GameSummary>,
    val solved: List<GameSummary>,
    val ended: List<GameSummary>,
)

/**
 * Split rooms into the three shelves (the web's grammar, Home.tsx GamesList): a game is classified
 * by its mutually exclusive terminal timestamps (§12): completedAt into `solved`, abandonedAt into
 * `ended`, neither into `live`. The partition PRESERVES the input order within each group and never
 * re-sorts, so the caller's activity order carries through and appended pages stay stable (§12
 * pagination: pages are createdAt-bounded and appended, never globally re-sorted, so a terminal
 * room from a deeper page lands after the earlier terminal rooms within its section). Pure and
 * non-mutating.
 */
fun partitionRooms(games: List<GameSummary>): RoomShelves {
    val live = ArrayList<GameSummary>()
    val solved = ArrayList<GameSummary>()
    val ended = ArrayList<GameSummary>()
    for (game in games) {
        when {
            game.isCompleted -> solved.add(game)
            game.isAbandoned -> ended.add(game)
            else -> live.add(game)
        }
    }
    return RoomShelves(live, solved, ended)
}

/**
 * Order rooms by when they were last touched, most recent first, matching the server's within-page
 * order (PROTOCOL.md §12). Twin of iOS `RoomCardModel.orderedByActivity`. The sort key is
 * `lastActivityAt ?? createdAt` (COALESCE): creating a room is its first activity, so a freshly
 * created unplayed room sorts by its `createdAt`, right where a room played at that instant would
 * sit, not below every played room. Ties on the coalesced key fall back to `createdAt`, then
 * `gameId`, so the order is total and stable. The server already sends the page in this order;
 * sorting again is belt-and-suspenders and never fights the server since the rule is identical.
 * Timestamps are ISO 8601 UTC in the one server format, so a lexicographic compare is chronological
 * (no date parsing in the view layer). Applied WITHIN a page and never across pages: pages are
 * createdAt-bounded and appended in order, so a global re-sort would break the documented "first
 * page fully activity-ordered, deeper pages stable" (§12). Pure and non-mutating.
 */
fun orderedByActivity(games: List<GameSummary>): List<GameSummary> =
    games.sortedWith(
        // COALESCE(lastActivityAt, createdAt): a never-played room keys on its creation time. All
        // three keys descend (more recent first), so a single reversed comparator over the triple
        // is the total, stable order.
        compareByDescending<GameSummary> { it.lastActivityAt ?: it.createdAt }
            .thenByDescending { it.createdAt }
            .thenByDescending { it.gameId },
    )

/** The Rooms home's shelves (iOS HomeShelves, web homeShelves): live rooms lead; solves of the last
 *  seven days stand on a rail, newest solve first, at most [RecentCap]; older solves fold into a
 *  compact list; ended rooms gather behind one disclosure. A room with an unreadable completion time
 *  sorts as oldest. Pure. */
data class HomeShelves(
    val live: List<GameSummary>,
    val recent: List<GameSummary>,
    val archive: List<GameSummary>,
    val ended: List<GameSummary>,
)

/** At most this many recent solves stand on the rail. */
internal const val RecentCap = 4

private const val RecentWindowSeconds = 7L * 86_400L

fun homeShelves(games: List<GameSummary>, now: java.time.Instant): HomeShelves {
    val groups = partitionRooms(games)
    val solved = groups.solved
        .map { it to (instant(it.completedAt) ?: java.time.Instant.MIN) }
        .sortedByDescending { it.second }
    val cutoff = now.minusSeconds(RecentWindowSeconds)
    val recent = solved.take(RecentCap).takeWhile { it.second >= cutoff }.map { it.first }
    val archive = solved.drop(recent.size).map { it.first }
    return HomeShelves(groups.live, recent, archive, groups.ended)
}

/** The featured wall's split of the live rooms: up to [FeaturedCount] cells, or one row of two when
 *  the recent rail follows (iOS FeaturedWall.split). The rest fall to compact rows. */
fun <T> featuredSplit(live: List<T>, hasRecent: Boolean): Pair<List<T>, List<T>> {
    val limit = if (hasRecent) 2 else FeaturedCount
    return live.take(limit) to live.drop(limit)
}

/** The link Copy invite copies, null where the card offers none (iOS RoomCardModel.inviteLink). It
 *  stands on a live room you are alone in: a room still waiting for its people, whether or not you
 *  have started typing. A solved or ended room invites no one (INV-4), and an older server that sends
 *  no code leaves nothing to share (PROTOCOL.md §14). */
fun GameSummary.inviteLink(host: String): String? {
    if (isTerminal || memberCount != 1) return null
    return ShareInvite.url(host, inviteCode)
}

/** An ISO 8601 instant off the wire, or null when it does not parse. */
internal fun instant(value: String?): java.time.Instant? =
    value?.let { runCatching { java.time.Instant.parse(it) }.getOrNull() }
