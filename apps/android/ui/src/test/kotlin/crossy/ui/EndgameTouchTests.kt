// What a touch on the record means (design/post-game/ENDGAME-SURFACE.md section 2.4) and how a
// screen reader reaches its rows (section 3). The log takes one gesture: a drag that starts anywhere
// scrolls, and only a clear tap opens a word or goes to a moment. Where a tap landed is read from
// where the rows and words are drawn, not from tap handlers on them. The twin of the iOS
// EndgameTouchTests, in pixels.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.WirePick
import crossy.store.endgame.Chip
import crossy.store.endgame.LogRow
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.clockDigits
import crossy.ui.EndgameTouch.DrawnRow
import crossy.ui.EndgameTouch.Frame
import crossy.ui.EndgameTouch.Target
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class EndgameTouchTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    // ---- A clear tap (section 2.4) ----------------------------------------------------------------

    private val slop = 10f

    @Test
    fun section2_4_aClearTap_isUnderTheTapSlop_liftedInsideAQuarterSecond() {
        assertTrue(EndgameTouch.isTap(travel = 0f, durationMs = 50, slop = slop))
        assertTrue(EndgameTouch.isTap(travel = 9.9f, durationMs = 249, slop = slop))
    }

    @Test
    fun section2_4_travelOrASlowPress_isNoTap() {
        assertFalse(EndgameTouch.isTap(travel = 10f, durationMs = 50, slop = slop))
        assertFalse(EndgameTouch.isTap(travel = 40f, durationMs = 50, slop = slop))
        // A slow press that never moves does nothing.
        assertFalse(EndgameTouch.isTap(travel = 0f, durationMs = 250, slop = slop))
        assertFalse(EndgameTouch.isTap(travel = 0f, durationMs = 1200, slop = slop))
    }

    // ---- Where on the log (section 2.4) -----------------------------------------------------------

    @Test
    fun section2_4_aTouchIsReadInTheLog_whereTheLogWasDrawnWhenTheFingerLanded() {
        // The line 120 down the record, the log drawn with its place 700 under it.
        assertEquals(730f, EndgameTouch.logY(y = 150f, lineY = 120f, logY = 700.0))
    }

    @Test
    fun section2_4_aRowIsTheOneWhoseSpanHoldsTheTap_edgesIncluded() {
        // Rows 44 tall from 0, then a 100-tall sentence, then the end row.
        val rows = listOf(DrawnRow(0f, 44f, null), DrawnRow(44f, 88f, null), DrawnRow(88f, 188f, null), DrawnRow(188f, 232f, null))
        assertEquals(0, EndgameTouch.row(0f, rows))
        assertEquals(0, EndgameTouch.row(43.9f, rows))
        assertEquals(1, EndgameTouch.row(60f, rows))
        assertEquals(2, EndgameTouch.row(150f, rows))
        assertEquals(3, EndgameTouch.row(232f, rows))
    }

    @Test
    fun section2_4_aTapPastEitherEndOfTheLog_isNoRow() {
        val rows = listOf(DrawnRow(0f, 44f, null), DrawnRow(44f, 88f, null))
        assertNull(EndgameTouch.row(-1f, rows))
        assertNull(EndgameTouch.row(89f, rows))
        assertNull(EndgameTouch.row(10f, emptyList()))
    }

    // ---- Which word (section 2.4) -----------------------------------------------------------------

    /** Two words side by side, as a row draws them past a 56 px time column: a tag and three chips,
     *  a 14 px gap, a tag and four chips. */
    private val sideBySide = listOf(Frame(56f, 0f, 158f, 44f), Frame(172f, 0f, 296f, 44f))

    @Test
    fun section2_4_aTapOpensTheNearestWordOnTheLine_onItOrInTheGapBetween() {
        assertEquals(0, EndgameTouch.word(100f, 20f, sideBySide))
        assertEquals(1, EndgameTouch.word(250f, 20f, sideBySide))
        assertEquals(0, EndgameTouch.word(164f, 20f, sideBySide))
        assertEquals(1, EndgameTouch.word(166f, 20f, sideBySide))
    }

    @Test
    fun section2_4_theTimeAndTrailingSpaceArePartOfTheRow_theNearestWordOpens() {
        // The time column is nearest the first word; the row's trailing space the last.
        assertEquals(0, EndgameTouch.word(12f, 20f, sideBySide))
        assertEquals(1, EndgameTouch.word(340f, 20f, sideBySide))
    }

    @Test
    fun section2_4_stackedWords_theTappedLineDecidesBeforeTheNearestWord() {
        // One over the other: a long first word and a short second, so a tap low and right is nearer
        // the first word's column and still opens the second.
        val stacked = listOf(Frame(56f, 0f, 316f, 44f), Frame(56f, 50f, 146f, 94f))
        assertEquals(0, EndgameTouch.word(300f, 10f, stacked))
        assertEquals(1, EndgameTouch.word(300f, 70f, stacked))
        assertEquals(1, EndgameTouch.word(12f, 80f, stacked))
        // In the gap between lines, the nearer line.
        assertEquals(0, EndgameTouch.word(300f, 46f, stacked))
        assertEquals(1, EndgameTouch.word(300f, 49f, stacked))
        // Above the first line or below the last, the nearer line.
        assertEquals(0, EndgameTouch.word(100f, -4f, stacked))
        assertEquals(1, EndgameTouch.word(100f, 120f, stacked))
    }

    @Test
    fun section2_4_wrappedWords_theTappedLineDecides_thenTheNearestWordOnIt() {
        // Two words on the first line, a third wrapped under them.
        val wrapped = listOf(Frame(56f, 0f, 158f, 44f), Frame(172f, 0f, 296f, 44f), Frame(56f, 50f, 180f, 94f))
        assertEquals(1, EndgameTouch.word(290f, 20f, wrapped))
        assertEquals(2, EndgameTouch.word(290f, 80f, wrapped))
        assertEquals(2, EndgameTouch.word(12f, 80f, wrapped))
    }

    @Test
    fun section2_4_aRowWithNoWordsDrawn_hasNoWord() {
        assertNull(EndgameTouch.word(0f, 0f, emptyList()))
    }

    // ---- What a tap means (section 2.4) -----------------------------------------------------------

    private val drawn = listOf(
        // A word row, two words side by side.
        DrawnRow(0f, 44f, sideBySide),
        // A sentence.
        DrawnRow(44f, 148f, null),
        // A word row, two words stacked, in log space.
        DrawnRow(148f, 242f, listOf(Frame(56f, 148f, 316f, 192f), Frame(56f, 198f, 146f, 242f))),
        // The end row.
        DrawnRow(242f, 286f, null),
    )

    @Test
    fun section2_4_aTapAnywhereOnAWordRow_opensAWordInIt() {
        assertEquals(Target.Word(row = 0, word = 0), EndgameTouch.target(12f, 30f, drawn))
        assertEquals(Target.Word(row = 0, word = 1), EndgameTouch.target(200f, 2f, drawn))
        assertEquals(Target.Word(row = 2, word = 0), EndgameTouch.target(12f, 160f, drawn))
        assertEquals(Target.Word(row = 2, word = 1), EndgameTouch.target(300f, 236f, drawn))
    }

    @Test
    fun section2_4_aTapOnASentenceOrTheEndRow_goesToThatMoment() {
        assertEquals(Target.Moment(row = 1), EndgameTouch.target(12f, 50f, drawn))
        assertEquals(Target.Moment(row = 1), EndgameTouch.target(300f, 140f, drawn))
        assertEquals(Target.Moment(row = 3), EndgameTouch.target(200f, 260f, drawn))
    }

    @Test
    fun section2_4_aTapPastTheLog_meansNothing() {
        assertNull(EndgameTouch.target(100f, -10f, drawn))
        assertNull(EndgameTouch.target(100f, 300f, drawn))
    }

    @Test
    fun section2_4_aWordRowNotYetMeasured_opensItsFirstWord() {
        val rows = listOf(DrawnRow(0f, 44f, emptyList()))
        assertEquals(Target.Word(row = 0, word = 0), EndgameTouch.target(200f, 20f, rows))
    }

    // ---- The record, spoken (section 3) -----------------------------------------------------------

    private fun word(number: Int, direction: Direction) = RowWord(
        clue = ClueRef(number, direction),
        cells = listOf(0, 1, 2),
        chips = listOf(Chip("A", "u1"), Chip("B", "u2"), Chip("C", null)),
    )

    private fun pick(at: Double, text: String) = LogRow.Pick(
        at,
        RenderedPick(WirePick("run", "run", at, at - 4, listOf(4), emptyList()), emptyList(), text, emptyList()),
    )

    private val room = listOf(
        LogRow.Word(12.0, 3, listOf(word(1, Direction.ACROSS))),
        pick(20.0, "Ada ran the top row in 0:08."),
        LogRow.Word(40.0, 9, listOf(word(17, Direction.ACROSS), word(4, Direction.DOWN))),
        pick(61.0, "Bo found 4 Down."),
        LogRow.End(125.0),
    )

    @Test
    fun section3_everyRowIsOneElement_inTheLogsOrder() {
        val spoken = EndgameSpokenRow.rows(room)
        assertEquals(room.indices.toList(), spoken.map { it.row })
        assertEquals(
            listOf(EndgameSpokenRow.Kind.WORD, EndgameSpokenRow.Kind.MOMENT, EndgameSpokenRow.Kind.WORD, EndgameSpokenRow.Kind.MOMENT, EndgameSpokenRow.Kind.MOMENT),
            spoken.map { it.kind },
        )
    }

    @Test
    fun section3_aWordRow_isAButtonNamingItsWord_thatOpensIt() {
        val spoken = EndgameSpokenRow.rows(listOf(LogRow.Word(12.0, 3, listOf(word(17, Direction.ACROSS)))))
        assertEquals(1, spoken.size)
        assertEquals(EndgameSpokenRow.Kind.WORD, spoken[0].kind)
        assertEquals(Copy.endgame.log.openWord(label = "17 Across"), spoken[0].label)
        assertEquals("17 Across. Open word detail", spoken[0].label)
        assertEquals(emptyList<EndgameSpokenRow.Action>(), spoken[0].actions)
    }

    @Test
    fun section3_aRowOfSeveralWords_namesThemAll_opensTheFirst_eachOtherIsANamedAction() {
        val row = LogRow.Word(40.0, 9, listOf(word(17, Direction.ACROSS), word(4, Direction.DOWN), word(21, Direction.DOWN)))
        val spoken = EndgameSpokenRow.rows(listOf(row))[0]
        assertEquals("17 Across, 4 Down, 21 Down. Open word detail", spoken.label)
        assertEquals(
            listOf(
                EndgameSpokenRow.Action(Copy.endgame.log.openNamed(label = "4 Down"), word = 1),
                EndgameSpokenRow.Action(Copy.endgame.log.openNamed(label = "21 Down"), word = 2),
            ),
            spoken.actions,
        )
        assertEquals("Open 4 Down", spoken.actions.first().name)
    }

    @Test
    fun section3_aWordRow_namesNobody() {
        for (s in EndgameSpokenRow.rows(room).filter { it.kind == EndgameSpokenRow.Kind.WORD }) {
            for (name in listOf("Ada", "Bo", "u1", "u2")) assertFalse(s.label.contains(name), "${s.label} names $name")
        }
    }

    @Test
    fun section3_aSentenceRow_readsItsTimeAndSentence_andGoesThere() {
        val spoken = EndgameSpokenRow.rows(room)[1]
        assertEquals(EndgameSpokenRow.Kind.MOMENT, spoken.kind)
        assertEquals("${clockDigits(20.0)}, Ada ran the top row in 0:08.", spoken.label)
        assertEquals(emptyList<EndgameSpokenRow.Action>(), spoken.actions)
    }

    @Test
    fun section3_theEndRow_readsItsTimeAndFinishedBoard() {
        val spoken = EndgameSpokenRow.rows(listOf(LogRow.End(125.0)))[0]
        assertEquals(EndgameSpokenRow.Kind.MOMENT, spoken.kind)
        assertEquals("2:05, ${Copy.endgame.log.finished}", spoken.label)
    }
}
