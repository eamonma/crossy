// Arrival copy (EXPERIENCE.md §5, ID-5): plain and warm, controls that say what
// happens, errors that say what went wrong and what to do, without apology. Lexicon
// sentences are verbatim contract; everything else here follows their voice. Errors
// key on the stable §12 code STRING (PROTOCOL.md §12), one human sentence per code:
// CrossyUI does not import CrossyProtocol (AD-2), and the codes are strings on the
// wire anyway, so the composition root passes the code through and the raw string
// never reaches the screen.

/// A failed arrival call as the screens consume it: the stable code when the server
/// spoke, nil when the network never answered. The sentence derives from the code
/// alone, never from server prose.
public struct ArrivalFailure: Error, Equatable, Sendable {
    /// The §12 code string (`GAME_NOT_FOUND`, `DENIED`, ...), or nil for network
    /// weather (nothing was judged).
    public let code: String?

    public init(code: String?) {
        self.code = code
    }

    /// Network weather: no server verdict, retrying can help.
    public static let offline = ArrivalFailure(code: nil)

    public var sentence: String { ArrivalCopy.sentence(forCode: code) }

    /// DENIED is honest and final (EXPERIENCE.md §3 Join): the denylist does not
    /// change on retry, so the join screen stops inviting one.
    public var isFinal: Bool { code == "DENIED" }
}

/// The legal page a footer button asks for. Screens signal this intent through
/// `onOpenLegal` and never hold URLs (AD-2); the composition root maps it to the
/// web origin's live page and presents an in-app Safari sheet.
public enum LegalPage: Sendable, Equatable {
    case privacy
    case terms
}

public enum ArrivalCopy {
    // MARK: - Welcome (EXPERIENCE.md §3: wordmark, one line, one button)

    /// The one line that says what this is.
    public static let welcomeLine = "Crosswords you solve together."
    public static let continueWithApple = "Continue with Apple"
    public static let continueWithDiscord = "Continue with Discord"
    /// The two secondary methods (roadmap I3b), worded like the primary buttons.
    public static let continueWithHisbaan = "Continue with Hisbaan"
    public static let continueWithEmail = "Continue with email"

    // MARK: - "Continue another way" sheet (roadmap I3b)

    /// The quiet tertiary affordance under the two primary buttons: it opens the sheet
    /// that holds the secondary methods. Subordinate by design, so it reads as an
    /// escape hatch, not a third first-class button.
    public static let continueAnotherWay = "Continue another way"
    /// The sheet's own title, and the two rows it lists.
    public static let continueSheetTitle = "Another way in"
    public static let continueRowEmail = "Email"
    public static let continueRowHisbaan = "Hisbaan"
    /// The email step: the field's prompt, the one line under it, and the send action.
    public static let emailEntryTitle = "Sign in with email"
    public static let emailFieldPrompt = "you@example.com"
    public static let emailEntryHint = "We'll send an eight-digit code to your inbox."
    public static let emailSendCode = "Send code"
    /// The OTP length Supabase is configured for (8 digits). One constant the field cap,
    /// the Verify gate, and the field prompt all read, so the entry can never drift from
    /// the server's length; the copy above ("eight-digit") states it in words.
    public static let emailOTPCodeLength = 8
    /// The code step: the title names the address the code went to, the field prompt,
    /// the verify action, and the resend affordance (with its counting-down twin).
    public static let codeEntryTitle = "Enter the code"
    public static func codeEntryHint(email: String) -> String {
        "We sent a code to \(email). Enter it to sign in."
    }
    public static let codeFieldPrompt = "00000000"
    public static let codeVerify = "Verify"
    public static let codeResend = "Resend code"
    public static let codeResending = "Sending a new code"
    public static func codeResendCountdown(seconds: Int) -> String {
        "Resend code in \(seconds)s"
    }
    /// Calm error copy for the two steps (same voice as the arrival errors: say what
    /// happened, offer the retry, no apology). The send and verify failures read as
    /// plain sentences; the server prose never reaches the screen.
    public static let emailSendFailed = "Couldn't send the code. Check the address and try again."
    public static let codeVerifyFailed = "That code didn't work. Check it and try again, or resend."
    /// Auth failure returns here with a plain retry, never a dead end.
    public static let signInFailed = "Sign-in didn't finish. Try again."
    /// The honest unconfigured state: the plist slots are empty in this build.
    public static let signInUnconfigured = "This build isn't set up for sign-in yet."
    /// The quiet legal pair shown before sign-in and again inside Settings; each
    /// opens its live page (/privacy, /terms) in an in-app Safari sheet.
    public static let privacyPolicy = "Privacy"
    public static let termsOfService = "Terms"

