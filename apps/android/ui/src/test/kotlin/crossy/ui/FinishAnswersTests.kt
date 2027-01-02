// What a finished room asks for, with no screen (FinishAnswers.kt). How often who was right first is asked for is
// RoomAnalysisTests', which form two answers add up to is the store's, and in the room it is OpensFinishedTests' and
// LiveFinishTests'.

package crossy.ui

import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.protocol.PicksResponse
import crossy.protocol.RouteResult
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.store.endgame.EndgameData
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FinishAnswersTests {
    private var log = CompletableDeferred<RouteResult<KeystrokesResponse>>()
    private var picks = CompletableDeferred<RouteResult<PicksResponse>>()
    private var analysis = CompletableDeferred<RoomAnalysis?>()
    private var asked = 0
    private var isWired = true
    private val answers = FinishAnswers(
        endgame = {
            EndgameHost(
                keystrokes = {
                    asked++
                    log.await()
                },
                picks = { picks.await() },
            )
        },
        fetchAnalysis = { suspend { analysis.await() }.takeIf { isWired } },
    )

    private fun TestScope.over(): Job = backgroundScope.launch { answers.ask(isOver = true) }.also { runCurrent() }

    private fun everything() {
        log.complete(RouteResult.Ok(LOG))
        picks.complete(RouteResult.Ok(PICKS))
        analysis.complete(RoomAnalysis(mapOf(0 to "ann", 1 to "ann")))
    }

    @Test
    fun nothingIsShownUntilBothHaveAnswered_whicheverIsFirst() = runTest {
        over()
        log.complete(RouteResult.Ok(LOG))
        runCurrent()
        assertEquals(EndgameData.Loading, answers.data)
        assertNull(answers.solveSeconds)
        picks.complete(RouteResult.Ok(PICKS))
        runCurrent()
        assertEquals(EndgameData.Play(LOG, emptyList()), answers.data)
        assertEquals(TITLES, answers.titles)
        assertEquals(PICKS.personalities, answers.people)
        assertEquals(9.0, answers.solveSeconds)
    }

    /** The titles are not before the page they stand on. */
    @Test
    fun theTitlesWaitForThePlayLogToo() = runTest {
        over()
        picks.complete(RouteResult.Ok(PICKS))
        runCurrent()
        assertNull(answers.titles)
        assertTrue(answers.people.isEmpty())
        log.complete(RouteResult.Forbidden)
        runCurrent()
        assertEquals(TITLES, answers.titles)
        assertEquals(EndgameData.List(emptyList()), answers.data)
    }

    @Test
    fun whoWasRightFirstIsItsOwnAnswer() = runTest {
        over()
        assertTrue(answers.areOwnersComing)
        assertEquals("together", answers.company(wrote = 2))
        analysis.complete(RoomAnalysis(mapOf(0 to "ann", 1 to "ann")))
        runCurrent()
        assertEquals(mapOf(0 to "ann", 1 to "ann"), answers.owners)
        assertFalse(answers.areOwnersComing)
        assertEquals("solo", answers.company(wrote = 2))
        assertEquals(EndgameData.Loading, answers.data)
    }

    @Test
    fun whereNothingCanSayWhoWasRightFirst_nobodyWaitsForIt() = runTest {
        isWired = false
        over()
        assertFalse(answers.areOwnersComing)
        assertNull(answers.owners)
    }

    /** A first word that the room was over was wrong, and its finish is still to come (INV-3). */
    @Test
    fun whatWasAskedTooSoonIsPutBack_andAskedAgainAtTheFinish() = runTest {
        val first = over()
        everything()
        runCurrent()
        first.cancel()
        answers.ask(isOver = false)
        assertEquals(EndgameData.Loading, answers.data)
        assertNull(answers.titles)
        assertNull(answers.owners)
        assertTrue(answers.people.isEmpty())
        assertTrue(answers.areOwnersComing)
        over()
        assertEquals(2, asked)
        assertEquals(TITLES, answers.titles)
        assertEquals("solo", answers.company(wrote = 2))
    }

    /** The room's letters are the room's. The log has them before the room does, as they were left. */
    @Test
    fun beforeTheWelcomeTheLettersAreTheLogs() = runTest {
        over()
        assertEquals(emptyMap<Int, String>(), answers.letters(room = null, waits = false))
        everything()
        runCurrent()
        assertEquals(mapOf(0 to "B"), answers.letters(room = null, waits = false))
        assertEquals(mapOf(0 to "C"), answers.letters(room = mapOf(0 to "C"), waits = false))
        assertEquals(emptyMap<Int, String>(), answers.letters(room = mapOf(0 to "C"), waits = true))
    }

    private companion object {
        fun written(cell: Int, value: String?, at: Double) = EndgameKeystroke(cell, "ann", value, at, correct = value == "B", first = value == "B")
        val LOG = KeystrokesResponse(9.0, listOf(written(0, "A", 1.0), written(1, "A", 2.0), written(0, "B", 3.0), written(1, null, 4.0)), emptyList())
        val TITLES = WireTitles(listOf(WireTitle("sprinter", listOf("ann"), 3.0, listOf(0), WireSentence("sprinter.name", emptyMap()), WireSentence("sprinter.line", emptyMap()))))
        val PICKS = PicksResponse(emptyList(), TITLES, listOf(WirePersonality("ann", "wanderer", WireSentence("wanderer.name", emptyMap()), WireSentence("wanderer.lineAll", emptyMap()))))
    }
}
