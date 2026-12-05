// The Reactions page's edit rules and state (design/settings/UX.md, "Reactions"; twin of apps/ios
// ReactionSetEdit.swift and the state SettingsReactionsPage.swift holds). One commit model: a pick
// replaces the selected emoji and saves at once through PATCH /me; a pick already in the set swaps the
// two, so the grid never builds a duplicate (the web's swap rule, now on every platform). Reset to
// defaults stands only when the set differs from the defaults (D25: null is the default five). No
// Edit, no Save, no Cancel, no draft.
//
// The rules are a pure object and the page state a Compose-observable model with the save injected,
// so both are JVM-testable with no device. The set is byte-exact and never normalized (§12): a pick
// is gated locally by the vector-pinned :protocol ReactionSetSpec, and the server's REACTION_SET_*
// 422 stays the authority the inline error surfaces when the two ever disagree. The save keeps
// Android's resilient loop (transport weather and a 429 retry within a bound, never a sign-out,
// INV-11), so a pick on a flaky network still lands.

package crossy.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.ReactionSetSpec
import java.text.BreakIterator
import kotlinx.coroutines.delay

object ReactionSetEdit {
    /** The Suggested grid's columns. The grid's last cell is the "any emoji" cell. */
    const val GRID_COLUMNS = 8

    /** The house picks (owner strawman 2026-07-14, extended for the redesign's full rows; verbatim
     *  the iOS list): the default five first, so a person can always pick their way back, then the
     *  crowd favorites. With the trailing "any emoji" cell, three rows of eight. */
    val suggested: List<String> = listOf(
        "🔥", "🤔", "🐐", "💀", "😭", "🎉", "👀", "😎",
        "🤯", "❤️", "👏", "🧠", "🙏", "✨", "😤", "🥳",
        "💯", "👍", "😂", "🎯", "🙌", "😮", "😅",
    )

    /** The set after placing [emoji] at [index]: a straight replace, or a swap when the emoji already
     *  stands elsewhere in the set. Picking the emoji already at [index] returns the set unchanged. */
    fun placing(emoji: String, index: Int, set: List<String>): List<String> {
        if (index !in set.indices) return set
        val next = set.toMutableList()
        val existing = set.indexOf(emoji)
        if (existing >= 0) {
            next[existing] = set[index]
            next[index] = emoji
        } else {
            next[index] = emoji
        }
        return next
    }

    /** Whether the Reset to defaults row stands: only for a personal set that differs from the
     *  default five (resetting the defaults would be a no-op write). */
    fun showsReset(personal: List<String>?): Boolean =
        personal != null && personal != ReactionSetSpec.defaultSet

    /** What the any-emoji field does with an edit (the iOS sheet's filter). */
    sealed interface Entry {
        /** A single emoji stands: pick it at once. */
        data class Pick(val emoji: String) : Entry

        /** Anything else: filter back to the previous value and show the gentle rule. */
        data object Refuse : Entry

        /** The field emptied: nothing to pick, and the rule stands down. */
        data object Clear : Entry
    }

    /** The any-emoji field's gate: a single emoji picks; more than one grapheme keeps only the newest
     *  when it stands alone as an emoji (the keyboard appended); anything else filters out with the
     *  rule. Graphemes split by the platform BreakIterator (extended grapheme clusters on Android's
     *  ICU and on JDK 20+), so a skin-toned or ZWJ emoji is one unit. */
    fun entry(old: String, new: String): Entry {
        if (new.isEmpty()) return Entry.Clear
        if (ReactionSetSpec.isReactionEmoji(new)) return Entry.Pick(new)
        val newest = lastGrapheme(new)
        if (newest != new && ReactionSetSpec.isReactionEmoji(newest)) return Entry.Pick(newest)
        return Entry.Refuse
    }

    private fun lastGrapheme(s: String): String {
        val it = BreakIterator.getCharacterInstance()
        it.setText(s)
        val end = it.last()
        val start = it.previous()
        return if (start == BreakIterator.DONE) s else s.substring(start, end)
    }
}

/**
 * The result of one `PATCH /me {reactionSet}` attempt, the composition root's mapping of the API's
 * outcome into the four cases the save loop acts on (the DisplayNameOutcome twin). Kept
 * transport-agnostic so the model is testable with scripted outcomes.
 */
sealed interface ReactionSetOutcome {
    /** The write confirmed; adopt the server's canonical set (null = the defaults). */
    data class Saved(val canonical: List<String>?) : ReactionSetOutcome

    /** A named REACTION_SET_* rejection (422): keep the set, show the inline error, do not retry. */
    data class Rejected(val code: String) : ReactionSetOutcome