    // MARK: - Rooms (lexicon: home is Rooms)

    public static let roomsTitle = "Rooms"
    /// The empty state is an invitation, not a void: one line, then the standing
    /// actions carry the rest.
    public static let roomsEmpty = "No rooms yet. Join a friend's room with a code."
    /// The quiet caps label over the trailing shelf that gathers finished rooms, so the
    /// live rooms stay current up top (the web's grammar, Home.tsx). The same word the web
    /// shelf uses. Rendered only when at least one room is solved.
    public static let roomsSolvedSection = "Solved"
    /// The quiet caps label over the trailing shelf that gathers host-ended rooms, below the
    /// "Solved" shelf (the web's grammar, Home.tsx). The same word the web shelf uses.
    /// Rendered only when at least one room was abandoned.
    public static let roomsEndedSection = "Ended"

    // MARK: - Join (the top affordance and its camera-first panel)

    /// The top-trailing capsule on Rooms: one word, the glyph carries the how.
    public static let joinAffordance = "Join"
    /// The panel title: a room is what you join, however the code arrives.
    public static let joinTitle = "Join a room"
    /// Under the viewport, before the field: the typed path is always standing.
    public static let joinTypeInstead = "or type the code"
    /// The camera refused or absent: one plain sentence in the viewport, the field
    /// still beneath it (never a dead end).
    public static let joinScanDenied =
        "The camera's off for Crossy. Type the code, or turn it on in Settings."
    public static let joinAction = "Join"

    // MARK: - Puzzles (the library tab: what you've uploaded, browse-only until the
    // create-flow slice)

