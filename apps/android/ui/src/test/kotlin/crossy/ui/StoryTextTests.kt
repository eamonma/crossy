// What Story says (design/post-game/ENDGAME-SURFACE.md section 5), ported from iOS
// EndgameWordStoryTests and EndgameStoryRowTapTests: the word's times, a row's time and spoken line,
// the go's stamp, the play button's label, the head's spoken form, and the board's squares at a step.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.store.endgame.PlayLog
import crossy.store.endgame.StoryRows
import crossy.store.endgame.WordStory
import crossy.store.endgame.wordKeystrokes
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class StoryTextTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun k(cell: Int, user: String, value: String?, at: Double, correct: Boolean = false) =
        EndgameKeystroke(cell, user, value, at, correct, first = correct)

    private val cells = listOf(10, 11, 12)

    private fun story(events: List<EndgameKeystroke>, finishedAt: Double? = null): WordStory {
        val log = PlayLog(KeystrokesResponse(999.0, events, emptyList()))
        return WordStory(ClueRef(7, Direction.ACROSS), cells, wordKeystrokes(log, cells), finishedAt)
    }

    private val mergeStory = story(
        listOf(
            k(10, "a", "A", 1.0, true), k(11, "a", "C", 40.0, true), k(12, "b", "X", 50.0),
            k(12, "b", "D", 100.0, true), k(10, "b", "A", 130.0, true), k(11, "b", "C", 160.0, true),
        ),
        finishedAt = 100.0,
    )

    @Test
    fun theWordsTimes_firstLetterFinished_andLastChangeOnlyWhenTouchedAfter() {
        assertEquals("First letter 0:01 · Finished 1:40 · Last change 2:40", StoryText.times(mergeStory))
        val untouched = story(listOf(k(10, "a", "A", 1.0, true)), finishedAt = 1.0)
        assertEquals("First letter 0:01 · Finished 0:01", StoryText.times(untouched))
    }

    @Test
    fun aMergedRowsTimeIsItsSpan_andSaysNoCount() {
        val rows = StoryRows(mergeStory).rows
        assertEquals("0:01 to 0:40", StoryText.rowTime(rows[0]))
        assertEquals("0:50", StoryText.rowTime(rows[1]))
    }

    @Test
    fun aRowsSpokenLine_namesNobody_andSaysWhatTheGoLeft() {
        val rows = StoryRows(mergeStory).rows
        assertEquals("0:01 to 0:40. Typed A C.", StoryText.rowSpoken(rows[0]))
        assertEquals("0:50. Wrong letter X.", StoryText.rowSpoken(rows[1]))
        val erased = StoryRows(story(listOf(k(10, "a", "Z", 1.0), k(10, "b", null, 5.0)))).rows
        assertEquals("0:05. Erased Z.", StoryText.rowSpoken(erased[1]))
        assertEquals(Copy.endgame.word.row(time = "0:05", changes = Copy.endgame.word.rowSame), StoryText.rowSpoken(
            StoryRows(story(listOf(k(40, "a", "Q", 1.0), k(10, "a", null, 5.0)))).rows[0],
        ))
    }

    @Test
    fun theGosStamp_isItsTimeAndWho_andTheTimeAloneWithoutAName() {
        assertEquals("6:10 · Bo", StoryText.stamp("6:10", "Bo"))
        assertEquals("6:10", StoryText.stamp("6:10", null))
        assertEquals("6:10", StoryText.stamp("6:10", "   "))
    }

    @Test
    fun thePlayButtonsLabel_saysResumeMidWord() {
        assertEquals(Copy.endgame.word.pauseReplay, StoryText.playLabel(running = true, step = 3, count = 6, label = "7 Across"))
        assertEquals(Copy.endgame.word.resumeReplay, StoryText.playLabel(running = false, step = 3, count = 6, label = "7 Across"))
        assertEquals("Replay 7 Across", StoryText.playLabel(running = false, step = 6, count = 6, label = "7 Across"))
        assertEquals("Replay 7 Across", StoryText.playLabel(running = false, step = 0, count = 6, label = "7 Across"))
    }

    @Test
    fun theHeadingSpoken_isTheLabelThenTheClue() {
        assertEquals("4 Across. Clue text.", StoryText.heading("4 Across", "Clue text."))
        assertEquals("4 Across", StoryText.heading("4 Across", null))
        assertEquals("4 Across", StoryText.heading("4 Across", ""))
    }

    @Test
    fun theTapesSpokenValue() {
        val keys = mergeStory.keys
        assertEquals(Copy.endgame.word.scrubStart, StoryText.scrubValue(0, keys))
        assertEquals("3 of 6 keystrokes, at 0:50", StoryText.scrubValue(3, keys))
    }

    @Test
    fun theBoardShowsTheWordAsItStoodAtTheStep() {
        val keys = mergeStory.keys
        assertEquals(mapOf(10 to null, 11 to null, 12 to null), standingAt(keys, cells, 0))
        val three = standingAt(keys, cells, 3)
        assertEquals("A", three[10]?.value)
        assertEquals("X", three[12]?.value)
        val erased = story(listOf(k(10, "a", "Z", 1.0), k(10, "b", null, 5.0))).keys
        assertEquals(null, standingAt(erased, cells, 2)[10])
    }
}
