import XCTest

@testable import CrossyUI

// The arrival copy contract (EXPERIENCE.md §5): lexicon sentences verbatim, errors
// keyed on stable codes only (PROTOCOL.md §12), one human sentence each, never raw
// codes on screen, never prose keyed on message text.

final class ArrivalCopyTests: XCTestCase {
    func test_theLexiconSentencesAreVerbatim_EXPERIENCE5() {
        // The §5 table is the contract; these strings may not drift.
        XCTAssertEqual(
            ArrivalCopy.sentence(forCode: "GAME_NOT_FOUND"),
            "That code doesn't match any room.")
        XCTAssertEqual(
            ArrivalCopy.sentence(forCode: "DENIED"),
            "The host removed you from this room.")
        XCTAssertEqual(ArrivalCopy.roomsTitle, "Rooms")
        // The trailing shelf's quiet caps label, the same word the web shelf uses (Home.tsx).
        XCTAssertEqual(ArrivalCopy.roomsSolvedSection, "Solved")
        XCTAssertEqual(ArrivalCopy.joinAffordance, "Join")
        XCTAssertEqual(ArrivalCopy.joinTitle, "Join a room")
        XCTAssertEqual(ArrivalCopy.continueWithDiscord, "Continue with Discord")
    }

    func test_everyKnownCodeGetsOneSentenceAndNeverShowsTheRawCode() {
        let codes = [
            "GAME_NOT_FOUND", "DENIED", "UNAUTHORIZED", "FULL_ACCOUNT_REQUIRED",
            "VALIDATION", "INTERNAL", "NOT_PARTICIPANT", "FORBIDDEN",
        ]
        for code in codes {
            let sentence = ArrivalCopy.sentence(forCode: code)
            XCTAssertFalse(sentence.isEmpty)
            XCTAssertFalse(
                sentence.contains(code),
                "no raw codes on screen (§12 posture): \(code)")
        }
    }

    func test_anUnknownFutureCodeDegradesToThePlainFallback() {
        // §12 names codeless rejections that may gain codes later; an unknown code
        // reads as one plain sentence, never a crash, never the code itself.
        let sentence = ArrivalCopy.sentence(forCode: "BARRED")
        XCTAssertEqual(sentence, "Something went wrong. Try again.")
    }

    func test_networkWeatherHasItsOwnSentenceDistinctFromServerVerdicts() {
        let offline = ArrivalFailure.offline
        XCTAssertNil(offline.code)
        XCTAssertFalse(offline.sentence.isEmpty)
        XCTAssertNotEqual(offline.sentence, ArrivalCopy.sentence(forCode: "INTERNAL"))
    }

    func test_deniedIsFinalAndNothingElseIs_EXPERIENCEJoin() {
        // EXPERIENCE.md §3: DENIED is honest and final; every other failure invites
        // another try.
        XCTAssertTrue(ArrivalFailure(code: "DENIED").isFinal)
        XCTAssertFalse(ArrivalFailure(code: "GAME_NOT_FOUND").isFinal)
        XCTAssertFalse(ArrivalFailure.offline.isFinal)
    }

    func test_theStartGameActionMatchesTheWebGalleryWords() {
        // The library's one action starts a fresh game (POST /games); the web gallery
        // uses "New game" / "Starting...", so the app's words match.
        XCTAssertEqual(ArrivalCopy.puzzleStartGame, "New game")
        XCTAssertEqual(ArrivalCopy.puzzleStarting, "Starting")
    }

    func test_theContinueAnotherWayCopyIsPresentAndSubordinateInVoice_I3b() {
        // The tertiary affordance and the sheet it opens (roadmap I3b): the strings
        // exist and read plainly, the two rows name the two secondary methods.
        XCTAssertEqual(ArrivalCopy.continueAnotherWay, "Continue another way")
        XCTAssertFalse(ArrivalCopy.continueSheetTitle.isEmpty)
        XCTAssertEqual(ArrivalCopy.continueRowEmail, "Email")
        XCTAssertEqual(ArrivalCopy.continueRowHisbaan, "Hisbaan")
    }