    public static let puzzlesTitle = "Puzzles"
    /// The empty state names the one place uploads happen today; the tab never
    /// pretends to an upload flow it doesn't have.
    public static let puzzlesEmpty = "No puzzles yet. Upload one on the web and it shows up here."
    /// The one action on a puzzle card: start a fresh game from that upload (the
    /// replay-without-reupload path the empty state points at). The web gallery uses
    /// the same words.
    public static let puzzleStartGame = "New game"
    /// The card's in-flight label while `POST /games` is out, the web's "Starting..."
    /// with the same voice.
    public static let puzzleStarting = "Starting"
    /// A failed start stays on the list and lets the card recover (a toast would be
    /// noise); the one line reads inline, keyed on the §12 code.
    public static func puzzleStartFailure(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy to start the game. Try again."
        case "FULL_ACCOUNT_REQUIRED":
            return "Starting a game needs a signed-in account."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again, then start the game."
        case "PUZZLE_NOT_FOUND":
            return "That puzzle is no longer available."
        default:
            return "Couldn't start the game. Try again."
        }
    }

    // MARK: - Settings (design/settings/COPY.md: the redesign's final strings)

    // Root: the tree's rows (UX.md, "The tree").

    /// The screen title, and the tab's label (the signed-in shell's three tabs are
    /// the three place names: Rooms, Puzzles, Settings).
    public static let settingsTitle = "Settings"
    /// The Profile row when the account has no name yet. Never "Signed in": that is
    /// not a name (COPY.md, truth fixes).
    public static let settingsAddName = "Add your name"
    /// A guest's name on the Profile row and page, read-only.
    public static let settingsGuestName = "Guest"
    public static let settingsReactionsTitle = "Reactions"
    public static let settingsSolvingTitle = "Solving"
    public static let settingsAccountTitle = "Account"
    /// The Account row's trailing value for a guest.
    public static let settingsGuestRowValue = "Guest"
    /// The version footer under the last group: "Crossy 1.0 (12)".
    public static func settingsVersionFooter(_ version: String) -> String {
        "Crossy \(version)"
    }

    /// The Account row's trailing value: the provider's name, nil when unknown.
    public static func settingsProviderRowValue(_ provider: AccountProvider?) -> String? {
        switch provider {
        case .discord: return "Discord"
        case .apple: return "Apple"
        case .email: return "Email"
        case .hisbaan: return "Hisbaan"
        case nil: return nil
        }
    }

    // Profile.

    public static let settingsProfileTitle = "Profile"
    /// The name row's label, and the field's a11y label while editing.
    public static let settingsNameTitle = "Name"
    public static let settingsNameSave = "Save"
    public static let settingsNameCancel = "Cancel"
    public static let settingsProfileFooter = "People in your rooms see this name."
    public static let settingsProfileGuestFooter = "Only full accounts can set a name."

    // MARK: - Display name (onboarding + the Profile page)

    /// The onboarding sheet: the question, the one line under it, the field's prompt and
    /// a11y label, and the single-tap confirm. Calm, American English, no apology.
    public static let displayNameTitle = "What should we call you?"
    public static let displayNameOnboardingHint =
        "This is how you show up in a room. You can change it later."
    public static let displayNameFieldPrompt = "Your name"
    public static let displayNameSave = "Continue"

    /// One human sentence per display-name failure, keyed on the stable §12 code (the
    /// deleteFailure pattern). `nil` is network weather (nothing was judged). The
    /// onboarding submit and the Profile page share this one map (COPY.md, "Name
    /// errors"). The raw code never renders.
    public static func displayNameError(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy. Check your connection and try again."
        case "NAME_REQUIRED":
            return "Enter a name."
        case "NAME_TOO_LONG":
            return "Use 40 characters or fewer."
        case "NAME_INVALID":
            return "That name has characters Crossy can't use. Try letters, numbers, or emoji."
        case "RATE_LIMITED":
            return "Too many changes. Wait a moment and try again."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again to change your name."
        default:
            return "Couldn't save your name. Try again."
        }
    }

    // Reactions (PROTOCOL.md §9, D25). The set has no name: "Your five" is retired, and
    // "slot" never appears, visible or spoken.

    public static let settingsReactionsIntro =
        "The five emoji you can drop on the grid for your room to see."
    public static let settingsReactionsIntroTouch =
        "In a game, tap or hold the reaction key, bottom left of the keyboard, to send one."
    public static let settingsReactionsEditInstruction = "Tap one to replace it."
    /// A stage emoji's a11y label: position, then the emoji ("Reaction 1, 🔥").
    public static func settingsReactionLabel(position: Int, emoji: String) -> String {
        "Reaction \(position), \(emoji)"
    }
    /// The heading naming the replace target ("Replace 🔥"), on the any-emoji sheet.
    public static func settingsReactionReplaceHeading(_ emoji: String) -> String {
        "Replace \(emoji)"
    }
    public static let settingsReactionSuggested = "Suggested"
    /// A Suggested cell's a11y label ("Use 🐐").
    public static func settingsReactionPickLabel(_ emoji: String) -> String {
        "Use \(emoji)"
    }
    /// The free-entry field's placeholder, and the any-emoji cell's and field's a11y label.
    public static let settingsReactionFieldPrompt = "Type or paste an emoji"
    public static let settingsReactionFieldLabel = "Any emoji"
    /// Back to the default five (a null PATCH, §12); shown only when the set differs.
    public static let settingsReactionSetReset = "Reset to defaults"
    /// The gentle single-emoji rule, shown when typed input fails the local gate.
    public static let settingsReactionRule = "Use a single emoji."
    public static let settingsReactionsFooter =
        "Saved to your account, so they follow you to other devices."
    public static let settingsReactionsGuestFooter = "Saved to this guest account."

    /// One human sentence per reaction-set failure, keyed on the stable §12 code (the
    /// displayNameError pattern). nil is network weather (nothing was judged); the raw
    /// code never renders. Local gating catches most of these first, but the sentence
    /// must stand when the server rules.
    public static func reactionSetError(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy. Check your connection and try again."
        case "REACTION_SET_INVALID":
            return "Use a single emoji."
        case "REACTION_SET_DUPLICATE":
            return "That emoji is already in your set."
        case "REACTION_SET_LENGTH":
            return "Your set needs exactly five emoji."
        case "RATE_LIMITED":
            return "Too many changes. Wait a moment and try again."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again to save your reactions."
        default:
            return "Couldn't save your reactions. Try again."
        }
    }

    // Solving (per device). The trace carries no caption: the arcs and the selected
    // option's explanation say it.

    public static let settingsSkipFilledTitle = "Skip filled squares"
    /// The switch's one-line explanation, which follows its value.
    public static func settingsSkipFilledExplanation(on: Bool) -> String {
        on
            ? "Typing moves to the next empty square in the word."
            : "Typing moves to the next square, filled or not."
    }
    public static let settingsEndOfWordTitle = "At the end of a word"
    public static let settingsEndOfWordFirstBlank = "Back to first blank"
    public static let settingsEndOfWordNextClue = "Next clue"
    /// The selected end-of-word option's explanation.
    public static func settingsEndOfWordExplanation(nextClue: Bool) -> String {
        nextClue
            ? "Move to the next unfinished clue, even if this word has blanks left."
            : "Return to the word's first empty square. "
                + "If the word is full, stay put."
    }
    public static let settingsBackspaceTitle = "Backspace into previous word"
    /// The Backspace switch's one-line explanation, which follows its value.
    public static func settingsBackspaceExplanation(on: Bool) -> String {
        on
            ? "On an empty first square, Backspace moves to the end of the previous clue "
                + "and clears that square."
            : "Backspace stops at the start of the word."
    }
    public static let settingsReplay = "Replay"

    /// The swipe-sensitivity section (root DESIGN.md §5; touch platforms only). The
    /// preset names are shared with the Android twin.
    public static let settingsSwipeSensitivityTitle = "Swipe sensitivity"
    public static func settingsSwipePresetName(_ preset: SwipeSensitivity) -> String {
        switch preset {
        case .relaxed: return "Relaxed"
        case .standard: return "Standard"
        case .precise: return "Precise"
        }
    }
    /// The per-preset mark for the pad's last swipe.
    public static let settingsSwipeCounts = "Counts"
    public static let settingsSwipeIgnored = "Ignored"
    /// The pad's line before a swipe and while the finger is down.
    public static let settingsSwipePadIdle = "Swipe anywhere on the pad."
    public static let settingsSwipePadDuring = "Lift to see if it counts."
    /// The prefix on a swipe flick assist rescued.
    public static let settingsSwipeFlickPrefix = "A quick flick, still counted."
    public static let settingsSwipeSensitivityFooter =
        "How long and straight a swipe on the grid must be to move to the next clue or "
        + "switch direction. A quick flick can count even when it's short."
    /// The Solving page's scope footer.
    public static let settingsSolvingFooter = "These settings apply to this device only."

    /// The Board section (17.3; owner ruling 2026-12-05): the board's marks, tint by
    /// default, outlined on request or whenever iOS Increase Contrast is on.
    public static let settingsBoardTitle = "Board"
    public static let settingsOutlineMarksTitle = "Outline cursors and words"
    /// The switch's one-line explanation, which follows the board's effective marks.
    /// `heldBySystem` (Increase Contrast is on) reads as on whatever was stored, so the
    /// screen never shows an off switch the board is ignoring.
    public static func settingsOutlineMarksExplanation(on: Bool, heldBySystem: Bool) -> String {
        if heldBySystem { return "On because Increase Contrast is on in iOS Settings." }
        return on
            ? "Your square and word are outlined in your color, friends' cursors in theirs."
            : "Your square and word are tinted in your color."
    }

    /// The pad's verdict line after a lift, judged under the selected `preset`.
    public static func swipePadVerdictLine(
        _ verdict: SwipePadVerdict, preset: SwipeSensitivity
    ) -> String {
        let name = settingsSwipePresetName(preset)
        switch verdict.outcome {
        case .counts(let intent, _):
            let what: String
            switch intent {
            case .nextWord: what = "Next clue."
            case .previousWord: what = "Previous clue."
            case .toggleDirection: what = "Direction switched."
            }
            return verdict.flickRescued ? "\(settingsSwipeFlickPrefix) \(what)" : what
        case .tooShort:
            return "Too short for \(name)."
        case .tooDiagonal:
            return "Too diagonal for \(name)."
        }
    }

    // Account.

    /// The signed-in line at the top of the Account page.
    public static func settingsSignedInLine(_ provider: AccountProvider?) -> String {
        switch provider {
        case .discord: return "Signed in with Discord"
        case .apple: return "Signed in with Apple"
        case .hisbaan: return "Signed in with Hisbaan"
        case .email: return "Signed in with email"
        case nil: return "Signed in"
        }
    }
    public static let settingsGuestAccount = "Guest account"
    public static let settingsGuestExplanation =
        "Guests can watch games. Sign in to solve and host."
    public static let signOutAction = "Sign out"
    public static let settingsSignOutFooter =
        "Signs you out on this device. Your account and games stay."
    public static let settingsSignOutGuestFooter =
        "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link."
    /// The row that opens the confirmation, so it carries the ellipsis.
    public static let deleteAccountAction = "Delete account\u{2026}"

    /// The two-beat confirmation: the consequence stated plainly, so the destructive
    /// action is never a surprise. Succession is verified: `succeedHost` orders solvers
    /// by `joinedAt` (apps/api/src/identity/succession.ts).
    public static let deleteAccountConfirmTitle = "Delete your account?"
    public static let deleteAccountConfirmBody =
        "This can't be undone. Your name and photo are removed and you leave every game. "
        + "Games you host pass to the solver who joined first, or end if no solver is "
        + "left. Letters you entered stay, credited to a former participant."
    /// The destructive button in the dialog.
    public static let deleteAccountConfirmAction = "Delete account"
    public static let deleteAccountCancelAction = "Cancel"

    /// The inline delete-failure sentence, keyed on the stable §12 code. Never "Nothing
    /// changed": the API commits the tombstone before the vendor call, so a failure can
    /// leave a partial deletion a retry completes.
    public static func deleteFailure(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy. Check your connection and try again."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again, then delete your account."
        default:
            return "Couldn't delete your account. Try again."
        }
    }

    // MARK: - Errors, keyed on stable codes only (PROTOCOL.md §12)

    /// One human sentence per §12 code. An unknown code (the vocabulary grows, §12
    /// says so) degrades to the plain fallback; the raw code never renders.
    public static func sentence(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy. Check your connection and try again."
        case "GAME_NOT_FOUND":
            // Lexicon verbatim: join failure.
            return "That code doesn't match any room."
        case "DENIED":
            // Lexicon verbatim: kicked; on a join the denylist is the only cause.
            return "The host removed you from this room."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again."
        case "FULL_ACCOUNT_REQUIRED":
            return "This needs a signed-in account."
        case "VALIDATION":
            return "That isn't a code Crossy recognizes."
        default:
            return "Something went wrong. Try again."
        }
    }
}
