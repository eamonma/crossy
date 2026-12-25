package crossy.ui.plan

import crossy.protocol.LimitName
import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.Usage
import crossy.protocol.UsedPuzzle

/** A server for the plan's tests: it answers what the test set, and keeps what it was asked. */
internal class PlanStandIn : PlanPort {
    val calls = ArrayList<String>()
    var answer: Usage? = PlanMade.usage()
    var closes = true

    /** Runs after an answer is chosen and before it is given, to do something meanwhile. */
    var before: suspend (String) -> Unit = {}

    override suspend fun usage(): Usage? {
        calls += "usage"
        val chosen = answer
        before("usage")
        return chosen
    }

    override suspend fun closeCard(): Boolean {
        calls += "close"
        before("close")
        return closes
    }

    val reads: Int get() = calls.count { it == "usage" }
    val closings: Int get() = calls.count { it == "close" }
}

internal object PlanMade {
    val mask = listOf("..#", "...", "#..")
    fun puzzles(count: Int): List<UsedPuzzle> = List(count) { UsedPuzzle("g$it", "Puzzle $it", mask) }
    fun usage(
        plan: Plan = Plan.DELUXE, count: Int = 5, hours: Int = 24, left: Int = 5, resetsAt: String? = null,
        puzzles: List<UsedPuzzle>? = emptyList(), card: Boolean = false,
    ) = Usage(plan, listOf(LimitUsage(LimitName.SLOP_PUZZLES, count, hours, left, resetsAt, lastUsedAt = null, puzzles)), card)
}
