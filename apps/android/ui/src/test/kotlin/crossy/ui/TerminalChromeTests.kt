// The completion lexicon pinned verbatim against apps/ios RoomTerminal (CompletionMoment.swift;
// EXPERIENCE.md §5). "Solved together" is left for later in the copy catalog, with the completion
// moment, so it is still a constant here. The removed and ended lines read common.removedByHost and
// copy/room.yaml at their call sites (KickedExit, AbandonedNotice), held there by
// RoomCopyRatchetTests.
package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class TerminalChromeTests {
    @Test
    fun `EXPERIENCE5 the completion lexicon names the shared solve, verbatim from iOS`() {
        assertEquals("Solved together", RoomTerminal.completedNotice)
    }
}