    func test_theCodeEntryHintNamesTheAddressTheCodeWentTo_I3b() {
        // The code step tells the person where the code went, so a mistyped address is
        // obvious before they hunt an inbox that never got one.
        let hint = ArrivalCopy.codeEntryHint(email: "ada@example.com")
        XCTAssertTrue(hint.contains("ada@example.com"))
    }

    func test_theResendCountdownNamesTheRemainingSeconds_I3b() {
        // The cooldown reads as a live count, so the resend affordance is honest about
        // when it returns.
        XCTAssertTrue(ArrivalCopy.codeResendCountdown(seconds: 12).contains("12"))
    }

    func test_theEmailErrorsSayWhatToDoWithoutServerProse_I3b() {
        // Same voice as the arrival errors: a plain sentence with a remedy, never the
        // server's own words.
        XCTAssertFalse(ArrivalCopy.emailSendFailed.isEmpty)
        XCTAssertFalse(ArrivalCopy.codeVerifyFailed.isEmpty)
    }

    func test_theEmailOTPCodeLengthIsEightAndTheCopyAgrees_I3b() {
        // Supabase's OTP is 8 digits; the one length constant, the field prompt, and the
        // hint copy must all agree so the entry never rejects a valid code or misleads.
        XCTAssertEqual(ArrivalCopy.emailOTPCodeLength, 8)
        // The field prompt is a run of placeholder digits exactly the OTP length, so the
        // person sees how many to type.
        XCTAssertEqual(ArrivalCopy.codeFieldPrompt.count, ArrivalCopy.emailOTPCodeLength)
        XCTAssertTrue(ArrivalCopy.codeFieldPrompt.allSatisfy { $0.isNumber })
        // The send hint states the length in words; it must say "eight", never a stale
        // "six".
        XCTAssertTrue(ArrivalCopy.emailEntryHint.contains("eight-digit"))
        XCTAssertFalse(ArrivalCopy.emailEntryHint.contains("six"))
    }

    func test_startFailureIsOneSentencePerCodeAndNeverShowsTheRawCode() {
        // A failed start reads inline on the card, keyed on the §12 code, same posture
        // as the join and delete errors: say what happened, offer a retry, no raw code.
        let codes = [
            "FULL_ACCOUNT_REQUIRED", "UNAUTHORIZED", "PUZZLE_NOT_FOUND", "INTERNAL",
        ]
        for code in codes {
            let sentence = ArrivalCopy.puzzleStartFailure(forCode: code)
            XCTAssertFalse(sentence.isEmpty)
            XCTAssertFalse(
                sentence.contains(code),
                "no raw codes on screen (§12 posture): \(code)")
        }
        // Network weather and an unknown future code both read as plain, honest lines.
        XCTAssertFalse(ArrivalCopy.puzzleStartFailure(forCode: nil).isEmpty)
        XCTAssertEqual(
            ArrivalCopy.puzzleStartFailure(forCode: "BARRED"),
            "Couldn't start the game. Try again.")
    }

    // MARK: - Display name (onboarding + the Profile page; design/settings/COPY.md)

