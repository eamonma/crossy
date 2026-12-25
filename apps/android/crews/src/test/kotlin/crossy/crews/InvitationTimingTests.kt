package crossy.crews

import crossy.crews.InvitationTiming.Answer
import crossy.crews.InvitationTiming.Effect
import crossy.crews.InvitationTiming.Input
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// When `GET /invitations` is asked (PROTOCOL.md section 12d, "When to ask"). The clock is a number the
// test moves. Twin of apps/ios InvitationTimingTests.swift.
class InvitationTimingTests {
    /** 2026-12-22T20:00:00.000Z */
    private val start = 1_797_969_600_000L
    private var now = start
    private var timing = InvitationTiming()

    private fun tell(input: Input): List<Effect> = timing.handle(input, now)
    private fun ask(turn: Int, tag: String?) = listOf(Effect.Ask(turn, tag))
    private fun take(turn: Int) = listOf(Effect.Take(turn))
    private val nothing = emptyList<Effect>()

    /** An account with crews, in front, on home, its first ask answered. */
    private fun settled(tag: String? = "t-1") {
        tell(Input.Features(listOf("crews")))
        tell(Input.Screen("home"))
        assertEquals(ask(1, null), tell(Input.InFront(true)))
        assertEquals(take(1), tell(Input.Answered(1, Answer.List(tag))))
    }

    /** Lets the time pass as a driver would, ticking when due, answering each ask at once. Returns when
     *  each ask went out, in seconds from the start. */
    private fun asks(seconds: Long): List<Long> {
        val end = now + seconds * 1000
        val times = mutableListOf<Long>()
        while (true) {
            val due = timing.dueAt?.takeIf { it <= end } ?: break
            now = maxOf(now, due)
            for (effect in tell(Input.Tick)) {
                times += (now - start) / 1000
                tell(Input.Answered((effect as Effect.Ask).turn, Answer.Unchanged))
            }
        }
        now = end
        return times
    }

    // MARK: - While somebody is looking

    @Test
    fun everyThirtySecondsInFront_PROTOCOL12d() {
        settled()
        assertEquals(listOf(30L, 60L, 90L, 120L), asks(120))
    }

    @Test
    fun nothingInTheBackground_PROTOCOL12d() {
        settled()
        tell(Input.InFront(false))
        assertNull(timing.dueAt)
        for (input in listOf(
            Input.Tick, Input.Online, Input.Acting, Input.Acted, Input.Screen("crew"), Input.Features(listOf("crews")),
        )) {
            assertEquals(nothing, tell(input), "$input")
            assertNull(timing.dueAt, "$input")
        }
    }

    @Test
    fun atOnceOnReturn_andThirtySecondsFromThere_PROTOCOL12d() {
        settled()
        now += 5000
        tell(Input.InFront(false))
        now += 3000
        assertEquals(ask(2, "t-1"), tell(Input.InFront(true)))
        assertEquals(now + 30_000, timing.dueAt)
        assertEquals(nothing, tell(Input.InFront(true)), "it was in front already")
    }

    @Test
    fun atOnceOnComingOnline_onAChangeOfScreen_andAfterAnAnswer_PROTOCOL12d() {
        settled()
        assertEquals(ask(2, "t-1"), tell(Input.Online))
        assertEquals(ask(3, "t-1"), tell(Input.Screen("crew")))
        assertEquals(nothing, tell(Input.Screen("crew")), "the same screen")
        assertEquals(ask(4, null), tell(Input.Acted))
    }

    // MARK: - Accounts with nothing to do with crews

    @Test
    fun nothingWithoutTheFeature_PROTOCOL12d() {
        for (features in listOf(null, emptyList(), listOf("slop"))) {
            timing = InvitationTiming()
            features?.let { tell(Input.Features(it)) }
            for (input in listOf(
                Input.InFront(true), Input.Online, Input.Acted, Input.Tick, Input.Screen("g-1", "2026-12-22T20:00:00Z"),
            )) {
                assertEquals(nothing, tell(input), "$features $input")
            }
            assertNull(timing.dueAt)
        }
    }

    @Test
    fun theFeatureComingAndGoing_whileInFront() {
        tell(Input.InFront(true))
        assertEquals(ask(1, null), tell(Input.Features(listOf("slop", "crews"))))
        assertEquals(nothing, tell(Input.Features(listOf("crews"))), "it was on already")
        tell(Input.Features(emptyList()))
        assertNull(timing.dueAt)
        assertEquals(nothing, tell(Input.Answered(1, Answer.List("t-1"))), "no longer asked for")
        assertEquals(ask(2, null), tell(Input.Features(listOf("crews"))), "from nothing")
    }

    // MARK: - A finish

    @Test
    fun aFinishIsAskedEveryTenSecondsForThreeMinutes_PROTOCOL12d() {
        settled()
        assertEquals(ask(2, "t-1"), tell(Input.Screen("g-1", "2026-12-22T20:00:00.000Z")), "at once")
        assertEquals(listOf(10L, 20L, 30L, 40L, 50L, 60L), asks(60))
        assertEquals((70L..180L step 10).toList() + listOf(210L, 240L), asks(180))
    }

