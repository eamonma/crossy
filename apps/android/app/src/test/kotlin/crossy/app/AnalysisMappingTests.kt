// The composition root's wire->render mapping of who solved each square first (mirrors iOS RoomMapping
// .analysis; AAD-2: :app owns the translation so :ui stays out of the REST ring). INV-6: the wire and the
// render shape hold userIds and cells, with nowhere to put a solution value.

package crossy.app

import crossy.protocol.AnalysisView
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class AnalysisMappingTests {
    @Test
    fun `the owner map parses string keys to cell indices, dropping a non-integer key`() {
        val room = analysisFromView(
            AnalysisView(
                owners = mapOf("0" to "ada", "5" to "grace", "x" to "ghost"),
                momentum = AnalysisView.Momentum(durationSeconds = 65.0, samples = emptyList()),
                moments = AnalysisView.Moments(),
            ),
        )
        assertEquals(mapOf(0 to "ada", 5 to "grace"), room.owners, "a bad key drops, never throws")
        assertEquals(2, room.solverCount)
    }
}