    func test_theDisplayNameCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.displayNameTitle, "What should we call you?")
        XCTAssertEqual(
            ArrivalCopy.displayNameOnboardingHint,
            "This is how you show up in a room. You can change it later.")
        XCTAssertEqual(ArrivalCopy.displayNameFieldPrompt, "Your name")
        XCTAssertEqual(ArrivalCopy.displayNameSave, "Continue")
        XCTAssertEqual(ArrivalCopy.settingsProfileTitle, "Profile")
        XCTAssertEqual(ArrivalCopy.settingsNameTitle, "Name")
        XCTAssertEqual(ArrivalCopy.settingsNameSave, "Save")
        XCTAssertEqual(ArrivalCopy.settingsNameCancel, "Cancel")
        XCTAssertEqual(ArrivalCopy.settingsProfileFooter, "People in your rooms see this name.")
        XCTAssertEqual(ArrivalCopy.settingsGuestName, "Guest")
        XCTAssertEqual(
            ArrivalCopy.settingsProfileGuestFooter, "Only full accounts can set a name.")
    }

    func test_displayNameErrorIsOneSentencePerCode_includingRateLimit_settingsCOPY() {
        // The onboarding sheet and the Profile page share one error map. Each code reads
        // plainly and never shows the raw code.
        let expected: [String: String] = [
            "NAME_REQUIRED": "Enter a name.",
            "NAME_TOO_LONG": "Use 40 characters or fewer.",
            "NAME_INVALID":
                "That name has characters Crossy can't use. Try letters, numbers, or emoji.",
            "RATE_LIMITED": "Too many changes. Wait a moment and try again.",
            "UNAUTHORIZED": "Your sign-in expired. Sign in again to change your name.",
        ]
        for (code, sentence) in expected {
            XCTAssertEqual(ArrivalCopy.displayNameError(forCode: code), sentence)
            XCTAssertFalse(
                ArrivalCopy.displayNameError(forCode: code).contains(code),
                "no raw codes on screen (§12 posture): \(code)")
        }
        XCTAssertEqual(
            ArrivalCopy.displayNameError(forCode: nil),
            "Couldn't reach Crossy. Check your connection and try again.")
        XCTAssertEqual(
            ArrivalCopy.displayNameError(forCode: "BARRED"),
            "Couldn't save your name. Try again.")
    }

    // MARK: - Root (design/settings/COPY.md)

    func test_theRootRowsReadTheTree_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsTitle, "Settings")
        XCTAssertEqual(ArrivalCopy.settingsAddName, "Add your name")
        XCTAssertEqual(ArrivalCopy.settingsReactionsTitle, "Reactions")
        XCTAssertEqual(ArrivalCopy.settingsSolvingTitle, "Solving")
        XCTAssertEqual(ArrivalCopy.settingsAccountTitle, "Account")
        XCTAssertEqual(ArrivalCopy.privacyPolicy, "Privacy")
        XCTAssertEqual(ArrivalCopy.termsOfService, "Terms")
        XCTAssertEqual(ArrivalCopy.settingsVersionFooter("1.0 (12)"), "Crossy 1.0 (12)")
    }

    func test_theProviderReadsOnTheRootAndTheAccountPage_settingsCOPY() {
        let rows: [(AccountProvider?, String?, String)] = [
            (.discord, "Discord", "Signed in with Discord"),
            (.apple, "Apple", "Signed in with Apple"),
            (.hisbaan, "Hisbaan", "Signed in with Hisbaan"),
            (.email, "Email", "Signed in with email"),
            (nil, nil, "Signed in"),
        ]
        for (provider, row, line) in rows {
            XCTAssertEqual(ArrivalCopy.settingsProviderRowValue(provider), row)
            XCTAssertEqual(ArrivalCopy.settingsSignedInLine(provider), line)
        }
        XCTAssertEqual(ArrivalCopy.settingsGuestRowValue, "Guest")
    }

    // MARK: - Reactions (design/settings/COPY.md; PROTOCOL.md §12, D25)

    func test_theReactionsCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsReactionsTitle, "Reactions")
        XCTAssertEqual(
            ArrivalCopy.settingsReactionsIntro,
            "The five emoji you can drop on the grid for your room to see.")
        XCTAssertEqual(
            ArrivalCopy.settingsReactionsIntroTouch,
            "In a game, tap or hold the reaction key, bottom left of the keyboard, to send one.")
        // The floating reaction button is gone (design/solve/UX.md, Home Row): the copy
        // names the key where it now lives.
        XCTAssertFalse(ArrivalCopy.settingsReactionsIntroTouch.contains("button"))
        XCTAssertEqual(ArrivalCopy.settingsReactionsEditInstruction, "Tap one to replace it.")
        XCTAssertEqual(
            ArrivalCopy.settingsReactionLabel(position: 1, emoji: "🔥"), "Reaction 1, 🔥")
        XCTAssertEqual(ArrivalCopy.settingsReactionReplaceHeading("🔥"), "Replace 🔥")
        XCTAssertEqual(ArrivalCopy.settingsReactionSuggested, "Suggested")
        XCTAssertEqual(ArrivalCopy.settingsReactionPickLabel("🐐"), "Use 🐐")
        XCTAssertEqual(ArrivalCopy.settingsReactionFieldPrompt, "Type or paste an emoji")
        XCTAssertEqual(ArrivalCopy.settingsReactionFieldLabel, "Any emoji")
        XCTAssertEqual(ArrivalCopy.settingsReactionSetReset, "Reset to defaults")
        XCTAssertEqual(ArrivalCopy.settingsReactionRule, "Use a single emoji.")
        XCTAssertEqual(
            ArrivalCopy.settingsReactionsFooter,
            "Saved to your account, so they follow you to other devices.")
        XCTAssertEqual(ArrivalCopy.settingsReactionsGuestFooter, "Saved to this guest account.")
    }

    func test_reactionSetErrorIsOneSentencePerCode_neverTheRawCode_PROTOCOL12() {
        let expected: [String: String] = [
            "REACTION_SET_INVALID": "Use a single emoji.",
            "REACTION_SET_DUPLICATE": "That emoji is already in your set.",
            "REACTION_SET_LENGTH": "Your set needs exactly five emoji.",
            "RATE_LIMITED": "Too many changes. Wait a moment and try again.",
            "UNAUTHORIZED": "Your sign-in expired. Sign in again to save your reactions.",
        ]
        for (code, sentence) in expected {
            XCTAssertEqual(ArrivalCopy.reactionSetError(forCode: code), sentence)
            XCTAssertFalse(
                ArrivalCopy.reactionSetError(forCode: code).contains(code),
                "no raw codes on screen (§12 posture): \(code)")
        }
        XCTAssertEqual(
            ArrivalCopy.reactionSetError(forCode: nil),
            "Couldn't reach Crossy. Check your connection and try again.")
        XCTAssertEqual(
            ArrivalCopy.reactionSetError(forCode: "BARRED"),
            "Couldn't save your reactions. Try again.")
    }

    // MARK: - Solving (design/settings/COPY.md)

    func test_theSolvingCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsSolvingTitle, "Solving")
        XCTAssertEqual(ArrivalCopy.settingsSkipFilledTitle, "Skip filled squares")
        XCTAssertEqual(
            ArrivalCopy.settingsSkipFilledExplanation(on: true),
            "Typing moves to the next empty square in the word.")
        XCTAssertEqual(
            ArrivalCopy.settingsSkipFilledExplanation(on: false),
            "Typing moves to the next square, filled or not.")
        XCTAssertEqual(ArrivalCopy.settingsEndOfWordTitle, "At the end of a word")
        XCTAssertEqual(ArrivalCopy.settingsEndOfWordFirstBlank, "Back to first blank")
        XCTAssertEqual(
            ArrivalCopy.settingsEndOfWordExplanation(nextClue: false),
            "Return to the word's first empty square. "
                + "If the word is full, stay put.")
        XCTAssertEqual(ArrivalCopy.settingsEndOfWordNextClue, "Next clue")
        XCTAssertEqual(
            ArrivalCopy.settingsEndOfWordExplanation(nextClue: true),
            "Move to the next unfinished clue, even if this word has blanks left.")
        XCTAssertEqual(ArrivalCopy.settingsReplay, "Replay")
        XCTAssertEqual(ArrivalCopy.settingsSwipeSensitivityTitle, "Swipe sensitivity")
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.relaxed), "Relaxed")
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.standard), "Standard")
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.precise), "Precise")
        XCTAssertEqual(ArrivalCopy.settingsSwipeCounts, "Counts")
        XCTAssertEqual(ArrivalCopy.settingsSwipeIgnored, "Ignored")
        XCTAssertEqual(ArrivalCopy.settingsSwipePadIdle, "Swipe anywhere on the pad.")
        XCTAssertEqual(ArrivalCopy.settingsSwipePadDuring, "Lift to see if it counts.")
        XCTAssertEqual(ArrivalCopy.settingsSwipeFlickPrefix, "A quick flick, still counted.")
        XCTAssertEqual(
            ArrivalCopy.settingsSwipeSensitivityFooter,
            "How long and straight a swipe on the grid must be to move to the next clue or "
                + "switch direction. A quick flick can count even when it's short.")
        XCTAssertEqual(
            ArrivalCopy.settingsSolvingFooter, "These settings apply to this device only.")
    }

    /// The Backspace switch (16.6b): its title, and the one-line explanation that
    /// follows its value, exactly as COPY.md gives them.
    func test_theBackspaceSwitchCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsBackspaceTitle, "Backspace into previous word")
        XCTAssertEqual(
            ArrivalCopy.settingsBackspaceExplanation(on: true),
            "On an empty first square, Backspace moves to the end of the previous clue "
                + "and clears that square.")
        XCTAssertEqual(
            ArrivalCopy.settingsBackspaceExplanation(on: false),
            "Backspace stops at the start of the word.")
    }

    /// The Board section's switch (17.3): its header, title, and the explanation that
    /// follows the effective value, with its own line when Increase Contrast holds it on.
    func test_theOutlineSwitchCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsBoardTitle, "Board")
        XCTAssertEqual(ArrivalCopy.settingsOutlineMarksTitle, "Outline cursors and words")
        XCTAssertEqual(
            ArrivalCopy.settingsOutlineMarksExplanation(on: true, heldBySystem: false),
            "Your square and word are outlined in your color, friends' cursors in theirs.")
        XCTAssertEqual(
            ArrivalCopy.settingsOutlineMarksExplanation(on: false, heldBySystem: false),
            "Your square and word are tinted in your color.")
        XCTAssertEqual(
            ArrivalCopy.settingsOutlineMarksExplanation(on: true, heldBySystem: true),
            "On because Increase Contrast is on in iOS Settings.")
        // The system hold always reads as on: the screen never shows an off switch the
        // board is ignoring.
        XCTAssertEqual(
            ArrivalCopy.settingsOutlineMarksExplanation(on: false, heldBySystem: true),
            "On because Increase Contrast is on in iOS Settings.")
    }

    // MARK: - Account (design/settings/COPY.md)

    func test_theAccountCopyMatchesTheSettingsCopyTable_settingsCOPY() {
        XCTAssertEqual(ArrivalCopy.settingsAccountTitle, "Account")
        XCTAssertEqual(ArrivalCopy.settingsGuestAccount, "Guest account")
        XCTAssertEqual(
            ArrivalCopy.settingsGuestExplanation,
            "Guests can watch games. Sign in to solve and host.")
        XCTAssertEqual(ArrivalCopy.signOutAction, "Sign out")
        XCTAssertEqual(
            ArrivalCopy.settingsSignOutFooter,
            "Signs you out on this device. Your account and games stay.")
        XCTAssertEqual(
            ArrivalCopy.settingsSignOutGuestFooter,
            "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link.")
        XCTAssertEqual(ArrivalCopy.deleteAccountAction, "Delete account\u{2026}")
        XCTAssertEqual(ArrivalCopy.deleteAccountConfirmTitle, "Delete your account?")
        XCTAssertEqual(
            ArrivalCopy.deleteAccountConfirmBody,
            "This can't be undone. Your name and photo are removed and you leave every game. "
                + "Games you host pass to the solver who joined first, or end if no solver is "
                + "left. Letters you entered stay, credited to a former participant.")
        XCTAssertEqual(ArrivalCopy.deleteAccountConfirmAction, "Delete account")
        XCTAssertEqual(ArrivalCopy.deleteAccountCancelAction, "Cancel")
        XCTAssertEqual(
            ArrivalCopy.deleteFailure(forCode: nil),
            "Couldn't reach Crossy. Check your connection and try again.")
        XCTAssertEqual(
            ArrivalCopy.deleteFailure(forCode: "INTERNAL"),
            "Couldn't delete your account. Try again.")
        XCTAssertEqual(
            ArrivalCopy.deleteFailure(forCode: "UNAUTHORIZED"),
            "Your sign-in expired. Sign in again, then delete your account.")
    }

    // MARK: - Truth fixes and house rules (design/settings/COPY.md)

    /// Every settings string the iOS surface can render, for the sweeps below.
    private var everySettingsString: [String] {
        var all: [String] = [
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
            ArrivalCopy.settingsBackspaceTitle, ArrivalCopy.settingsEndOfWordFirstBlank, ArrivalCopy.settingsEndOfWordNextClue,
            ArrivalCopy.settingsReplay, ArrivalCopy.settingsSwipeSensitivityTitle,
            ArrivalCopy.settingsSwipeCounts, ArrivalCopy.settingsSwipeIgnored,
            ArrivalCopy.settingsSwipePadIdle, ArrivalCopy.settingsSwipePadDuring,
            ArrivalCopy.settingsSwipeFlickPrefix, ArrivalCopy.settingsSwipeSensitivityFooter,
            ArrivalCopy.settingsSolvingFooter, ArrivalCopy.settingsBoardTitle,
            ArrivalCopy.settingsOutlineMarksTitle, ArrivalCopy.settingsGuestAccount,
            ArrivalCopy.settingsGuestExplanation, ArrivalCopy.signOutAction,
            ArrivalCopy.settingsSignOutFooter, ArrivalCopy.settingsSignOutGuestFooter,
            ArrivalCopy.deleteAccountAction, ArrivalCopy.deleteAccountConfirmTitle,
            ArrivalCopy.deleteAccountConfirmBody, ArrivalCopy.deleteAccountConfirmAction,
            ArrivalCopy.deleteAccountCancelAction,
            ArrivalCopy.settingsReactionLabel(position: 3, emoji: "🐐"),
            ArrivalCopy.settingsReactionReplaceHeading("🐐"),
            ArrivalCopy.settingsReactionPickLabel("🐐"),
        ]
        for on in [true, false] {
            all.append(ArrivalCopy.settingsSkipFilledExplanation(on: on))
            all.append(ArrivalCopy.settingsEndOfWordExplanation(nextClue: on))
            all.append(ArrivalCopy.settingsBackspaceExplanation(on: on))
            for held in [true, false] {
                all.append(ArrivalCopy.settingsOutlineMarksExplanation(on: on, heldBySystem: held))
            }
        }
        for preset in SwipeSensitivity.allCases {
            all.append(ArrivalCopy.settingsSwipePresetName(preset))
        }
        let codes: [String?] = [
            nil, "NAME_REQUIRED", "NAME_TOO_LONG", "NAME_INVALID", "RATE_LIMITED",
            "UNAUTHORIZED", "REACTION_SET_INVALID", "REACTION_SET_DUPLICATE",
            "REACTION_SET_LENGTH", "BARRED",
        ]
        for code in codes {
            all.append(ArrivalCopy.displayNameError(forCode: code))
            all.append(ArrivalCopy.reactionSetError(forCode: code))
            all.append(ArrivalCopy.deleteFailure(forCode: code))
        }
        let providers: [AccountProvider?] = [.discord, .apple, .hisbaan, .email, nil]
        for provider in providers {
            all.append(ArrivalCopy.settingsSignedInLine(provider))
        }
        return all
    }

    func test_noRetiredTruthFixStringSurvives_settingsCOPY() {
        let retired = [
            "Your five", "Once the word is full", "turns the page",
            "Nothing changed", "the last one", "stay as they are", "slot", "Slot",
            "Keep my account", "Use the defaults",
        ]
        for line in everySettingsString {
            for phrase in retired {
                XCTAssertFalse(line.contains(phrase), "retired copy '\(phrase)' in: \(line)")
            }
        }
    }

    func test_theSettingsCopyKeepsTheHouseRules_settingsCOPY() {
        for line in everySettingsString {
            XCTAssertFalse(line.contains("\u{2014}"), "no em dashes: \(line)")
            XCTAssertFalse(line.contains("!"), "no exclamation marks: \(line)")
            XCTAssertFalse(line.contains("..."), "no three-dot progress: \(line)")
        }
        // "…" appears only on the row that opens a confirmation.
        let ellipsized = everySettingsString.filter { $0.contains("\u{2026}") }
        XCTAssertEqual(ellipsized, [ArrivalCopy.deleteAccountAction])
    }
}
