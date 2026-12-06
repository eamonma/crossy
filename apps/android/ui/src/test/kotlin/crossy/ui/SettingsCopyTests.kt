// The Settings redesign's strings (design/settings/COPY.md, normative): every page's copy verbatim,
// the [touch] variants and "this device" scope, the code-keyed error maps, the retired truth-fix
// strings swept out, and the house rules (no em dashes, no exclamation marks, "…" only on the row
// that opens a confirmation, "slot" nowhere). Ported from the Settings half of apps/ios
// ArrivalCopyTests.swift so the two platforms read the same sentences.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class SettingsCopyTests {
    // Profile and the shared name errors.

    @Test
    fun theDisplayNameCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        assertEquals("What should we call you?", ArrivalCopy.displayNameTitle)
        assertEquals("This is how you show up in a room. You can change it later.", ArrivalCopy.displayNameOnboardingHint)
        assertEquals("Your name", ArrivalCopy.displayNameFieldPrompt)
        assertEquals("Continue", ArrivalCopy.displayNameSave)
        assertEquals("Profile", ArrivalCopy.settingsProfileTitle)
        assertEquals("Name", ArrivalCopy.settingsNameTitle)
        assertEquals("Save", ArrivalCopy.settingsNameSave)
        assertEquals("Cancel", ArrivalCopy.settingsNameCancel)
        assertEquals("People in your rooms see this name.", ArrivalCopy.settingsProfileFooter)
        assertEquals("Guest", ArrivalCopy.settingsGuestName)
        assertEquals("Only full accounts can set a name.", ArrivalCopy.settingsProfileGuestFooter)
    }

    @Test
    fun displayNameErrorIsOneSentencePerCode_includingRateLimit_settingsCOPY() {
        // The onboarding screen and the Profile page share one error map.
        val expected = mapOf(
            "NAME_REQUIRED" to "Enter a name.",
            "NAME_TOO_LONG" to "Use 40 characters or fewer.",
            "NAME_INVALID" to "That name has characters Crossy can't use. Try letters, numbers, or emoji.",
            "RATE_LIMITED" to "Too many changes. Wait a moment and try again.",
            "UNAUTHORIZED" to "Your sign-in expired. Sign in again to change your name.",
        )
        for ((code, sentence) in expected) {
            assertEquals(sentence, ArrivalCopy.displayNameError(code))
            assertFalse(ArrivalCopy.displayNameError(code).contains(code), "no raw codes on screen: $code")
        }
        assertEquals("Couldn't reach Crossy. Check your connection and try again.", ArrivalCopy.displayNameError(null))
        assertEquals("Couldn't save your name. Try again.", ArrivalCopy.displayNameError("BARRED"))
    }

    // Root.

    @Test
    fun theRootRowsReadTheTree_settingsCOPY() {
        assertEquals("Settings", ArrivalCopy.settingsTitle)
        assertEquals("Add your name", ArrivalCopy.settingsAddName)
        assertEquals("Reactions", ArrivalCopy.settingsReactionsTitle)
        assertEquals("Solving", ArrivalCopy.settingsSolvingTitle)
        assertEquals("Account", ArrivalCopy.settingsAccountTitle)
        assertEquals("Privacy", ArrivalCopy.privacyPolicy)
        assertEquals("Terms", ArrivalCopy.termsOfService)
        assertEquals("Crossy 1.0 (12)", ArrivalCopy.settingsVersionFooter("1.0 (12)"))
    }

    @Test
    fun theProviderReadsOnTheRootAndTheAccountPage_settingsCOPY() {
        val rows: List<Triple<AccountProvider?, String?, String>> = listOf(
            Triple(AccountProvider.DISCORD, "Discord", "Signed in with Discord"),
            Triple(AccountProvider.APPLE, "Apple", "Signed in with Apple"),
            Triple(AccountProvider.HISBAAN, "Hisbaan", "Signed in with Hisbaan"),
            Triple(AccountProvider.EMAIL, "Email", "Signed in with email"),
            Triple(null, null, "Signed in"),
        )
        for ((provider, row, line) in rows) {
            assertEquals(row, ArrivalCopy.settingsProviderRowValue(provider))
            assertEquals(line, ArrivalCopy.settingsSignedInLine(provider))
        }
        assertEquals("Guest", ArrivalCopy.settingsGuestRowValue)
    }

    // Reactions (PROTOCOL.md §12, D25).

    @Test
    fun theReactionsCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        assertEquals("The five emoji you can drop on the grid for your room to see.", ArrivalCopy.settingsReactionsIntro)
        assertEquals("Tap or hold the reaction button in a game to send one.", ArrivalCopy.settingsReactionsIntroTouch)
        assertEquals("Tap one to replace it.", ArrivalCopy.settingsReactionsEditInstruction)
        assertEquals("Reaction 1, 🔥", ArrivalCopy.settingsReactionLabel(1, "🔥"))
        assertEquals("Replace 🔥", ArrivalCopy.settingsReactionReplaceHeading("🔥"))
        assertEquals("Suggested", ArrivalCopy.settingsReactionSuggested)
        assertEquals("Use 🐐", ArrivalCopy.settingsReactionPickLabel("🐐"))
        assertEquals("Type or paste an emoji", ArrivalCopy.settingsReactionFieldPrompt)
        assertEquals("Any emoji", ArrivalCopy.settingsReactionFieldLabel)
        assertEquals("Reset to defaults", ArrivalCopy.settingsReactionSetReset)
        assertEquals("Use a single emoji.", ArrivalCopy.settingsReactionRule)
        assertEquals("Saved to your account, so they follow you to other devices.", ArrivalCopy.settingsReactionsFooter)
        assertEquals("Saved to this guest account.", ArrivalCopy.settingsReactionsGuestFooter)
    }

    @Test
    fun reactionSetErrorIsOneSentencePerCode_neverTheRawCode_PROTOCOL12() {
        val expected = mapOf(
            "REACTION_SET_INVALID" to "Use a single emoji.",
            "REACTION_SET_DUPLICATE" to "That emoji is already in your set.",
            "REACTION_SET_LENGTH" to "Your set needs exactly five emoji.",
            "RATE_LIMITED" to "Too many changes. Wait a moment and try again.",
            "UNAUTHORIZED" to "Your sign-in expired. Sign in again to save your reactions.",
        )
        for ((code, sentence) in expected) {
            assertEquals(sentence, ArrivalCopy.reactionSetError(code))
            assertFalse(ArrivalCopy.reactionSetError(code).contains(code), "no raw codes on screen: $code")
        }
        assertEquals("Couldn't reach Crossy. Check your connection and try again.", ArrivalCopy.reactionSetError(null))
        assertEquals("Couldn't save your reactions. Try again.", ArrivalCopy.reactionSetError("BARRED"))
    }

    // Solving.

    @Test
    fun theSolvingCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        assertEquals("Solving", ArrivalCopy.settingsSolvingTitle)
        assertEquals("Skip filled squares", ArrivalCopy.settingsSkipFilledTitle)
        assertEquals("Typing moves to the next empty square in the word.", ArrivalCopy.settingsSkipFilledExplanation(true))
        assertEquals("Typing moves to the next square, filled or not.", ArrivalCopy.settingsSkipFilledExplanation(false))
        assertEquals("At the end of a word", ArrivalCopy.settingsEndOfWordTitle)
        assertEquals("Back to first blank", ArrivalCopy.settingsEndOfWordFirstBlank)
        assertEquals(
            "Return to the word's first empty square. If the word is full, stay put.",
            ArrivalCopy.settingsEndOfWordExplanation(nextClue = false),
        )
        assertEquals("Next clue", ArrivalCopy.settingsEndOfWordNextClue)
        assertEquals(
            "Move to the next unfinished clue, even if this word has blanks left.",
            ArrivalCopy.settingsEndOfWordExplanation(nextClue = true),
        )
        assertEquals("Backspace into previous word", ArrivalCopy.settingsBackspaceTitle)
        assertEquals(
            "On an empty first square, Backspace moves to the end of the previous clue and clears that square.",
            ArrivalCopy.settingsBackspaceExplanation(on = true),
        )
        assertEquals("Backspace stops at the start of the word.", ArrivalCopy.settingsBackspaceExplanation(on = false))
        assertEquals("Replay", ArrivalCopy.settingsReplay)
        assertEquals("Swipe sensitivity", ArrivalCopy.settingsSwipeSensitivityTitle)
        assertEquals("Relaxed", ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.RELAXED))
        assertEquals("Standard", ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.STANDARD))
        assertEquals("Precise", ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.PRECISE))
        assertEquals("Counts", ArrivalCopy.settingsSwipeCounts)
        assertEquals("Ignored", ArrivalCopy.settingsSwipeIgnored)
        assertEquals("Swipe anywhere on the pad.", ArrivalCopy.settingsSwipePadIdle)
        assertEquals("Lift to see if it counts.", ArrivalCopy.settingsSwipePadDuring)
        assertEquals("A quick flick, still counted.", ArrivalCopy.settingsSwipeFlickPrefix)
        assertEquals(
            "How long and straight a swipe on the grid must be to move to the next clue or switch direction. " +
                "A quick flick can count even when it's short.",
            ArrivalCopy.settingsSwipeSensitivityFooter,
        )
        assertEquals("These settings apply to this device only.", ArrivalCopy.settingsSolvingFooter)
    }

    // The Board section (UX.md §Solving 3; COPY.md settingsBoardTitle, settingsOutlineMarksTitle): one
    // switch whose explanation follows the value. Android has no Increase Contrast analog, so the
    // "held by the system" line never renders here.
    @Test
    fun boardSectionCopy_matchesCOPY_settingsCOPY() {
        assertEquals("Board", ArrivalCopy.settingsBoardTitle)
        assertEquals("Outline cursors and words", ArrivalCopy.settingsOutlineMarksTitle)
        assertEquals(
            "Your square and word are outlined in your color, friends' cursors in theirs.",
            ArrivalCopy.settingsOutlineMarksExplanation(on = true),
        )
        assertEquals("Your square and word are tinted in your color.", ArrivalCopy.settingsOutlineMarksExplanation(on = false))
    }

    // Account.

    @Test
    fun theAccountCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        assertEquals("Account", ArrivalCopy.settingsAccountTitle)
        assertEquals("Guest account", ArrivalCopy.settingsGuestAccount)
        assertEquals("Guests can watch games. Sign in to solve and host.", ArrivalCopy.settingsGuestExplanation)
        assertEquals("Sign out", ArrivalCopy.signOutAction)
        assertEquals("Signs you out on this device. Your account and games stay.", ArrivalCopy.settingsSignOutFooter)
        assertEquals(
            "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link.",
            ArrivalCopy.settingsSignOutGuestFooter,
        )
        assertEquals("Delete account…", ArrivalCopy.deleteAccountAction)
        assertEquals("Delete your account?", ArrivalCopy.deleteAccountConfirmTitle)
        assertEquals(
            "This can't be undone. Your name and photo are removed and you leave every game. " +
                "Games you host pass to the solver who joined first, or end if no solver is left. " +
                "Letters you entered stay, credited to a former participant.",
            ArrivalCopy.deleteAccountConfirmBody,
        )
        assertEquals("Delete account", ArrivalCopy.deleteAccountConfirmAction)
        assertEquals("Cancel", ArrivalCopy.deleteAccountCancelAction)
        assertEquals("Couldn't reach Crossy. Check your connection and try again.", ArrivalCopy.deleteFailure(null))
        assertEquals("Couldn't delete your account. Try again.", ArrivalCopy.deleteFailure("INTERNAL"))
        assertEquals("Your sign-in expired. Sign in again, then delete your account.", ArrivalCopy.deleteFailure("UNAUTHORIZED"))
    }

    // Truth fixes and house rules.

    /** Every settings string the Android surface can render, for the sweeps below. */
    private val everySettingsString: List<String>
        get() {
            val all = mutableListOf(
                ArrivalCopy.settingsTitle, ArrivalCopy.settingsAddName,
                ArrivalCopy.settingsGuestName, ArrivalCopy.settingsReactionsTitle,
                ArrivalCopy.settingsSolvingTitle, ArrivalCopy.settingsAccountTitle,
                ArrivalCopy.settingsProfileTitle, ArrivalCopy.settingsNameTitle,
                ArrivalCopy.settingsProfileFooter, ArrivalCopy.settingsProfileGuestFooter,
                ArrivalCopy.settingsReactionsIntro, ArrivalCopy.settingsReactionsIntroTouch,
                ArrivalCopy.settingsReactionsEditInstruction, ArrivalCopy.settingsReactionSuggested,
                ArrivalCopy.settingsReactionFieldPrompt, ArrivalCopy.settingsReactionFieldLabel,
                ArrivalCopy.settingsReactionSetReset, ArrivalCopy.settingsReactionRule,
                ArrivalCopy.settingsReactionsFooter, ArrivalCopy.settingsReactionsGuestFooter,
                ArrivalCopy.settingsSkipFilledTitle, ArrivalCopy.settingsEndOfWordTitle,
                ArrivalCopy.settingsEndOfWordFirstBlank, ArrivalCopy.settingsEndOfWordNextClue,
                ArrivalCopy.settingsBackspaceTitle, ArrivalCopy.settingsReplay, ArrivalCopy.settingsSwipeSensitivityTitle,
                ArrivalCopy.settingsSwipeCounts, ArrivalCopy.settingsSwipeIgnored,
                ArrivalCopy.settingsSwipePadIdle, ArrivalCopy.settingsSwipePadDuring,
                ArrivalCopy.settingsSwipeFlickPrefix, ArrivalCopy.settingsSwipeSensitivityFooter,
                ArrivalCopy.settingsSolvingFooter, ArrivalCopy.settingsBoardTitle,
                ArrivalCopy.settingsOutlineMarksTitle, ArrivalCopy.settingsGuestAccount,
                ArrivalCopy.settingsGuestExplanation, ArrivalCopy.signOutAction,
                ArrivalCopy.settingsSignOutFooter, ArrivalCopy.settingsSignOutGuestFooter,
                ArrivalCopy.deleteAccountAction, ArrivalCopy.deleteAccountConfirmTitle,
                ArrivalCopy.deleteAccountConfirmBody, ArrivalCopy.deleteAccountConfirmAction,
                ArrivalCopy.deleteAccountCancelAction, ArrivalCopy.settingsBack, ArrivalCopy.settingsDone,
                ArrivalCopy.settingsReactionLabel(3, "🐐"),
                ArrivalCopy.settingsReactionReplaceHeading("🐐"),
                ArrivalCopy.settingsReactionPickLabel("🐐"),
            )
            for (on in listOf(true, false)) {
                all += ArrivalCopy.settingsSkipFilledExplanation(on)
                all += ArrivalCopy.settingsEndOfWordExplanation(on)
                all += ArrivalCopy.settingsBackspaceExplanation(on)
                all += ArrivalCopy.settingsOutlineMarksExplanation(on)
            }
            for (preset in SwipeSensitivity.entries) all += ArrivalCopy.settingsSwipePresetName(preset)
            val codes = listOf(
                null, "NAME_REQUIRED", "NAME_TOO_LONG", "NAME_INVALID", "RATE_LIMITED",
                "UNAUTHORIZED", "REACTION_SET_INVALID", "REACTION_SET_DUPLICATE",
                "REACTION_SET_LENGTH", "BARRED",
            )
            for (code in codes) {
                all += ArrivalCopy.displayNameError(code)
                all += ArrivalCopy.reactionSetError(code)
                all += ArrivalCopy.deleteFailure(code)
            }
            for (provider in listOf(*AccountProvider.entries.toTypedArray(), null)) {
                all += ArrivalCopy.settingsSignedInLine(provider)
            }
            return all
        }

    @Test
    fun noRetiredTruthFixStringSurvives_settingsCOPY() {
        val retired = listOf(
            "Your five", "Once the word is full", "turns the page",
            "Nothing changed", "the last one", "stay as they are", "slot", "Slot",
            "Keep my account", "Use the defaults",
        )
        for (line in everySettingsString) {
            for (phrase in retired) {
                assertFalse(line.contains(phrase), "retired copy '$phrase' in: $line")
            }
        }
    }

    @Test
    fun theSettingsCopyKeepsTheHouseRules_settingsCOPY() {
        for (line in everySettingsString) {
            assertFalse(line.contains("—"), "no em dashes: $line")
            assertFalse(line.contains("!"), "no exclamation marks: $line")
            assertFalse(line.contains("..."), "no three-dot progress: $line")
        }
        // "…" appears only on the row that opens a confirmation.
        assertEquals(listOf(ArrivalCopy.deleteAccountAction), everySettingsString.filter { it.contains("…") })
    }
}
