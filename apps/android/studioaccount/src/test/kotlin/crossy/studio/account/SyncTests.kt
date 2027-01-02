package crossy.studio.account

import crossy.studio.StudioDocument
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * One puzzle and its account copy, step by step, as design/studio/ARCHITECTURE.md section 4.3 tells it. No clock, network or
 * storage: events go in and what to do comes out. Every case of apps/web/src/studio/account/sync.test.ts, in its order.
 */
class SyncTests {
    private val base = drawn("...")
    private val nothing = SyncRecord()
    private val offline = SyncEvent.Answered(AccountAnswer.None(NoAnswer.Offline()))

    private fun at(revision: Int, document: StudioDocument) = SyncRecord(base = Held(revision, document))
    private fun answered(answer: AccountAnswer) = SyncEvent.Answered(answer)
    private fun opened(revision: Int, row: String) = answered(AccountAnswer.Opened(Held(revision, drawn(row)), 0, 0))
    private fun saved(revision: Int) = answered(AccountAnswer.Saved(revision))

    /** A puzzle being synced, with the documents drawn. */
    private class Puzzle(record: SyncRecord, row: String, merge: Merge = ALWAYS_CLASH) {
        private var now = 0L
        private val state = SyncState(record, drawn(row), 0, merge)
        val due: Long? get() = state.dueAt
        val record: SyncRecord get() = state.record
        val status: SyncStatus get() = state.status

        fun put(event: SyncEvent): List<String> = state.step(event, now).map(::told)
        fun type(row: String) = put(SyncEvent.Edited(drawn(row)))

        /** Go on by this long, and do what is due. */
        fun wait(time: Long): List<String> {
            now += time
            return put(SyncEvent.Tick)
        }

        private fun told(effect: Effect): String = when (effect) {
            Effect.Keep -> "keep"
            Effect.Clashed -> "clashed"
            Effect.Forget -> "forget"
            is Effect.Show -> "show ${effect.document.row}"
            is Effect.Ask -> when (val call = effect.call) {
                is Call.Open -> "open unless ${call.known}"
                Call.Restore -> "restore"
                is Call.Save -> "save ${call.sent.document.row} over ${call.sent.from}" + if (call.sent.keepPrevious) ", keeping it" else ""
            }
        }
    }

    // MARK: saving a puzzle in the account

    @Test
    fun createsANewPuzzleAtOnce() {
        val p = Puzzle(nothing, "C..")
        assertEquals(listOf("keep", "save C.. over null"), p.wait(0))
        assertEquals(listOf("keep"), p.put(saved(1)))
        assertEquals(at(1, drawn("C..")), p.record)
        assertEquals(SyncStatus.Saved, p.status)
    }

    @Test
    fun doesNotMakeAFirstSaveWaitForTheMakerToStopTyping() {
        val p = Puzzle(nothing, "C..")
        p.type("CA.")
        assertEquals(listOf("keep", "save CA. over null"), p.wait(0))
    }

    @Test
    fun waitsOnceAFirstSaveWasRefused_soTypingDoesNotAskAtEveryLetter() {
        val p = Puzzle(nothing, "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.Refused(Refusal.TOO_MANY)))
        assertEquals(SyncStatus.Refused(Refusal.TOO_MANY), p.status)
        p.type("CA.")
        p.type("CAT")
        assertEquals(emptyList<String>(), p.wait(QUIET_TIME - 1))
        assertEquals(listOf("keep", "save CAT over null"), p.wait(1))
    }

    @Test
    fun doesNotLookForAPuzzleTheAccountWasNeverGiven() {
        val p = Puzzle(nothing, "C..")
        assertEquals(emptyList<String>(), p.put(SyncEvent.Look))
        assertEquals(listOf("keep", "save C.. over null"), p.wait(0))
    }

    @Test
    fun sendsTwoSecondsAfterTheLastChange_andAtLeastEveryTenWhileTheyKeepComing() {
        val p = Puzzle(at(3, base), "...")
        p.type("C..")
        assertEquals(SyncStatus.Saving, p.status)
        assertEquals(emptyList<String>(), p.wait(QUIET_TIME - 1))
        p.type("CA.")
        assertEquals(emptyList<String>(), p.wait(QUIET_TIME - 1))
        assertEquals(listOf("keep", "save CA. over 3"), p.wait(1))
        p.put(saved(4))

        val firstSent = (1..20).first { i ->
            p.type(if (i % 2 == 0) "CAT" else "CAB")
            p.wait(1000).isNotEmpty()
        }
        assertEquals(LONGEST_WAIT, firstSent * 1000L)
    }

    @Test
    fun sendsNothingForAChangeThatWasTakenBack() {
        val p = Puzzle(at(3, base), "...")
        p.type("C..")
        p.type("...")
        assertEquals(listOf("keep"), p.wait(LONGEST_WAIT))
        assertEquals(SyncStatus.Saved, p.status)
        assertNull(p.due)
    }

    @Test
    fun sendsWhatWasTypedWhileASaveWasOnItsWay() {
        val p = Puzzle(at(3, base), "C..")
        assertEquals(listOf("keep", "save C.. over 3"), p.wait(0))
        p.type("CA.")
        assertEquals(emptyList<String>(), p.wait(LONGEST_WAIT))
        assertEquals(listOf("keep", "save CA. over 4"), p.put(saved(4)))
    }

    @Test
    fun remembersWhatItSentBeforeSending_andSendsThatAgainUntilItHears_INVS6() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        assertEquals(Sent(drawn("C.."), from = 3, keepPrevious = false), p.record.sent)
        p.type("CA.")
        assertEquals(emptyList<String>(), p.put(offline))
        assertEquals(SyncStatus.Offline, p.status)
        assertEquals(listOf("save C.. over 3"), p.wait(p.due!!))
        assertEquals(listOf("keep", "save CA. over 4"), p.put(saved(4)))
    }

