// The Reactions page's state (design/settings/UX.md, "Reactions"; PROTOCOL.md §9, §12; D25): one
// commit model, every change saves on pick. A pick replaces the selected emoji (or swaps with its
// twin) and writes at once; a local spec violation names its rule without a round trip; a confirmed
// save adopts the server's canonical set; a REACTION_SET_* rejection renders inline and the set
// stands; transport/5xx auto-retries with backoff; a 429 waits out Retry-After; after the bounded
// retries it hands control back, and nothing signs the person out (INV-11). Sleep is injected, so the
// loop runs with no delay under runBlocking.

package crossy.ui

import crossy.protocol.ReactionSetSpec
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class ReactionSetEditorModelTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val defaults = ReactionSetSpec.defaultSet

    /** A save spy: a scripted sequence of outcomes, one per attempt, recording the sets it saw. */
    private class SaveSpy(outcomes: List<ReactionSetOutcome>) {
        private val remaining = outcomes.toMutableList()
        val calls = mutableListOf<List<String>?>()

        fun next(set: List<String>?): ReactionSetOutcome {
            calls.add(set)
            return if (remaining.size > 1) remaining.removeAt(0) else remaining.firstOrNull()
                ?: ReactionSetOutcome.Retryable(null)
        }
    }

    private fun makeModel(
        initialPersonal: List<String>? = null,
        outcomes: List<ReactionSetOutcome>,
        maxAutoRetries: Int = 3,
        onSaved: (List<String>?) -> Unit = {},
    ): Pair<ReactionSetEditorModel, SaveSpy> {
        val spy = SaveSpy(outcomes)
        val model = ReactionSetEditorModel(
            initialPersonal = initialPersonal,
            save = { set -> spy.next(set) },
            onSaved = onSaved,
            maxAutoRetries = maxAutoRetries,
            baseBackoffMillis = 0,
            sleep = { },
        )
        return model to spy
    }

    @Test
    fun nullInitialPersonalStartsOnTheDefaults_withTheFirstSelected_PROTOCOL9() {
        val (model, _) = makeModel(outcomes = listOf(ReactionSetOutcome.Saved(null)))
        assertEquals(defaults, model.slots, "a null personal set shows the default five")
        assertEquals(0, model.selected, "the first emoji is the replace target on arrival")
        assertFalse(model.showsReset, "already on the defaults: nothing to reset")
    }

    @Test
    fun aChosenInitialSetShowsAndOffersReset_settingsUX() {
        val chosen = listOf("🦆", "👍🏽", "❤️‍🔥", "🇨🇦", "🫶")
        val (model, _) = makeModel(initialPersonal = chosen, outcomes = listOf(ReactionSetOutcome.Saved(null)))
        assertEquals(chosen, model.slots)
        assertTrue(model.showsReset, "a custom set can be reset to defaults")
    }

    @Test
    fun aPickSavesAtOnce_andAdoptsTheCanonicalSet_settingsUX() {
        var adopted: List<String>? = defaults
        val chosen = listOf("🦆", "🤔", "🐐", "💀", "😭")
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Saved(chosen)), onSaved = { adopted = it })
        runBlocking { model.pick("🦆") }
        assertEquals(listOf(chosen), spy.calls, "the whole set is written on the pick, no Save step")
        assertEquals(chosen, model.personal, "the confirmed canonical set is adopted")
        assertEquals(chosen, model.slots)
        assertEquals(chosen, adopted, "and reported upward for the room fan")
        assertFalse(model.isSaving)
    }

    @Test
    fun aPickAlreadyInTheSetSwapsWithTheSelected_neverADuplicate_D25() {
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Saved(listOf("🐐", "🤔", "🔥", "💀", "😭"))))
        model.select(0)
        runBlocking { model.pick("🐐") }
        assertEquals(listOf("🐐", "🤔", "🔥", "💀", "😭"), spy.calls.single())
    }

    @Test
    fun pickingTheSelectedEmojiWritesNothing_settingsUX() {
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Saved(null)))
        runBlocking { model.pick("🔥") }
        assertEquals(0, spy.calls.size)
    }

    @Test
    fun aLocallyInvalidPickNamesItsRuleWithoutARoundTrip_PROTOCOL12() {
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Saved(null)))
        runBlocking { model.pick("ab") }
        assertEquals(0, spy.calls.size, "a locally-invalid set never reaches the wire")
        assertTrue(model.hasError)
        assertEquals(Copy.settings.reactions.error.invalid, model.errorMessage)
        assertEquals(defaults, model.slots, "the set stands")
    }

    @Test
    fun resetSavesAnExplicitNullAndReturnsToDefaults_PROTOCOL12() {
        var adopted: List<String>? = listOf("x")
        val chosen = listOf("🦆", "👍🏽", "❤️‍🔥", "🇨🇦", "🫶")
        val (model, spy) = makeModel(
            initialPersonal = chosen,
            outcomes = listOf(ReactionSetOutcome.Saved(null)),
            onSaved = { adopted = it },
        )
        runBlocking { model.reset() }
        assertNull(spy.calls[0], "reset writes an explicit null, the reset command")
        assertNull(model.personal, "the account is back on the defaults")
        assertNull(adopted, "null reported upward = the defaults")
        assertEquals(defaults, model.slots)
        assertFalse(model.showsReset, "nothing to reset once on the defaults")
    }

    @Test
    fun aNamedRejectionRendersInline_andTheSetStands_notALockout_PROTOCOL12() {
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Rejected("REACTION_SET_INVALID")))
        // 🐐‍🔥 is a non-RGI ZWJ chain: the local heuristic accepts it (the documented superset), so it
        // saves, but the server answers 422 REACTION_SET_INVALID, the authority.
        runBlocking { model.pick("🐐‍🔥") }
        assertTrue(model.hasError)
        assertEquals(Copy.settings.reactions.error.invalid, model.errorMessage)
        assertEquals(defaults, model.slots, "the saved set stands")
        assertEquals(1, spy.calls.size, "a named rejection does not retry")
    }

    @Test
    fun transientFailureAutoRetriesThenSucceeds_neverSignsOut_INV11() {
        val chosen = listOf("🦆", "🤔", "🐐", "💀", "😭")
        val (model, spy) = makeModel(
            outcomes = listOf(
                ReactionSetOutcome.Retryable(null),
                ReactionSetOutcome.Retryable(null),
                ReactionSetOutcome.Saved(chosen),
            ),
        )
        runBlocking { model.pick("🦆") }
        assertEquals(chosen, model.personal, "the retry eventually lands the set")
        assertFalse(model.hasError)
        assertEquals(3, spy.calls.size, "two transient failures then a save")
    }

    @Test
    fun boundedRetriesExhaustedHandsControlBack_retryAvailable_INV11() {
        val (model, spy) = makeModel(outcomes = listOf(ReactionSetOutcome.Retryable(null)), maxAutoRetries = 2)
        runBlocking { model.pick("🦆") }
        assertTrue(model.hasError, "a retryable error is shown")
        assertEquals(Copy.settings.errors.network, model.errorMessage)
        assertFalse(model.isSaving)
        assertEquals(3, spy.calls.size, "1 initial + 2 bounded retries")
        // Retry is the same pick again (never a hard wall).
        runBlocking { model.pick("🦆") }
        assertEquals(6, spy.calls.size)
    }

    @Test
    fun rateLimitedHonorsRetryThenSucceeds() {
        val chosen = listOf("🦆", "🤔", "🐐", "💀", "😭")
        val (model, spy) = makeModel(
            outcomes = listOf(ReactionSetOutcome.RateLimited(retryAfterSeconds = 0.0), ReactionSetOutcome.Saved(chosen)),
        )
        runBlocking { model.pick("🦆") }
        assertEquals(chosen, model.personal, "after the rate-limit window the save lands")
        assertEquals(2, spy.calls.size, "one 429 then a save")
    }

    @Test
    fun aNewPickClearsTheStandingError_settingsUX() {
        val (model, _) = makeModel(
            outcomes = listOf(ReactionSetOutcome.Rejected("REACTION_SET_INVALID"), ReactionSetOutcome.Saved(null)),
        )
        runBlocking { model.pick("🐐‍🔥") }
        assertTrue(model.hasError)
        runBlocking { model.pick("🦆") }
        assertFalse(model.hasError)
    }
}
