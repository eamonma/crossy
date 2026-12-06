// Arrival copy (EXPERIENCE.md §5, ID-5): plain and warm, controls that say what happens, errors
// that say what went wrong and what to do, without apology. Twin of apps/ios ArrivalCopy.swift,
// sentence for sentence. Lexicon sentences are verbatim contract; everything else here follows
// their voice. Errors key on the stable §12 code STRING (PROTOCOL.md §12), one human sentence per
// code: :ui does not import :api (AAD-2), and the codes are strings on the wire anyway, so the
// composition root passes the code through and the raw string never reaches the screen. The
// existing displayNameErrorCopy helper predates this file and folds into it when its screen next
// moves; new surfaces read this object.

package crossy.ui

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

    // Settings (design/settings/COPY.md: the redesign's final strings; [touch] variants and the
    // "this device" scope noun, the iOS twin sentence for sentence)

    // Root: the tree's rows (UX.md, "The tree").

    const val settingsTitle = "Settings"
    /** The root's platform-native return to the home tab (the screen sits in a tab, not a stack). */
    const val settingsDone = "Done"
    /** A pushed page's back control, spoken (the arrow carries no visible label). */
    const val settingsBack = "Back"
    /** The Profile row when the account has no name yet. Never "Signed in": that is not a name. */
    const val settingsAddName = "Add your name"
    /** A guest's name on the Profile row and page, read-only. */
    const val settingsGuestName = "Guest"
    const val settingsReactionsTitle = "Reactions"
    const val settingsSolvingTitle = "Solving"
    const val settingsAccountTitle = "Account"
    /** The Account row's trailing value for a guest. */
    const val settingsGuestRowValue = "Guest"

    /** The version footer under the last group: "Crossy 1.0 (12)". */
    fun settingsVersionFooter(version: String): String = "Crossy $version"

    /** The Account row's trailing value: the provider's name, null when unknown. */
    fun settingsProviderRowValue(provider: AccountProvider?): String? = when (provider) {
        AccountProvider.DISCORD -> "Discord"
        AccountProvider.APPLE -> "Apple"
        AccountProvider.EMAIL -> "Email"
        AccountProvider.HISBAAN -> "Hisbaan"
        null -> null
    }

    // Profile.

    const val settingsProfileTitle = "Profile"
    /** The name row's label, and the field's spoken label while editing. */
    const val settingsNameTitle = "Name"
    const val settingsNameSave = "Save"
    const val settingsNameCancel = "Cancel"
    const val settingsProfileFooter = "People in your rooms see this name."
    const val settingsProfileGuestFooter = "Only full accounts can set a name."

    // Display name (onboarding + the Profile page)

    const val displayNameTitle = "What should we call you?"
    const val displayNameOnboardingHint = "This is how you show up in a room. You can change it later."
    const val displayNameFieldPrompt = "Your name"
    const val displayNameSave = "Continue"

    /** One human sentence per display-name failure, keyed on the stable §12 code. null is network
     *  weather (nothing was judged). The onboarding screen and the Profile page share this one map
     *  (COPY.md, "Name errors"). The raw code never renders. */
    fun displayNameError(code: String?): String = when (code) {
        null -> "Couldn't reach Crossy. Check your connection and try again."
        "NAME_REQUIRED" -> "Enter a name."
        "NAME_TOO_LONG" -> "Use 40 characters or fewer."
        "NAME_INVALID" -> "That name has characters Crossy can't use. Try letters, numbers, or emoji."
        "RATE_LIMITED" -> "Too many changes. Wait a moment and try again."
        "UNAUTHORIZED" -> "Your sign-in expired. Sign in again to change your name."
        else -> "Couldn't save your name. Try again."
    }

    // Reactions (PROTOCOL.md §9, D25). The set has no name: "Your five" is retired, and "slot" never
    // appears, visible or spoken.

    const val settingsReactionsIntro = "The five emoji you can drop on the grid for your room to see."
    const val settingsReactionsIntroTouch = "Tap or hold the reaction button in a game to send one."
    const val settingsReactionsEditInstruction = "Tap one to replace it."

    /** A stage emoji's spoken label: position, then the emoji ("Reaction 1, 🔥"). */
    fun settingsReactionLabel(position: Int, emoji: String): String = "Reaction $position, $emoji"

    /** The heading naming the replace target ("Replace 🔥"), on the any-emoji sheet. */
    fun settingsReactionReplaceHeading(emoji: String): String = "Replace $emoji"

    const val settingsReactionSuggested = "Suggested"

    /** A Suggested cell's spoken label ("Use 🐐"). */
    fun settingsReactionPickLabel(emoji: String): String = "Use $emoji"

    /** The free-entry field's placeholder, and the any-emoji cell's and field's spoken label. */
    const val settingsReactionFieldPrompt = "Type or paste an emoji"
    const val settingsReactionFieldLabel = "Any emoji"
    /** Back to the default five (a null PATCH, §12); shown only when the set differs. */
    const val settingsReactionSetReset = "Reset to defaults"
    /** The gentle single-emoji rule, shown when typed input fails the local gate. */
    const val settingsReactionRule = "Use a single emoji."
    const val settingsReactionsFooter = "Saved to your account, so they follow you to other devices."
    const val settingsReactionsGuestFooter = "Saved to this guest account."

    /** One human sentence per reaction-set failure, keyed on the stable §12 code. null is network
     *  weather; the raw code never renders. Local gating catches most of these first, but the
     *  sentence must stand when the server rules. */
    fun reactionSetError(code: String?): String = when (code) {
        null -> "Couldn't reach Crossy. Check your connection and try again."
        "REACTION_SET_INVALID" -> "Use a single emoji."
        "REACTION_SET_DUPLICATE" -> "That emoji is already in your set."
        "REACTION_SET_LENGTH" -> "Your set needs exactly five emoji."
        "RATE_LIMITED" -> "Too many changes. Wait a moment and try again."
        "UNAUTHORIZED" -> "Your sign-in expired. Sign in again to save your reactions."
        else -> "Couldn't save your reactions. Try again."
    }

    // Solving (per device). The trace carries no caption: the arcs and the selected option's
    // explanation say it.

    const val settingsSkipFilledTitle = "Skip filled squares"

    /** The switch's one-line explanation, which follows its value. */
    fun settingsSkipFilledExplanation(on: Boolean): String =
        if (on) "Typing moves to the next empty square in the word."
        else "Typing moves to the next square, filled or not."

    const val settingsEndOfWordTitle = "At the end of a word"
    const val settingsEndOfWordFirstBlank = "Back to first blank"
    const val settingsEndOfWordNextClue = "Next clue"

    /** The selected end-of-word option's explanation. */
    fun settingsEndOfWordExplanation(nextClue: Boolean): String =
        if (nextClue) "Move to the next unfinished clue, even if this word has blanks left."
        else "Return to the word's first empty square. If the word is full, stay put."

    const val settingsBackspaceTitle = "Backspace into previous word"

    /** The Backspace switch's one-line explanation, which follows its value like Skip filled's. */
    fun settingsBackspaceExplanation(on: Boolean): String =
        if (on) "On an empty first square, Backspace moves to the end of the previous clue and clears that square."
        else "Backspace stops at the start of the word."

    const val settingsReplay = "Replay"

    /** The swipe-sensitivity section (root DESIGN.md §5; touch platforms). */
    const val settingsSwipeSensitivityTitle = "Swipe sensitivity"

    fun settingsSwipePresetName(preset: SwipeSensitivity): String = when (preset) {
        SwipeSensitivity.RELAXED -> "Relaxed"
        SwipeSensitivity.STANDARD -> "Standard"
        SwipeSensitivity.PRECISE -> "Precise"
    }

    /** The per-preset mark for the pad's last swipe. */
    const val settingsSwipeCounts = "Counts"
    const val settingsSwipeIgnored = "Ignored"
    /** The pad's line before a swipe and while the finger is down. */
    const val settingsSwipePadIdle = "Swipe anywhere on the pad."
    const val settingsSwipePadDuring = "Lift to see if it counts."
    /** The prefix on a swipe flick assist rescued. */
    const val settingsSwipeFlickPrefix = "A quick flick, still counted."
    const val settingsSwipeSensitivityFooter =
        "How long and straight a swipe on the grid must be to move to the next clue or switch direction. " +
            "A quick flick can count even when it's short."
    /** The Solving page's scope footer. */
    const val settingsSolvingFooter = "These settings apply to this device only."

    /** The Solving page's Board section (design/settings/COPY.md; UX.md §Solving 3). */
    const val settingsBoardTitle = "Board"
    const val settingsOutlineMarksTitle = "Outline cursors and words"

    /** The Outline switch's one-line explanation, which follows its value. */
    fun settingsOutlineMarksExplanation(on: Boolean): String =
        if (on) "Your square and word are outlined in your color, friends' cursors in theirs."
        else "Your square and word are tinted in your color."

    /** The pad's verdict line after a lift, judged under the selected [preset]. */
    fun swipePadVerdictLine(verdict: SwipePadVerdict, preset: SwipeSensitivity): String {
        val name = settingsSwipePresetName(preset)
        return when (val outcome = verdict.outcome) {
            is SwipePadVerdict.Outcome.Counts -> {
                val what = when (outcome.intent) {
                    SwipeIntent.NEXT_WORD -> "Next clue."
                    SwipeIntent.PREVIOUS_WORD -> "Previous clue."
                    SwipeIntent.TOGGLE_DIRECTION -> "Direction switched."
                }
                if (verdict.flickRescued) "$settingsSwipeFlickPrefix $what" else what
            }
            SwipePadVerdict.Outcome.TooShort -> "Too short for $name."
            SwipePadVerdict.Outcome.TooDiagonal -> "Too diagonal for $name."
        }
    }

    // Account.

    /** The signed-in line at the top of the Account page. */
    fun settingsSignedInLine(provider: AccountProvider?): String = when (provider) {
        AccountProvider.DISCORD -> "Signed in with Discord"
        AccountProvider.APPLE -> "Signed in with Apple"
        AccountProvider.HISBAAN -> "Signed in with Hisbaan"
        AccountProvider.EMAIL -> "Signed in with email"
        null -> "Signed in"
    }

    const val settingsGuestAccount = "Guest account"
    const val settingsGuestExplanation = "Guests can watch games. Sign in to solve and host."
    const val signOutAction = "Sign out"
    const val settingsSignOutFooter = "Signs you out on this device. Your account and games stay."
    const val settingsSignOutGuestFooter =
        "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link."
    /** The row that opens the confirmation, so it carries the ellipsis. */
    const val deleteAccountAction = "Delete account…"

    /** The two-beat confirmation: the consequence stated plainly, so the destructive action is never
     *  a surprise. Succession is verified: `succeedHost` orders solvers by `joinedAt`
     *  (apps/api/src/identity/succession.ts). */
    const val deleteAccountConfirmTitle = "Delete your account?"
    const val deleteAccountConfirmBody =
        "This can't be undone. Your name and photo are removed and you leave every game. " +
            "Games you host pass to the solver who joined first, or end if no solver is left. " +
            "Letters you entered stay, credited to a former participant."
    /** The destructive button in the dialog. */
    const val deleteAccountConfirmAction = "Delete account"
    const val deleteAccountCancelAction = "Cancel"

    /** The inline delete-failure sentence, keyed on the stable §12 code. Never "Nothing changed": the
     *  API commits the tombstone before the vendor call, so a failure can leave a partial deletion a
     *  retry completes. */
    fun deleteFailure(code: String?): String = when (code) {
        null -> "Couldn't reach Crossy. Check your connection and try again."
        "UNAUTHORIZED" -> "Your sign-in expired. Sign in again, then delete your account."
        else -> "Couldn't delete your account. Try again."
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
