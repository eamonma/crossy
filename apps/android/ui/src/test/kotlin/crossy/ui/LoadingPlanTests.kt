package crossy.ui

import crossy.protocol.GameSummary
import crossy.protocol.Role
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// How many loading cards a list draws on its first load (docs/design/loading.md rule 4): the list's
// shape from the last visit, clamped to one screen; a remembered zero draws none; a fixed default
// only when nothing is remembered. The rooms plan fills live first, then solved, then ended (web
// skeletonCount.ts planRoomsShelf, the same order and the same zero-draws-nothing rule).

class LoadingPlanTests {
    private fun game(id: String, completedAt: String? = null, abandonedAt: String? = null) = GameSummary(
        gameId = id,
        name = null,
        role = Role.SOLVER,
        createdAt = "2026-07-01T00:00:00.000Z",
        createdBy = "u1",
        memberCount = 1,
        puzzle = GameSummary.PuzzleRef(puzzleId = "p1", rows = 15, cols = 15, title = null),
        completedAt = completedAt,
        abandonedAt = abandonedAt,
    )

    @Test
    fun theShapeIsTheShelfCountsOfTheLoadedList_loadingRule4() {
        val games = listOf(
            game("a"),
            game("b", completedAt = "2026-07-02T00:00:00.000Z"),
            game("c"),
            game("d", abandonedAt = "2026-07-03T00:00:00.000Z"),
            game("e", completedAt = "2026-07-04T00:00:00.000Z"),
        )
        assertEquals(RoomShelfCounts(live = 2, solved = 2, ended = 1), RoomShelfCounts.of(games))
        assertEquals(RoomShelfCounts(0, 0, 0), RoomShelfCounts.of(emptyList()))
    }

    @Test
    fun nothingRememberedDrawsASmallLiveOnlyDefault_loadingRule4() {
        val plan = LoadingPlan.rooms(remembered = null)
        assertEquals(LoadingPlan.roomsDefault, plan)
        assertEquals(0, plan.solved)
        assertEquals(0, plan.ended)
        assertTrue(plan.live in 1..LoadingPlan.ROOMS_CAP)
    }

    @Test
    fun aRememberedShapeUnderTheCapIsDrawnAsIs_loadingRule4() {
        val shape = RoomShelfCounts(live = 1, solved = 2, ended = 1)
        assertEquals(shape, LoadingPlan.rooms(shape))
    }

    @Test
    fun aRememberedZeroDrawsNone_theEmptyStateLands_loadingRule4() {
        assertEquals(RoomShelfCounts(0, 0, 0), LoadingPlan.rooms(RoomShelfCounts(0, 0, 0)))
        assertEquals(0, LoadingPlan.puzzles(remembered = 0))
    }

    @Test
    fun theCapFillsLiveFirstThenSolvedThenEnded_loadingRule4() {
        assertEquals(RoomShelfCounts(6, 0, 0), LoadingPlan.rooms(RoomShelfCounts(9, 4, 4), cap = 6))
        assertEquals(RoomShelfCounts(2, 4, 0), LoadingPlan.rooms(RoomShelfCounts(2, 7, 3), cap = 6))
        assertEquals(RoomShelfCounts(1, 2, 3), LoadingPlan.rooms(RoomShelfCounts(1, 2, 9), cap = 6))
        // A section the cap leaves at zero draws nothing, its header included.
        assertEquals(0, LoadingPlan.rooms(RoomShelfCounts(5, 0, 3), cap = 5).ended)
    }

    @Test
    fun thePlanNeverPassesTheCap_loadingRule4() {
        for (live in 0..9) for (solved in 0..9) for (ended in 0..9) {
            val plan = LoadingPlan.rooms(RoomShelfCounts(live, solved, ended))
            assertTrue(plan.total <= LoadingPlan.ROOMS_CAP, "$live/$solved/$ended planned to $plan")
        }
    }

    @Test
    fun aNegativeCountReadsAsZero_loadingRule4() {
        assertEquals(RoomShelfCounts(0, 1, 0), LoadingPlan.rooms(RoomShelfCounts(-3, 1, -1)))
        assertEquals(0, LoadingPlan.puzzles(remembered = -2))
    }

    @Test
    fun thePuzzlesPlanIsTheRememberedCountClampedToOneScreen_loadingRule4() {
        assertEquals(LoadingPlan.PUZZLES_DEFAULT, LoadingPlan.puzzles(remembered = null))
        assertEquals(2, LoadingPlan.puzzles(remembered = 2))
        assertEquals(LoadingPlan.PUZZLES_CAP, LoadingPlan.puzzles(remembered = 40))
        assertTrue(LoadingPlan.PUZZLES_DEFAULT <= LoadingPlan.PUZZLES_CAP)
    }

    @Test
    fun loadingLiveCardsSplitAcrossTheWallAsLoadedOnesDo_loadingRule1() {
        // The first FeaturedCount live rooms stand on the featured wall, the rest fall to compact
        // cards: the loading plan splits the same way, so each card lands where its placeholder stood.
        assertEquals(0 to 0, LoadingPlan.featuredSplit(0))
        assertEquals(2 to 0, LoadingPlan.featuredSplit(2))
        assertEquals(FeaturedCount to 0, LoadingPlan.featuredSplit(FeaturedCount))
        assertEquals(FeaturedCount to 2, LoadingPlan.featuredSplit(FeaturedCount + 2))
    }
}