    @Test
    fun takesUpASaveThatAClosedAppNeverHeardAbout_INVS6() {
        val p = Puzzle(SyncRecord(Held(3, base), Sent(drawn("C.."), from = 3, keepPrevious = false)), "CA.")
        assertEquals(listOf("save C.. over 3"), p.wait(0))
        // It had landed: the account has it as revision 4 and says so again.
        assertEquals(listOf("keep", "save CA. over 4"), p.put(saved(4)))
    }

    @Test
    fun waitsLongerAfterEachFailure_asLongAsTheAccountAsks_andNotOnceBackOnline() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        var now = 0L
        val waits = List(8) {
            p.put(offline)
            val next = p.due!! - now
            now += next
            assertEquals(listOf("save C.. over 3"), p.wait(next))
            next
        }
        assertEquals(waits.sorted(), waits)
        assertTrue(waits.last() <= 60_000)
        p.put(answered(AccountAnswer.None(NoAnswer.Offline(retryAfter = 90_000))))
        assertEquals(90_000, p.due!! - now)
        assertEquals(listOf("save C.. over 3"), p.put(SyncEvent.Now))
    }

    // MARK: a puzzle changed on another device

    @Test
    fun showsTheOtherDevicesChangesWhenThereAreNoneHere() {
        val p = Puzzle(at(3, base), "...")
        assertEquals(listOf("open unless 3"), p.put(SyncEvent.Look))
        assertEquals(listOf("show D..", "keep"), p.put(opened(4, "D..")))
        assertEquals(at(4, drawn("D..")), p.record)
        assertEquals(listOf("open unless 4"), p.put(SyncEvent.Look))
        assertEquals(emptyList<String>(), p.put(answered(AccountAnswer.Unchanged)))
        assertEquals(SyncStatus.Saved, p.status)
    }

    @Test
    fun mergesWhenItCan_showsIt_andSavesTheResult_INVS6() {
        val asked = mutableListOf<List<String>>()
        val p = Puzzle(at(3, base), "C..") { base, mine, theirs ->
            asked += listOf(base.row, mine.row, theirs.row)
            drawn("C.D")
        }
        p.wait(0)
        assertEquals(listOf("open unless null"), p.put(answered(AccountAnswer.ChangedElsewhere)))
        assertEquals(listOf("show C.D", "keep", "save C.D over 4"), p.put(opened(4, "..D")))
        assertEquals(listOf(listOf("...", "C..", "..D")), asked)
        assertEquals(listOf("keep"), p.put(saved(5)))
    }

    @Test
    fun aClashKeepsWhatIsHere_andTheOtherCopyAsAVersion_INVS6() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.ChangedElsewhere))
        assertEquals(listOf("keep", "save C.. over 4, keeping it"), p.put(opened(4, "D..")))
        assertEquals(listOf("keep", "clashed"), p.put(saved(5)))
        assertEquals(at(5, drawn("C..")), p.record)
    }

    @Test
    fun aClashThatIsOvertakenIsJudgedAgainFromTheSameStart_INVS6() {
        val asked = mutableListOf<List<String>>()
        val p = Puzzle(at(3, base), "C..") { base, mine, theirs ->
            asked += listOf(base.row, mine.row, theirs.row)
            null
        }
        p.wait(0)
        p.put(answered(AccountAnswer.ChangedElsewhere))
        p.put(opened(4, "D.."))
        p.put(answered(AccountAnswer.ChangedElsewhere))
        assertEquals(listOf("keep", "save C.. over 5, keeping it"), p.put(opened(5, "E..")))
        assertEquals(listOf("...", "C..", "E.."), asked.last())
    }

    @Test
    fun findsItsOwnSaveThere_andGoesOnFromIt() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.type("CA.")
        p.put(answered(AccountAnswer.ChangedElsewhere))
        assertEquals(listOf("keep"), p.put(opened(4, "C..")))
        assertEquals(listOf("keep", "save CA. over 4"), p.wait(QUIET_TIME))
    }

    /** Created, never heard, and changed elsewhere since. What was created is not known for sure. */
    @Test
    fun withNoCopyBothDevicesStartedFrom_keepsBoth_INVS6() {
        val p = Puzzle(nothing, "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.ChangedElsewhere))
        assertEquals(listOf("keep", "save C.. over 2, keeping it"), p.put(opened(2, "D..")))
    }

    // MARK: when the account will not take a save

    @Test
    fun aPuzzleDeletedElsewhereKeepsItsCopyHere_andRestoringItSendsTheRest_INVS6() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        assertEquals(emptyList<String>(), p.put(answered(AccountAnswer.Deleted)))
        assertEquals(SyncStatus.Deleted, p.status)
        p.type("CA.")
        assertEquals(emptyList<String>(), p.wait(LONGEST_WAIT))
        assertEquals(listOf("restore"), p.put(SyncEvent.Restore))
        assertEquals(listOf("open unless 3"), p.put(answered(AccountAnswer.Restored)))
        assertEquals(listOf("save C.. over 3"), p.put(answered(AccountAnswer.Unchanged)))
        assertEquals(listOf("keep", "save CA. over 4"), p.put(saved(4)))
    }

    @Test
    fun neverMakesAPuzzleAgainThatTheAccountNoLongerHas_whateverWasAsked() {
        val asks = listOf<Puzzle.() -> Unit>(
            { put(SyncEvent.Look) },
            {
                type("C..")
                wait(QUIET_TIME)
            },
            {
                put(SyncEvent.Look)
                put(answered(AccountAnswer.Deleted))
                put(SyncEvent.Restore)
            },
        )
        for (ask in asks) {
            val p = Puzzle(at(3, base), "...")
            p.ask()
            assertEquals(listOf("forget"), p.put(answered(AccountAnswer.Gone)))
            assertEquals(SyncStatus.Gone, p.status)
            p.type("CA.")
            assertEquals(emptyList<String>(), p.wait(LONGEST_WAIT))
            for (event in listOf(SyncEvent.Now, SyncEvent.Look, SyncEvent.Restore)) assertEquals(emptyList<String>(), p.put(event))
        }
    }

    @Test
    fun doesNotLoseAPressOfRestoreMadeWhileItWasAskingAfterThePuzzle() {
        val p = Puzzle(at(3, base), "...")
        p.put(SyncEvent.Look)
        p.put(answered(AccountAnswer.Deleted))
        p.put(SyncEvent.Look)
        assertEquals(emptyList<String>(), p.put(SyncEvent.Restore))
        assertEquals(listOf("restore"), p.put(answered(AccountAnswer.Deleted)))
        p.put(answered(AccountAnswer.Restored))
        p.put(answered(AccountAnswer.Unchanged))
        assertEquals(SyncStatus.Saved, p.status)
        // It was for that time only.
        p.put(SyncEvent.Look)
        assertEquals(emptyList<String>(), p.put(answered(AccountAnswer.Deleted)))
    }

    @Test
    fun noticesWhenAnotherDeviceBringsThePuzzleBack() {
        val p = Puzzle(at(3, base), "...")
        p.put(SyncEvent.Look)
        p.put(answered(AccountAnswer.Deleted))
        assertEquals(listOf("open unless 3"), p.put(SyncEvent.Look))
        p.put(answered(AccountAnswer.Unchanged))
        assertEquals(SyncStatus.Saved, p.status)
    }

    @Test
    fun waitsForASignIn_thenSendsTheSameDocument() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.None(NoAnswer.NotSignedIn)))
        assertEquals(SyncStatus.NotSignedIn, p.status)
        assertEquals(emptyList<String>(), p.wait(LONGEST_WAIT))
        assertEquals(listOf("save C.. over 3"), p.put(SyncEvent.Now))
    }

    @Test
    fun stopsForANewerApp_whateverIsAskedOfIt_INVS9() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.TooNew))
        p.type("CA.")
        assertEquals(emptyList<String>(), p.put(SyncEvent.Now))
        assertEquals(emptyList<String>(), p.put(SyncEvent.Look))
        assertEquals(SyncStatus.TooNew, p.status)
    }

    @Test
    fun doesNotRepeatADocumentThatWasRefused_andTriesTheNextOne() {
        val p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(answered(AccountAnswer.Refused(Refusal.TOO_LARGE)))
        assertEquals(SyncStatus.Refused(Refusal.TOO_LARGE), p.status)
        assertNull(p.due)
        p.type("CA.")
        assertEquals(listOf("keep", "save CA. over 3"), p.wait(QUIET_TIME))
    }
}
