// Made-up plans for the crews lab, debug builds only.

package crossy.app

import crossy.protocol.LimitName
import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.Usage
import crossy.protocol.UsedPuzzle
import crossy.ui.plan.PlanPort
import java.time.Instant
import kotlinx.coroutines.awaitCancellation

internal class FixturePlan(private val state: String) : PlanPort {
    private var card = state == "new"

    override suspend fun usage(): Usage? {
        val puzzles = listOf(UsedPuzzle("g1", "Coo d'État", NINE), UsedPuzzle("g2", null, SEVEN))
        fun limit(count: Int, hours: Int, left: Int, made: List<UsedPuzzle>) = LimitUsage(
            LimitName.SLOP_PUZZLES, count, hours, left,
            resetsAt = if (left == count) null else Instant.now().plusSeconds(hours * 3600L - 7_000).toString(),
            lastUsedAt = null, puzzles = made,
        )
        return when (state) {
            "loading" -> awaitCancellation()
            "failed", "none" -> null
            "regular" -> Usage(Plan.FREE, listOf(limit(2, 720, 1, puzzles.take(1))), card = false)
            "used" -> Usage(Plan.FREE, listOf(limit(2, 720, 0, puzzles.take(1))), card = false)
            "bar" -> Usage(Plan.DELUXE, listOf(limit(24, 24, 17, puzzles)), card = false)
            "new" -> Usage(Plan.DELUXE, listOf(limit(5, 24, 5, emptyList())), card)
            else -> Usage(Plan.DELUXE, listOf(limit(5, 24, 2, puzzles)), card = false)
        }
    }

    override suspend fun closeCard(): Boolean {
        card = false
        return true
    }

    private companion object {
        val NINE = listOf("....#....", "....#....", "....#....", "........#", "###...###", "#........", "....#....", "....#....", "....#....")
        val SEVEN = listOf("##...##", "#.....#", ".......", ".......", ".......", "#.....#", "##...##")
    }
}
