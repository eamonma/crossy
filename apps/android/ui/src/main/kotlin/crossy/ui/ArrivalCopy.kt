// The code-to-key maps (EXPERIENCE.md §5, ID-5), twin of apps/ios ArrivalCopy.swift. It holds no
// wording: every sentence is a catalog key (copy/*.yaml), and the lexicon's verbatim sentences live
// in copy/join.yaml. Errors key on the stable §12 code STRING (PROTOCOL.md §12), one sentence per
// code: :ui does not import :api (AAD-2), and the codes are strings on the wire anyway, so the
// composition root passes the code through and the raw string never reaches the screen.

package crossy.ui

import crossy.protocol.DisplayName
import crossy.ui.copy.Copy

/** A failed arrival call as the screens consume it: the stable code when the server spoke, null
 *  when the network never answered. The sentence derives from the code alone, never from server
 *  prose. */
data class ArrivalFailure(val code: String?) {
    /** DENIED is honest and final (EXPERIENCE.md §3 Join): the denylist does not change on retry,
     *  so the join screen stops inviting one. */
    val isFinal: Boolean get() = code == "DENIED"

    val sentence: String get() = ArrivalCopy.sentence(code)

    companion object {
        /** Network weather: no server verdict, retrying can help. */
        val offline = ArrivalFailure(code = null)
    }
}

/** The legal page a footer button asks for. Screens signal this intent through `onOpenLegal` and
 *  never hold URLs (AAD-2); the composition root maps it to the web origin's live page and
 *  presents a Custom Tab. */
enum class LegalPage { PRIVACY, TERMS }

object ArrivalCopy {
    // The wording lives in copy/*.yaml and is read through Copy (docs/design/copy-catalog.md): sign-in
    // and the name prompt through Copy.arrival, the tab bar through Copy.shell, the lobby through
    // Copy.rooms, Copy.join, Copy.create and Copy.puzzles, Settings through Copy.settings. What stays
    // here maps a code or a state onto its key.

    /** The OTP length Supabase is configured for (8 digits; iOS twin). Not copy: the catalog's
     *  sentences name no length. */
    const val emailOTPCodeLength = 8

    /** A failed start of a game, keyed on the §12 code: a Puzzles card's inline line (the card
     *  recovers) and the create screen's error. */
    fun puzzleStartFailure(code: String?): String = when (code) {
        null -> Copy.common.errors.network
        "FULL_ACCOUNT_REQUIRED" -> Copy.create.error.fullAccountRequired
        "UNAUTHORIZED" -> Copy.create.error.unauthorized
        "PUZZLE_NOT_FOUND" -> Copy.create.error.puzzleNotFound
        else -> Copy.create.error.unknown
    }

    // Settings

    /** One human sentence per display-name failure, keyed on the stable §12 code. null is network
     *  weather (nothing was judged). The onboarding screen and the Profile page share this one map.
     *  The raw code never renders; the length limit is the protocol's, not the sentence's. */
    fun displayNameError(code: String?): String = when (code) {
        null -> Copy.common.errors.network
        "NAME_REQUIRED" -> Copy.common.displayName.error.required
        "NAME_TOO_LONG" -> Copy.common.displayName.error.tooLong(max = DisplayName.MAX_GRAPHEMES)
        "NAME_INVALID" -> Copy.common.displayName.error.invalid
        "RATE_LIMITED" -> Copy.common.errors.rateLimited
        "UNAUTHORIZED" -> Copy.common.displayName.error.unauthorized
        else -> Copy.common.displayName.error.unknown
    }

    /** The Account row's trailing value: the provider's name, null when unknown. */
    fun settingsProviderRowValue(provider: AccountProvider?): String? =
        provider?.let { Copy.settings.root.provider(provider = it.code) }

    /** The signed-in line at the top of the Account page; an unknown provider reads plain "Signed in"
     *  through the select's other case. */
    fun settingsSignedInLine(provider: AccountProvider?): String =
        Copy.settings.account.signedIn(provider = provider?.code.orEmpty())

