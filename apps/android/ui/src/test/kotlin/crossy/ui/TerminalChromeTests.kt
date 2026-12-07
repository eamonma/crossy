// The solved room's one rule for who solved it (copy/completion.yaml completion.solved, copy/room.yaml
// room.clock.solved): `company` is solo when exactly one person solved squares, together otherwise. The
// count is the analysis bundle's distinct first-correct owners once it has loaded; before that, or
// when it is absent, the frozen stats' participantCount, the distinct users with an accepted cell
// mutation (PROTOCOL.md §4: writers, not members or spectators). Web and iOS apply the same rule. The
// removed and ended lines read common.removedByHost and copy/room.yaml at their call sites (KickedExit,
// AbandonedNotice), held there by RoomCopyRatchetTests.
package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class TerminalChromeTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val ids = listOf("ada", "grace", "ben", "eve", "finn", "gus")

    private fun bundle(solvers: Int, squares: Int = 12) = RoomAnalysis(
        owners = (0 until if (solvers == 0) 0 else squares).associateWith { ids[it % solvers] },
        momentum = RoomMomentum(65.0, List(40) { 0.0 }),
        turningPoint = null,
        titles = emptyList(),
    )

    private val counts = listOf<Int?>(null, 0, 1, 2, 6)

    private fun expected(count: Int?) = if (count == 1) "solo" else "together"

    @Test
    fun theBundlesSolversDecideOnceItHasLoaded_PROTOCOL4() {
        // Whatever the stats say, a loaded bundle's distinct owners decide.
        for (solvers in listOf(0, 1, 2, 6)) for (participants in counts) {
            assertEquals(
                expected(solvers),
                solvedCompany(bundle(solvers), participants),
                "bundle with $solvers solvers, participantCount $participants",
            )
        }
    }

    @Test
    fun theStatsWritersDecideBeforeTheBundleLoads_PROTOCOL4() {
        for (participants in counts) {
            assertEquals(expected(participants), solvedCompany(null, participants), "participantCount $participants")
        }
    }

    @Test
    fun manyOwnedSquaresBySoloSolverStaySolo_PROTOCOL4() {
        // Distinct owners, not squares: one person who solved every square is solo.
        assertEquals("solo", solvedCompany(bundle(1, squares = 225), participantCount = 4))
        assertEquals("together", solvedCompany(bundle(2, squares = 2), participantCount = 1))
    }

    @Test
    fun theSolvedLineReadsTheCompanysBranch_copyCatalog() {
        assertEquals(Copy.completion.solved(company = "solo"), Copy.completion.solved(company = solvedCompany(null, 1)))
        assertEquals(Copy.completion.solved(company = "together"), Copy.completion.solved(company = solvedCompany(null, null)))
        assertNotEquals(Copy.completion.solved(company = "solo"), Copy.completion.solved(company = "together"))
    }
}
