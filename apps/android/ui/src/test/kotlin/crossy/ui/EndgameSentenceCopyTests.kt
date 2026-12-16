// The endgame's sentences in English through the real catalog (copy/endgame.yaml, generated into
// Copy.kt and copy_endgame.xml): every key of the contract's table is bound to its accessor, the
// typed values format by type, a person stays a part of their own beside their dot, and the device
// never reads a pick's kind or slot to choose words (design/post-game/ENDGAME.md section 6).

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import crossy.store.endgame.PickSentences
import crossy.store.endgame.SentencePart
import crossy.store.endgame.ValueType
import crossy.store.endgame.renderPick
import crossy.store.endgame.renderPicks
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class EndgameSentenceCopyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val sample = mapOf(
        ValueType.USER to WireValue.User("ada"),
        ValueType.CLUE to WireValue.Clue(ClueRef(17, Direction.ACROSS)),
        ValueType.DURATION to WireValue.Duration(94.4),
        ValueType.TIME to WireValue.Time(812.4),
        ValueType.COUNT to WireValue.Count(3),
        ValueType.NUMBER to WireValue.Number(2),
    )
    private val names = mapOf("ada" to "Ada", "bo" to "Bo")

    private fun pick(vararg sentences: WireSentence, kind: String = "run") =
        WirePick("run", kind, 10.0, 8.0, listOf(4), sentences.toList())

    @Test
    fun everyKeyOfTheContractSaysASentenceThroughTheCatalog() {
        for ((key, args) in PickSentences.KEYS) {
            val text = EndgameSentenceCatalog.format(key, args.mapValues { (_, type) ->
                if (type == ValueType.COUNT || type == ValueType.NUMBER) 3 else "X"
            })
            assertNotNull(text, key)
            assertTrue(text!!.isNotBlank(), key)
            assertFalse(text.contains("{"), "$key left an argument unformatted: $text")
            val rendered = renderPick(pick(WireSentence(key, args.mapValues { sample.getValue(it.value) })), names::get, EndgameSentenceCatalog)
            assertNotNull(rendered, key)
            assertFalse(rendered!!.text.contains(''), "$key leaked a marker")
        }
        assertNull(EndgameSentenceCatalog.format("comet.tail", emptyMap()))
    }

    @Test
    fun sentencesReadAsTheCatalogWritesThemAndJoinInOrder() {
        val run = pick(
            WireSentence("run.placed", mapOf("user" to WireValue.User("ada"), "count" to WireValue.Count(9), "span" to WireValue.Duration(24.6))),
            WireSentence("run.finished", mapOf("count" to WireValue.Count(2))),
        )
        val rendered = renderPick(run, names::get, EndgameSentenceCatalog)!!
        assertEquals("Ada placed 9 squares in 0:24. That finished 2 words.", rendered.text)
        assertEquals(SentencePart.Person("ada", "Ada"), rendered.parts.first())
    }

    @Test
    fun aCountSelectsWithoutPrintingSoTheSecondSentenceAgrees() {
        val one = pick(
            WireSentence("writtenOver.squares", mapOf("user" to WireValue.User("bo"), "count" to WireValue.Count(1))),
            WireSentence("writtenOver.rightAgain", mapOf("count" to WireValue.Count(1), "span" to WireValue.Duration(8.0))),
        )
        assertEquals("Bo wrote over 1 finished square. It was right again within 0:08.", renderPick(one, names::get, EndgameSentenceCatalog)!!.text)
    }

    @Test
    fun aClueIsItsSpokenNameAndAnUnknownPersonIsNamedPlainly() {
        val p = pick(WireSentence("silence.next", mapOf("user" to WireValue.User("zed"), "clue" to WireValue.Clue(ClueRef(30, Direction.DOWN)))))
        val rendered = renderPick(p, names::get, EndgameSentenceCatalog)!!
        assertTrue(rendered.text.endsWith("typed next in 30 Down."), rendered.text)
        assertEquals(SentencePart.Person("zed", crossy.ui.copy.Copy.analysis.unknownSolver), rendered.parts.first())
    }

    @Test
    fun theWordsNeverDependOnKindOrSlot() {
        val s = WireSentence("vote.failed", emptyMap())
        val a = renderPick(pick(s, kind = "vote"), names::get, EndgameSentenceCatalog)!!.text
        val b = renderPick(pick(s, kind = "comet"), names::get, EndgameSentenceCatalog)!!.text
        assertEquals(a, b)
    }

    @Test
    fun withNoEndgameHostACompletedRoomDrawsTodaysPostGame() {
        // The flag off: the composition root passes no host, and nothing changes.
        for (status in RoomStatus.entries) assertEquals(PostGameSurface.TODAY, PostGameSurface.of(status, null))
        val host = EndgameHost(keystrokes = { crossy.protocol.RouteResult.Absent }, picks = { crossy.protocol.RouteResult.Absent })
        assertEquals(PostGameSurface.ENDGAME, PostGameSurface.of(RoomStatus.COMPLETED, host))
        assertEquals(PostGameSurface.TODAY, PostGameSurface.of(RoomStatus.ONGOING, host))
        assertEquals(PostGameSurface.TODAY, PostGameSurface.of(RoomStatus.ABANDONED, host))
    }

    @Test
    fun theBoardStandsWhereItStoodWhileSolving() {
        // A 412 by 700 dp room below the bar: the board takes the solve screen's box (the space less
        // the clue bar and the deck), and the bay ends above the fixed bottom bar.
        val frame = EndgameFrame.of(androidx.compose.ui.unit.Dp(412f), androidx.compose.ui.unit.Dp(700f), 15, 15)
        assertEquals(392f, frame.boardW.value, 0.01f)
        assertEquals(10f, frame.boardX.value, 0.01f)
        val box = 700f - SOLVE_BAND_DP
        assertEquals(8f + (box - 16f - 392f) / 2f, frame.boardY.value, 0.01f)
        assertEquals(frame.boardY.value + 392f + 8f, frame.bayY.value, 0.01f)
        assertEquals(700f - EndgameActionsHeight.value, frame.bayY.value + frame.bayH.value, 0.01f)
        // On a short screen the board is fitted into the same box, never pushed below it.
        val short = EndgameFrame.of(androidx.compose.ui.unit.Dp(412f), androidx.compose.ui.unit.Dp(560f), 15, 15)
        assertEquals(560f - SOLVE_BAND_DP - 16f, short.boardH.value, 0.01f)
    }

    @Test
    fun aPickTheCatalogCannotSayIsSpokenAsItsTimeAloneWithNoStandIn() {
        val unknown = WirePick("aside", "cameo", 75.0, 70.0, listOf(4), listOf(WireSentence("cameo.lookedOn", emptyMap())))
        val said = WirePick("run", "run", 80.0, 78.0, listOf(5), listOf(WireSentence("run.finished", mapOf("count" to WireValue.Count(2)))))
        val (quiet, loud) = renderPicks(listOf(unknown, said), names::get, EndgameSentenceCatalog)
        assertFalse(quiet.said)
        assertEquals("1:15", spokenMoment(75.0, quiet))
        assertEquals("1:15", momentLabel(75.0, quiet))
        assertTrue(loud.said)
        assertEquals("1:20, ${loud.text}", momentLabel(80.0, loud))
        assertEquals("0:09, ${crossy.ui.copy.Copy.endgame.log.finished}", momentLabel(9.0, null))
    }
}