    @Test
    fun theThreeMinutesAreTheFinishs_notTheVisits_PROTOCOL12d() {
        settled()
        // Opened a minute after the solve, and an old finish not fast at all.
        tell(Input.Screen("g-1", "2026-12-22T19:59:00.000Z"))
        assertEquals(12, asks(180).count { it <= 120 })
        tell(Input.Screen("g-2", "2026-12-21T20:00:00.000Z"))
        assertEquals(now + 30_000, timing.dueAt)
    }

    @Test
    fun aBoardThatIsSolvedWhileOnScreen_isAskedAtOnce() {
        settled()
        tell(Input.Screen("g-1"))
        now += 1000
        assertEquals(ask(3, "t-1"), tell(Input.Screen("g-1", "2026-12-22T20:00:01Z")))
        assertEquals(now + 10_000, timing.dueAt)
    }

    /** The solve is on the server's clock. A phone an hour behind it would otherwise ask every ten seconds
     *  for an hour and three minutes. */
    @Test
    fun aPhoneWhoseClockIsBehind_isFastForThreeMinutesAndNoMore() {
        settled()
        tell(Input.Screen("g-1", "2026-12-22T21:00:00.000Z"))
        assertEquals(listOf(210L, 240L, 270L, 300L), asks(300).filter { it > 180 })
    }

    @Test
    fun aTimeThatDoesNotRead_isAnOrdinaryScreen() {
        settled()
        tell(Input.Screen("g-1", "just now"))
        assertEquals(now + 30_000, timing.dueAt)
    }

    // MARK: - The tag and the answers

    @Test
    fun theTagIsTheLastLists_PROTOCOL12d() {
        settled(tag = "t-1")
        assertEquals(ask(2, "t-1"), tell(Input.Online))
        assertEquals(take(2), tell(Input.Answered(2, Answer.Unchanged)))
        assertEquals(ask(3, "t-1"), tell(Input.Online), "304 leaves the tag")
        assertEquals(take(3), tell(Input.Answered(3, Answer.List("t-2"))))
        assertEquals(ask(4, "t-2"), tell(Input.Online))
        assertEquals(take(4), tell(Input.Answered(4, Answer.List(null))))
        assertEquals(ask(5, null), tell(Input.Online), "that list came without one")
    }

    @Test
    fun anAskThatFails_keepsTheTagAndWaitsItsTurn() {
        settled()
        tell(Input.Online)
        assertEquals(nothing, tell(Input.Answered(2, Answer.Failed)))
        assertEquals(now + 30_000, timing.dueAt)
        assertEquals(listOf(30L), asks(30))
        assertEquals(ask(4, "t-1"), tell(Input.Online))
    }

    /** Asked before the person answered, it would put back what they have just pressed. */
    @Test
    fun anAnswerFromBeforeAnotherAsk_isDropped() {
        settled()
        tell(Input.Online)
        assertEquals(ask(3, null), tell(Input.Acted))
        assertEquals(nothing, tell(Input.Answered(2, Answer.List("old"))))
        assertEquals(take(3), tell(Input.Answered(3, Answer.List("new"))))
        assertEquals(nothing, tell(Input.Answered(3, Answer.List("twice"))))
        assertEquals(ask(4, "new"), tell(Input.Online))
    }

    @Test
    fun anAnswerFromBeforeAPress_isDroppedWhileThePressIsOnItsWay() {
        settled()
        tell(Input.Online)
        assertEquals(nothing, tell(Input.Acting))
        assertEquals(nothing, tell(Input.Answered(2, Answer.List("old"))))
        assertEquals(ask(3, null), tell(Input.Acted))
    }

    /** It may have failed, and then the list on screen is still ahead of the server's. */
    @Test
    fun afterAnAct_theTagStaysAwayUntilAListComes() {
        settled()
        tell(Input.Acted)
        tell(Input.Answered(2, Answer.Failed))
        assertEquals(ask(3, null), tell(Input.Online))
    }

    @Test
    fun anActInTheBackground_isStillAskedWholeOnReturn() {
        settled()
        tell(Input.InFront(false))
        tell(Input.Acted)
        assertEquals(ask(2, null), tell(Input.InFront(true)))
    }

    // MARK: - The clock

    @Test
    fun aTickThatComesEarly_asksNothing() {
        settled()
        now += 29_999
        assertEquals(nothing, tell(Input.Tick))
        now += 1
        assertEquals(ask(2, "t-1"), tell(Input.Tick))
    }

    @Test
    fun aClockSetBack_doesNotStopTheAsking() {
        settled()
        now -= 3_600_000
        assertEquals(ask(2, "t-1"), tell(Input.Tick))
        assertEquals(now + 30_000, timing.dueAt)
    }
}