    /** Transport weather or a 5xx: auto-retry within the bound. `code` is a stable tag or null. */
    data class Retryable(val code: String?) : ReactionSetOutcome

    /** A 429: wait out `retryAfterSeconds` (or the backoff when the header was absent), then retry. */
    data class RateLimited(val retryAfterSeconds: Double?) : ReactionSetOutcome
}

/**
 * The Reactions page's state: the saved personal set (null = the defaults), the selected emoji (the
 * replace target), the save in flight, and the inline error keyed on its code. Every change saves on
 * pick; `onSaved` reports the adopted canonical set upward so an open room's fan follows.
 */
class ReactionSetEditorModel(
    initialPersonal: List<String>?,
    private val save: suspend (List<String>?) -> ReactionSetOutcome,
    private val onSaved: (List<String>?) -> Unit = {},
    private val maxAutoRetries: Int = 3,
    private val baseBackoffMillis: Long = 400,
    private val sleep: suspend (Long) -> Unit = { delay(it) },
) {
    /** The last server-confirmed personal set, or null when the account is on the defaults. Only a
     *  value the spec accepts is adopted, so a misbehaving server can never wedge the page. */
    var personal by mutableStateOf(initialPersonal?.takeIf { ReactionSetSpec.validate(it) == null })
        private set

    /** The five the stage shows, in order: the saved set, else the defaults. */
    val slots: List<String> get() = personal ?: ReactionSetSpec.defaultSet

    /** The selected emoji's position, the replace target. The first is selected on arrival. */
    var selected by mutableStateOf(0)
        private set

    /** A save (the initial attempt plus any auto-retries) is in flight. */
    var isSaving by mutableStateOf(false)
        private set

    /** The last pick or save ended in a shown error. */
    var hasError by mutableStateOf(false)
        private set

    /** The code the inline error is keyed on; null with [hasError] is network weather. */
    var errorCode by mutableStateOf<String?>(null)
        private set

    /** The inline sentence under the stage, or null. */
    val errorMessage: String? get() = if (hasError) ArrivalCopy.reactionSetError(errorCode) else null

    /** The Reset to defaults row stands only when the set differs from the defaults. */
    val showsReset: Boolean get() = ReactionSetEdit.showsReset(personal)

    fun select(index: Int) {
        if (index in slots.indices) selected = index
    }

    /** A pick lands on the selected emoji (or swaps with its twin), gated locally by the spec so a bad
     *  set names its rule without a round trip, then saves at once. */
    suspend fun pick(emoji: String) {
        if (isSaving) return
        val candidate = ReactionSetEdit.placing(emoji, selected, slots)
        if (candidate == slots) return
        ReactionSetSpec.validate(candidate)?.let { violation ->
            errorCode = violation.wire
            hasError = true
            return
        }
        runSave(candidate)
    }

    /** Back to the default five: a `PATCH /me {reactionSet: null}` write. */
    suspend fun reset() {
        if (isSaving || !showsReset) return
        runSave(null)
    }

    /**
     * The one write path (PATCH /me; null resets). A confirmed write adopts the canonical set, so the
     * stage re-renders and the open fan follows; a REACTION_SET_* rejection renders inline and the set
     * stands; transport/5xx auto-retries with backoff; a 429 waits out its Retry-After; after the
     * bounded retries it hands control back with a retryable error. Never signs out (INV-11).
     */
    private suspend fun runSave(target: List<String>?) {
        isSaving = true
        hasError = false
        errorCode = null
        var attempt = 0
        try {
            while (true) {
                when (val outcome = save(target)) {
                    is ReactionSetOutcome.Saved -> {
                        personal = outcome.canonical?.takeIf { ReactionSetSpec.validate(it) == null }
                        onSaved(personal)
                        return
                    }
                    is ReactionSetOutcome.Rejected -> {
                        errorCode = outcome.code
                        hasError = true
                        return
                    }
                    is ReactionSetOutcome.Retryable -> {
                        if (attempt >= maxAutoRetries) {
                            errorCode = outcome.code
                            hasError = true
                            return
                        }
                        attempt += 1
                        sleep(baseBackoffMillis * attempt)
                    }
                    is ReactionSetOutcome.RateLimited -> {
                        if (attempt >= maxAutoRetries) {
                            errorCode = "RATE_LIMITED"
                            hasError = true
                            return
                        }
                        attempt += 1
                        val delayMillis = outcome.retryAfterSeconds
                            ?.let { (it * 1000).toLong() }
                            ?: (baseBackoffMillis * attempt)
                        sleep(delayMillis)
                    }
                }
            }
        } finally {
            isSaving = false
        }
    }
}
