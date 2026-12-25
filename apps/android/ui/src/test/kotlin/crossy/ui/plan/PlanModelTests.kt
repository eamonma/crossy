package crossy.ui.plan

import crossy.protocol.Plan
import crossy.protocol.Usage
import java.time.Instant
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The account's plan while the app is open (PROTOCOL.md section 12f): who asks, when, and the card that is
// closed once and for good. Twin of iOS PlanModelTests.

@OptIn(ExperimentalCoroutinesApi::class)
class PlanModelTests {
    private var server = PlanStandIn()
    private val shelf = PlanShelf.InMemory()
    private val start = 1_800_000_000_000

    /** The model waits for a reset for as long as the app is open, so it lives in the background. */
    private fun TestScope.signedIn(features: List<String> = listOf("slop"), isGuest: Boolean = false): PlanModel {
        val model = PlanModel(server, backgroundScope, shelf, now = { start + testScheduler.currentTime })
        model.inFront(true)
        model.account("mara", features, isGuest)
        runCurrent()
        return model
    }

    private fun at(seconds: Int): String = Instant.ofEpochMilli(start + seconds * 1000L).toString()

    // MARK: Who asks

    @Test
    fun `an account with Slop reads its plan, PROTOCOL 12f`() = runTest {
        val model = signedIn()
        assertEquals(listOf("usage"), server.calls)
        assertEquals(Plan.DELUXE, model.shown?.plan)
        assertEquals(5, model.slopPuzzles?.left)
    }

    @Test
    fun `a guest, and an account without Slop, ask for nothing, PROTOCOL 12f`() = runTest {
        for ((features, isGuest) in listOf(listOf("slop") to true, emptyList<String>() to false, listOf("crews") to false)) {
            server = PlanStandIn()
            server.answer = PlanMade.usage(card = true)
            val model = signedIn(features, isGuest)
            model.inFront(false)
            model.inFront(true)
            model.refresh()
            model.closeCard()
            runCurrent()
            assertEquals(emptyList<String>(), server.calls)
            assertFalse(model.hasSection)
            assertNull(model.card)
        }
    }

    @Test
    fun `with nothing counted there is no plan and no card, PROTOCOL 12f`() = runTest {
        server.answer = Usage(Plan.DELUXE, emptyList(), card = true)
        val model = signedIn()
        assertFalse(model.hasSection)
        assertNull(model.shown)
        assertNull(model.card)
    }

    @Test
    fun `no answer is said, and Try again asks again`() = runTest {
        server.answer = null
        val model = signedIn()
        assertTrue(model.hasSection)
        assertTrue(model.hasFailed)
        server.answer = PlanMade.usage(Plan.FREE)
        model.retry()
        assertFalse(model.hasFailed)
        assertEquals(Plan.FREE, model.shown?.plan)
        // What is known is not taken away by one read that failed.
        server.answer = null
        model.refresh()
        assertFalse(model.hasFailed)
        assertEquals(Plan.FREE, model.shown?.plan)
    }

    @Test
    fun `nothing of one account is shown to another`() = runTest {
        val model = signedIn()
        server.before = {
            server.before = {}
            server.answer = null
            model.account("ivo", listOf("slop"), isGuest = false)
        }
        model.refresh()
        runCurrent()
        assertNull(model.shown, "Mara's answer came after Ivo did")
        assertTrue(model.hasFailed)
        model.forget()
        assertFalse(model.hasSection)
    }

    // MARK: Fresh counts

    @Test
    fun `coming to the front reads again, and being behind does not`() = runTest {
        val model = signedIn()
        model.inFront(false)
        runCurrent()
        assertEquals(1, server.reads)
        model.inFront(true)
        runCurrent()
        assertEquals(2, server.reads)
    }

    /** A read that was out before the puzzle was asked for does not know of the puzzle. */
    @Test
    fun `a read asked for during another reads once more`() = runTest {
        val model = signedIn()
        server.before = {
            server.before = {}
            server.answer = PlanMade.usage(left = 4)
            repeat(2) { backgroundScope.launch { model.refresh() } }
            kotlinx.coroutines.delay(10)
        }
        model.refresh()
        assertEquals(3, server.reads, "the first, this one, and one more for both")
        assertEquals(4, model.slopPuzzles?.left)
    }

    @Test
    fun `when the count is due to reset, the count is read again`() = runTest {
        server.answer = PlanMade.usage(left = 0, resetsAt = at(600))
        val model = signedIn()
        server.answer = PlanMade.usage()
        advanceTimeBy(600_500)
        assertEquals(1, server.reads)
        advanceTimeBy(1_000)
        assertEquals(2, server.reads)
        assertEquals(5, model.slopPuzzles?.left)
        advanceTimeBy(3_600_000)
        assertEquals(2, server.reads, "nothing used, and nothing to wait for")
    }

    /** A phone whose clock is ahead must not ask over and over. */
    @Test
    fun `a reset that has passed is looked for now and then`() = runTest {
        server.answer = PlanMade.usage(left = 0, resetsAt = at(-5))
        signedIn()
        advanceTimeBy(29_000)
        assertEquals(1, server.reads)
        advanceTimeBy(2_000)
        assertEquals(2, server.reads)
    }

    @Test
    fun `behind another app no reset is asked after`() = runTest {
        server.answer = PlanMade.usage(left = 0, resetsAt = at(600))
        signedIn().inFront(false)
        advanceTimeBy(700_000)
        assertEquals(1, server.reads)
    }

    // MARK: The card

    @Test
    fun `the card is closed once and stays closed, PROTOCOL 12f`() = runTest {
        server.answer = PlanMade.usage(card = true)
        val model = signedIn()
        assertEquals(Plan.DELUXE, model.card?.plan)
        model.closeCard()
        assertNull(model.card, "at once")
        runCurrent()
        assertEquals(1, server.closings)
        model.closeCard()
        runCurrent()
        assertEquals(1, server.closings)
        server.answer = PlanMade.usage()
        model.refresh()
        assertNull(model.card)
        assertNull(shelf.closedCardOf)
    }

    @Test
    fun `an answer on its way does not bring the card back`() = runTest {
        server.answer = PlanMade.usage(card = true)
        val model = signedIn()
        server.before = { call ->
            if (call == "usage") {
                server.before = {}
                model.closeCard()
                kotlinx.coroutines.delay(10)
            }
        }
        model.refresh()
        assertEquals(1, server.closings)
        assertNull(model.card)
    }

    /** Closed with no network: closed here, also after the app is opened again, and told to the server then. */
    @Test
    fun `a card closed offline is told later`() = runTest {
        server.answer = PlanMade.usage(card = true)
        server.closes = false
        signedIn().closeCard()
        runCurrent()
        assertEquals(1, server.closings)
        assertEquals("mara", shelf.closedCardOf)

        server.closes = true
        val next = signedIn()
        assertNull(next.card)
        assertEquals(2, server.closings)
        assertNull(shelf.closedCardOf)
    }

    /** Put on another plan and back since: that is a new card. */
    @Test
    fun `a new card is shown`() = runTest {
        server.answer = PlanMade.usage(card = true)
        val model = signedIn()
        model.closeCard()
        runCurrent()
        model.refresh()
        assertNotNull(model.card)
    }

    @Test
    fun `only Deluxe has a card`() = runTest {
        server.answer = PlanMade.usage(Plan.FREE, card = true)
        assertNull(signedIn().card)
    }
}
