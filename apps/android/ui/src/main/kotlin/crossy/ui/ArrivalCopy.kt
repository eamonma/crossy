// Arrival copy (EXPERIENCE.md §5, ID-5): plain and warm, controls that say what happens, errors
// that say what went wrong and what to do, without apology. Twin of apps/ios ArrivalCopy.swift,
// sentence for sentence. Lexicon sentences are verbatim contract; everything else here follows
// their voice. Errors key on the stable §12 code STRING (PROTOCOL.md §12), one human sentence per
// code: :ui does not import :api (AAD-2), and the codes are strings on the wire anyway, so the
// composition root passes the code through and the raw string never reaches the screen. The
// existing displayNameErrorCopy helper predates this file and folds into it when its screen next
// moves; new surfaces read this object.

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
    // Welcome (EXPERIENCE.md §3: wordmark, one line, one button)

    /** The one line that says what this is. */
    const val welcomeLine = "Crosswords you solve together."
    const val continueWithApple = "Continue with Apple"
    const val continueWithDiscord = "Continue with Discord"
    const val continueWithHisbaan = "Continue with Hisbaan"
    const val continueWithEmail = "Continue with email"

    // "Continue another way" sheet (roadmap I3b)

    const val continueAnotherWay = "Continue another way"
    const val continueSheetTitle = "Another way in"
    const val continueRowEmail = "Email"
    const val continueRowHisbaan = "Hisbaan"
    const val emailEntryTitle = "Sign in with email"
    const val emailFieldPrompt = "you@example.com"
    const val emailEntryHint = "We'll send an eight-digit code to your inbox."
    const val emailSendCode = "Send code"

    /** The OTP length Supabase is configured for (8 digits). One constant the field cap, the
     *  Verify gate, and the field prompt all read, so the entry can never drift from the server's
     *  length; the copy above ("eight-digit") states it in words. */
    const val emailOTPCodeLength = 8

    const val codeEntryTitle = "Enter the code"
    fun codeEntryHint(email: String): String = "We sent a code to $email. Enter it to sign in."
    const val codeFieldPrompt = "00000000"
    const val codeVerify = "Verify"
    const val codeResend = "Resend code"
    const val codeResending = "Sending a new code"
    fun codeResendCountdown(seconds: Int): String = "Resend code in ${seconds}s"

    /** Calm error copy for the two steps (same voice as the arrival errors: say what happened,
     *  offer the retry, no apology). The server prose never reaches the screen. */
    const val emailSendFailed = "Couldn't send the code. Check the address and try again."
    const val codeVerifyFailed = "That code didn't work. Check it and try again, or resend."

    /** Auth failure returns here with a plain retry, never a dead end. */
    const val signInFailed = "Sign-in didn't finish. Try again."
    const val signInUnconfigured = "This build isn't set up for sign-in yet."
    const val privacyPolicy = "Privacy"
    const val termsOfService = "Terms"

    // Rooms (lexicon: home is Rooms)

    const val roomsTitle = "Rooms"
    /** The empty state is an invitation, not a void: one line, then the standing actions carry
     *  the rest. */
    const val roomsEmpty = "No rooms yet. Join a friend's room with a code."
    const val roomsSolvedSection = "Solved"
    const val roomsEndedSection = "Ended"

    // Join (the top affordance and its camera-first panel)

    const val joinAffordance = "Join"
    const val joinTitle = "Join a room"
    const val joinTypeInstead = "or type the code"
    /** The camera refused or absent: one plain sentence in the viewport, the field still beneath
     *  it (never a dead end). */
    const val joinScanDenied = "The camera's off for Crossy. Type the code, or turn it on in Settings."
    const val joinAction = "Join"

    // Puzzles (the library tab)

    const val puzzlesTitle = "Puzzles"
    const val puzzlesEmpty = "No puzzles yet. Upload one on the web and it shows up here."
    const val puzzleStartGame = "New game"
    const val puzzleStarting = "Starting"

    /** A failed start stays on the list and lets the card recover; the one line reads inline,
     *  keyed on the §12 code. */
    fun puzzleStartFailure(code: String?): String = when (code) {
        null -> "Couldn't reach Crossy to start the game. Try again."
        "FULL_ACCOUNT_REQUIRED" -> "Starting a game needs a signed-in account."
        "UNAUTHORIZED" -> "Your sign-in expired. Sign in again, then start the game."
        "PUZZLE_NOT_FOUND" -> "That puzzle is no longer available."
        else -> "Couldn't start the game. Try again."
    }

    // Display name (onboarding)

    const val displayNameTitle = "What should we call you?"
    const val displayNameOnboardingHint = "This is how you show up in a room. You can change it later."
    const val displayNameSave = "Continue"

    // Settings. The wording lives in copy/settings.yaml and is read through Copy.settings
    // (docs/design/copy-catalog.md); what stays here maps a code or a state onto its key.

    /** One human sentence per display-name failure, keyed on the stable §12 code. null is network
     *  weather (nothing was judged). The onboarding screen and the Profile page share this one map.
     *  The raw code never renders; the length limit is the protocol's, not the sentence's. */
    fun displayNameError(code: String?): String = when (code) {
        null -> Copy.settings.errors.network
        "NAME_REQUIRED" -> Copy.settings.profile.nameError.required
        "NAME_TOO_LONG" -> Copy.settings.profile.nameError.tooLong(max = DisplayName.MAX_GRAPHEMES)
        "NAME_INVALID" -> Copy.settings.profile.nameError.invalid
        "RATE_LIMITED" -> Copy.settings.errors.rateLimited
        "UNAUTHORIZED" -> Copy.settings.profile.nameError.unauthorized
        else -> Copy.settings.profile.nameError.unknown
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
        null -> Copy.settings.errors.network
        "REACTION_SET_INVALID" -> Copy.settings.reactions.error.invalid
        "REACTION_SET_DUPLICATE" -> Copy.settings.reactions.error.duplicate
        "REACTION_SET_LENGTH" -> Copy.settings.reactions.error.length
        "RATE_LIMITED" -> Copy.settings.errors.rateLimited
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
        null -> Copy.settings.errors.network
        "UNAUTHORIZED" -> Copy.settings.account.deleteError.unauthorized
        else -> Copy.settings.account.deleteError.unknown
    }

    // Errors, keyed on stable codes only (PROTOCOL.md §12)

    /** One human sentence per §12 code. An unknown code (the vocabulary grows, §12 says so)
     *  degrades to the plain fallback; the raw code never renders. */
    fun sentence(code: String?): String = when (code) {
        null -> "Couldn't reach Crossy. Check your connection and try again."
        // Lexicon verbatim: join failure.
        "GAME_NOT_FOUND" -> "That code doesn't match any room."
        // Lexicon verbatim: kicked; on a join the denylist is the only cause.
        "DENIED" -> "The host removed you from this room."
        "UNAUTHORIZED" -> "Your sign-in expired. Sign in again."
        "FULL_ACCOUNT_REQUIRED" -> "This needs a signed-in account."
        "VALIDATION" -> "That isn't a code Crossy recognizes."
        else -> "Something went wrong. Try again."
    }
}