    /** One human sentence per reaction-set failure, keyed on the stable §12 code. null is network
     *  weather; the raw code never renders. Local gating catches most of these first, but the
     *  sentence must stand when the server rules. */
    fun reactionSetError(code: String?): String = when (code) {
        null -> Copy.common.errors.network
        "REACTION_SET_INVALID" -> Copy.settings.reactions.error.invalid
        "REACTION_SET_DUPLICATE" -> Copy.settings.reactions.error.duplicate
        "REACTION_SET_LENGTH" -> Copy.settings.reactions.error.length
        "RATE_LIMITED" -> Copy.common.errors.rateLimited
        "UNAUTHORIZED" -> Copy.settings.reactions.error.unauthorized
        else -> Copy.settings.reactions.error.unknown
    }

    /** The Skip filled switch's one-line explanation, which follows its value. */
    fun settingsSkipFilledExplanation(on: Boolean): String =
        if (on) Copy.settings.solving.skipFilled.on else Copy.settings.solving.skipFilled.off

    /** The selected end-of-word option's explanation. */
    fun settingsEndOfWordExplanation(nextClue: Boolean): String =
        if (nextClue) Copy.settings.solving.endOfWord.nextClueExplanation
        else Copy.settings.solving.endOfWord.firstBlankExplanation

    /** The Backspace switch's one-line explanation, which follows its value like Skip filled's. */
    fun settingsBackspaceExplanation(on: Boolean): String =
        if (on) Copy.settings.solving.backspace.on else Copy.settings.solving.backspace.off

    /** The Space switch's one-line explanation, which follows its value. */
    fun settingsSpaceExplanation(switchesDirection: Boolean): String =
        if (switchesDirection) Copy.settings.solving.space.on else Copy.settings.solving.space.off

    /** The Outline switch's one-line explanation, which follows its value. */
    fun settingsOutlineMarksExplanation(on: Boolean): String =
        if (on) Copy.settings.solving.board.outline.on else Copy.settings.solving.board.outline.off

    fun settingsSwipePresetName(preset: SwipeSensitivity): String = when (preset) {
        SwipeSensitivity.RELAXED -> Copy.settings.solving.swipe.relaxed
        SwipeSensitivity.STANDARD -> Copy.settings.solving.swipe.standard
        SwipeSensitivity.PRECISE -> Copy.settings.solving.swipe.precise
    }

    /** The pad's verdict line after a lift, judged under the selected [preset]. */
    fun swipePadVerdictLine(verdict: SwipePadVerdict, preset: SwipeSensitivity): String {
        val verdicts = Copy.settings.solving.swipe.verdict
        return when (val outcome = verdict.outcome) {
            is SwipePadVerdict.Outcome.Counts -> {
                val what = when (outcome.intent) {
                    SwipeIntent.NEXT_WORD -> verdicts.nextClue
                    SwipeIntent.PREVIOUS_WORD -> verdicts.previousClue
                    SwipeIntent.TOGGLE_DIRECTION -> verdicts.directionSwitched
                }
                if (verdict.flickRescued) verdicts.flicked(verdict = what) else what
            }
            SwipePadVerdict.Outcome.TooShort -> verdicts.tooShort(preset = settingsSwipePresetName(preset))
            SwipePadVerdict.Outcome.TooDiagonal -> verdicts.tooDiagonal(preset = settingsSwipePresetName(preset))
        }
    }

    /** The inline delete-failure sentence, keyed on the stable §12 code. Never "Nothing changed": the
     *  API commits the tombstone before the vendor call, so a failure can leave a partial deletion a
     *  retry completes. */
    fun deleteFailure(code: String?): String = when (code) {
        null -> Copy.common.errors.network
        "UNAUTHORIZED" -> Copy.settings.account.deleteError.unauthorized
        else -> Copy.settings.account.deleteError.unknown
    }

    // Errors, keyed on stable codes only (PROTOCOL.md §12)

    /** One human sentence per §12 code. An unknown code (the vocabulary grows, §12 says so)
     *  degrades to the plain fallback; the raw code never renders. */
    fun sentence(code: String?): String = when (code) {
        null -> Copy.common.errors.network
        // Lexicon verbatim: join failure.
        "GAME_NOT_FOUND" -> Copy.join.error.notFound
        // Lexicon verbatim: kicked; on a join the denylist is the only cause.
        "DENIED" -> Copy.common.removedByHost
        "UNAUTHORIZED" -> Copy.common.errors.unauthorized
        "FULL_ACCOUNT_REQUIRED" -> Copy.common.errors.fullAccountRequired
        "VALIDATION" -> Copy.join.error.invalidCode
        else -> Copy.common.errors.unknown
    }
}
