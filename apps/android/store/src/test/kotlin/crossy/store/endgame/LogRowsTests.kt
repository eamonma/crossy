// The play log and the log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1). The device
// sorts what it was sent and reads each word's letters off the log; which keystroke finished a word
// and which moments have a sentence are the server's to say. Twin of apps/web
// src/endgame/logRows.test.ts.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FinishedRow
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LogRowsTests {
    private fun k(cell: Int, user: String, value: String?, at: Double, correct: Boolean, first: Boolean = false) =
        EndgameKeystroke(cell, user, value, at, correct, first)

    // A toy grid: 1 Across is squares 0, 1, 2 and 2 Down is squares 2, 5.
    private val events = listOf(
        k(0, "ada", "C", 0.0, correct = true, first = true),
        k(1, "bo", "X", 2.0, correct = false),
        k(1, "bo", null, 3.0, correct = false),
        k(1, "ada", "A", 5.0, correct = true, first = true),
        k(2, "bo", "T", 5.0, correct = true, first = true),
        k(5, "bo", "O", 9.0, correct = true, first = true),
    )
    private val response = KeystrokesResponse(
        durationSeconds = 9.0,
        events = events,
        rows = listOf(
            FinishedRow(4, listOf(ClueRef(1, Direction.ACROSS))),
            FinishedRow(5, listOf(ClueRef(2, Direction.DOWN))),
        ),
    )
    private val words = indexWords(
        listOf(GridWord(ClueRef(1, Direction.ACROSS), listOf(0, 1, 2), "Pet")),
        listOf(GridWord(ClueRef(2, Direction.DOWN), listOf(2, 5), "To")),
    )
    private val log = PlayLog(response)

    @Test
    fun aPositionIsKeystrokesLandedAndTheClockMapsToItAndBack() {
        assertEquals(6, log.count)
        assertEquals(0, log.indexAt(0.0))
        assertEquals(2, log.indexAt(2.4))
        assertEquals(6, log.indexAt(99.0))
        // Keystroke i lands at position i + 1.
        assertEquals(2.0, log.toPosition(2.0))
        assertEquals(2.5, log.toPosition(2.5))
        assertEquals(2.5, log.toSeconds(2.5))
        assertEquals(4, log.landedBy(3.0) + 1)
        assertEquals(3, log.landedBefore(5.0))
        assertEquals(5, log.landedBy(5.0))
    }

    @Test
    fun theStandingLetterIsTheLatestKeystrokeUnlessThatWasAnErasure() {
        assertEquals("X", log.standing(1, 2)?.value)
        assertNull(log.standing(1, 3))
        assertEquals("A", log.standing(1, 4)?.value)
        assertNull(log.standing(7, 6))
    }

    @Test
    fun aSquaresOwnerIsTheAuthorOfItsFirstCorrectEntry() {
        assertEquals("ada", log.ownerOf(1))
        assertEquals("bo", log.ownerOf(2))
        assertNull(log.ownerOf(9))
    }

    @Test
    fun countsSquaresInPlaceAtEveryPosition() {
        assertEquals(listOf(0, 1, 1, 1, 2, 3, 4), (0..6).map { log.placedAt(it) })
    }

    @Test
    fun aScrubTouchesTheSquaresBetweenTwoPositionsInEitherDirection() {
        assertEquals(setOf(1), log.touched(1, 3))
        assertEquals(setOf(1, 2), log.touched(5, 3))
    }

    private fun pick(at: Double, playFrom: Double = at, cells: List<Int> = listOf(0), kind: String = "run", vararg sentences: WireSentence) =
        WirePick("run", kind, at, playFrom, cells, sentences.toList().ifEmpty { listOf(WireSentence("run.finished", mapOf("count" to WireValue.Count(1)))) })

    @Test
    fun oneRowPerWordPerPickAndAnEndRowInTimeOrderWordsBeforePicksAtOneInstant() {
        val picks = renderPicks(listOf(pick(9.0), pick(4.0), pick(5.0, cells = listOf(2))), { it }, PlainCatalog)
        val rows = logRows(log, response.rows, picks, words)
        // At one instant a word row comes before a pick row; the end row is last.
        assertEquals(listOf("pick", "word", "pick", "word", "pick", "end"), rows.map { it.label() })
        assertEquals(listOf(4.0, 5.0, 5.0, 9.0, 9.0, 9.0), rows.map { it.t })
    }

    @Test
    fun picksAtOneInstantKeepTheOrderSent() {
        val a = pick(5.0, cells = listOf(1))
        val b = pick(5.0, cells = listOf(2))
        val rows = logRows(log, response.rows, renderPicks(listOf(a, b), { it }, PlainCatalog), words)
        val sorted = rows.filterIsInstance<LogRow.Pick>().map { it.pick.pick.cells.first() }
        assertEquals(listOf(1, 2), sorted)
    }

    @Test
    fun thePlacementIsTheOneThingThatSortsAPick() {
        val p = pick(9.0, playFrom = 1.0)
        assertEquals(9.0, pickRowSeconds(p))
        val rows = logRows(log, response.rows, renderPicks(listOf(p), { it }, PlainCatalog), words) { it.playFromSeconds }
        assertEquals("pick", rows.first().label())
        assertEquals(1.0, rows.first().t)
    }

    @Test
    fun aWordRowNamesNobodyItsLettersAsTheyStoodWhenFinishedTintedByOwner() {
        val rows = logRows(log, response.rows, emptyList(), words)
        val first = rows[0] as LogRow.Word
        assertEquals(4, first.event)
        val word = first.words.single()
        assertEquals(listOf("C", "A", "T"), word.chips.map { it.letter })
        assertEquals(listOf("ada", "ada", "bo"), word.chips.map { it.owner })
    }

    @Test
    fun twoWordsOnOneKeystrokeShareARowAcrossFirstAsSent() {
        val both = response.copy(rows = listOf(FinishedRow(5, listOf(ClueRef(1, Direction.ACROSS), ClueRef(2, Direction.DOWN)))))
        val rows = logRows(PlayLog(both), both.rows, emptyList(), words)
        assertEquals(listOf(Direction.ACROSS, Direction.DOWN), (rows[0] as LogRow.Word).words.map { it.clue.direction })
    }

    @Test
    fun theWordsOpenInTheOrderTheLogMeetsThem() {
        val rows = logRows(log, response.rows, emptyList(), words)
        assertEquals(listOf(ClueRef(1, Direction.ACROSS), ClueRef(2, Direction.DOWN)), wordsInOrder(rows).map { it.clue })
    }

    @Test
    fun aWordsPicksNameItInASentenceOrStartInItWithOneOrTwoSquares() {
        val names = pick(
            7.0, cells = listOf(9, 10, 11), kind = "silence",
            sentences = arrayOf(WireSentence("silence.next", mapOf("user" to WireValue.User("ada"), "clue" to WireValue.Clue(ClueRef(2, Direction.DOWN))))),
        )
        val starts = pick(8.0, cells = listOf(5))
        val many = pick(6.0, cells = listOf(5, 2, 1))
        val rendered = renderPicks(listOf(names, starts, many), { it }, PlainCatalog)
        val down = words.getValue(wordKey(ClueRef(2, Direction.DOWN)))
        // The pick that names the word, and the pick of one square starting in it; never by kind.
        assertEquals(listOf(7.0, 8.0), picksOfWord(rendered, down).map { it.pick.atSeconds })
    }

    /** A catalog with no messages: a build that can say nothing. */
    private object Mute : SentenceCatalog by PlainCatalog {
        override fun format(key: String, args: Map<String, Any>): String? = null
    }

    @Test
    fun aPickThisBuildCannotSayKeepsItsRowWithItsSquaresAndNoWords() {
        val unknown = pick(4.0, cells = listOf(1, 2), kind = "cameo", sentences = arrayOf(WireSentence("cameo.lookedOn", emptyMap())))
        val empty = WirePick("run", "run", 6.0, 5.0, listOf(5), emptyList())
        val rendered = renderPicks(listOf(unknown, empty), { it }, PlainCatalog)
        assertEquals(listOf(unknown, empty), rendered.map { it.pick })
        for (p in rendered) {
            assertFalse(p.said)
            // No caption text and no stand-in copy: nothing to draw, speak or read.
            assertEquals("", p.text)
            assertTrue(p.parts.isEmpty())
            assertTrue(p.clues.isEmpty())
        }
        val rows = logRows(log, response.rows, rendered, words)
        assertEquals(listOf("pick", "word", "pick", "word", "end"), rows.map { it.label() })
        // At rest on its row, its squares are lit like any pick's.
        assertEquals(listOf(1, 2), litCells(rows[0]))
    }

    @Test
    fun anUnsaidPickPlaysAsAMomentItsSquaresLitForTheShortestReadAndNoCaptionText() {
        val unknown = pick(4.0, cells = listOf(1, 2), kind = "cameo", sentences = arrayOf(WireSentence("cameo.lookedOn", emptyMap())))
        val rows = logRows(log, response.rows, renderPicks(listOf(unknown), { it }, PlainCatalog), words)
        val tl = Timeline(rows, log)
        val caption = tl.captions.single()
        assertEquals(0, caption.row)
        assertEquals(ClockNumbers.ANDROID.lightMin, caption.read)
        assertEquals(listOf(0), tl.litRows(caption.at + 0.01))
    }

    @Test
    fun aWordsStoryHasNoUnsaidPick() {
        val starts = pick(8.0, cells = listOf(5))
        val unsaid = pick(7.0, cells = listOf(5), sentences = arrayOf(WireSentence("cameo.lookedOn", emptyMap())))
        val down = words.getValue(wordKey(ClueRef(2, Direction.DOWN)))
        assertEquals(listOf(8.0), picksOfWord(renderPicks(listOf(unsaid, starts), { it }, PlainCatalog), down).map { it.pick.atSeconds })
    }

    @Test
    fun theSharedRowsAreTheSameWhetherOrNotThisBuildCanSayAPick() {
        val picks = listOf(pick(4.0), pick(9.0, cells = listOf(5)))
        val said = sharedRows(logRows(log, response.rows, renderPicks(picks, { it }, PlainCatalog), words))
        val mute = sharedRows(logRows(log, response.rows, renderPicks(picks, { it }, Mute), words))
        assertEquals(listOf("p:run:4000", "w:4", "w:5", "p:run:9000", "e:9000"), said.keys)
        assertEquals(said.keys, mute.keys)
        assertEquals(said.fingerprint, mute.fingerprint)
    }

    @Test
    fun aPicksKeyIsItsOwnMomentNotWhereItsRowSorts() {
        val p = pick(9.0, playFrom = 1.0)
        val rows = logRows(log, response.rows, renderPicks(listOf(p), { it }, PlainCatalog), words) { it.playFromSeconds }
        assertEquals("p:run:9000", sharedRows(rows).keys.first())
    }

    @Test
    fun androidFoldsNoRowSoEachDisplayedRowIsItsOwnSharedIndexBothWays() {
        val rows = logRows(log, response.rows, renderPicks(listOf(pick(4.0), pick(9.0, cells = listOf(5))), { it }, PlainCatalog), words)
        val shared = sharedRows(rows)
        assertEquals(rows.size, shared.keys.size)
        for (i in rows.indices) {
            assertEquals(i, shared.shared(i))
            assertEquals(i, shared.displayed(i))
            assertEquals(rowKey(rows[i]), shared.keys[shared.shared(i)!!])
        }
        assertNull(shared.shared(-1))
        assertNull(shared.shared(rows.size))
        assertNull(shared.displayed(rows.size))
    }

    @Test
    fun theFingerprintIsFnv1aOverTheKeysAsEightLowercaseHexDigits() {
        // FNV-1a's offset basis for no bytes, and the published value for "a".
        assertEquals("811c9dc5", fnv1a(""))
        assertEquals("e40c292c", fnv1a("a"))
        assertEquals(1005L, wholeMs(1.005))
        assertEquals(2007L, wholeMs(2.007))
    }

    private fun LogRow.label() = when (this) {
        is LogRow.Word -> "word"
        is LogRow.Pick -> "pick"
        is LogRow.End -> "end"
    }

    @Test
    fun theFixtureRowsAreSortedAndEndAtTheSolveLength() {
        for (key in EndgameRooms.keys) {
            val room = EndgameRooms.room(key)
            val log = PlayLog(room.keystrokes)
            val rows = logRows(log, room.keystrokes.rows, renderPicks(room.picks, room::nameOf, PlainCatalog), room.words)
            assertTrue(rows.zipWithNext().all { (a, b) -> a.t <= b.t }, key)
            assertTrue(rows.last() is LogRow.End)
            assertEquals(log.durationSeconds, rows.last().t)
        }
    }
}
