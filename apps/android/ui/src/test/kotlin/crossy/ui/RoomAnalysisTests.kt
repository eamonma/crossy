// Who solved each square first (design/post-game/ANALYSIS.md): how many solved, and the read asked once,
// with a few tries for the moment between the finish and the server's record of it.

package crossy.ui

import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class RoomAnalysisTests {
    @Test
    fun solversAreDistinctOwners_notSquares() {
        assertEquals(2, RoomAnalysis(mapOf(0 to "ada", 1 to "grace", 2 to "ada")).solverCount)
        assertEquals(0, RoomAnalysis(emptyMap()).solverCount)
    }

    @Test
    fun loadResolvesOnceAndASecondCallIsANoOp() = runBlocking<Unit> {
        val model = AnalysisModel()
        var fetches = 0
        model.load(delayMillis = 0) { fetches += 1; RoomAnalysis(mapOf(0 to "ada")) }
        assertEquals(1, fetches)
        model.load(delayMillis = 0) { fetches += 1; null }
        assertEquals(1, fetches, "a resolved model never refetches")
        assertEquals(mapOf(0 to "ada"), model.bundle?.owners)
    }

    @Test
    fun loadTriesThroughTheCompletionRaceThenGivesUp() = runBlocking<Unit> {
        val model = AnalysisModel()
        var fetches = 0
        model.load(tries = 3, delayMillis = 0) { fetches += 1; null }
        assertEquals(3, fetches, "the 404 window earns every try")
        assertNull(model.bundle)
    }

    @Test
    fun aLateSuccessWithinTheTriesLands() = runBlocking<Unit> {
        val model = AnalysisModel()
        var fetches = 0
        model.load(tries = 3, delayMillis = 0) {
            fetches += 1
            if (fetches == 2) RoomAnalysis(mapOf(5 to "ada")) else null
        }
        assertEquals(2, fetches)
        assertEquals(mapOf(5 to "ada"), model.bundle?.owners)
    }
}
