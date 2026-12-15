// The Settings copy maps: which catalog message a code, a provider, a preset or a switch
// value reads. The words live in copy/settings.yaml and arrive through the generated
// `Copy.settings` accessors (docs/design/copy-catalog.md); only the choosing lives here.
// Plain messages are read at the call site, not wrapped. Errors key on the stable §12
// code string (PROTOCOL.md §12): `nil` is network weather (nothing was judged), and the
// raw code never renders. CopyRatchetTests fails on an English literal here.

import CrossyCopy

extension ArrivalCopy {
    // MARK: - Root and Account

    /// The Account row's trailing value: the provider's name, nil when unknown (the row
    /// then shows no value).
    public static func settingsProviderRowValue(_ provider: AccountProvider?) -> String? {
        provider.map { Copy.settings.root.provider(provider: $0.code) }
    }

    /// The signed-in line at the top of the Account page; an unknown provider reads the
    /// select's `other` branch.
    public static func settingsSignedInLine(_ provider: AccountProvider?) -> String {
        Copy.settings.account.signedIn(provider: provider?.code ?? "other")
    }

    // MARK: - Errors

    /// One message per display-name failure. The onboarding sheet and the Profile page
    /// share this map (copy/common.yaml, common.displayName.error). The length limit is the
    /// shared name bound (vectors/identity/display-name.json), not a number in a sentence.
    public static func displayNameError(forCode code: String?) -> String {
        switch code {
        case nil: return Copy.common.errors.network
        case "NAME_REQUIRED": return Copy.common.displayName.error.required
        case "NAME_TOO_LONG":
            return Copy.common.displayName.error.tooLong(max: DisplayNameEntry.maxGraphemes)
        case "NAME_INVALID": return Copy.common.displayName.error.invalid
        case "RATE_LIMITED": return Copy.common.errors.rateLimited
        case "UNAUTHORIZED": return Copy.common.displayName.error.unauthorized
        default: return Copy.common.displayName.error.unknown
        }
    }

    /// One message per reaction-set failure (D25). Local gating catches most of these
    /// first, but the message must stand when the server rules.
    public static func reactionSetError(forCode code: String?) -> String {
        switch code {
        case nil: return Copy.common.errors.network
        case "REACTION_SET_INVALID": return Copy.settings.reactions.error.invalid
        case "REACTION_SET_DUPLICATE": return Copy.settings.reactions.error.duplicate
        case "REACTION_SET_LENGTH": return Copy.settings.reactions.error.length
        case "RATE_LIMITED": return Copy.common.errors.rateLimited
        case "UNAUTHORIZED": return Copy.settings.reactions.error.unauthorized
        default: return Copy.settings.reactions.error.unknown
        }
    }

    /// The inline delete failure. Never "Nothing changed": the API commits the tombstone
    /// before the vendor call, so a failure can leave a partial deletion a retry completes.
    public static func deleteFailure(forCode code: String?) -> String {
        switch code {
        case nil: return Copy.common.errors.network
        case "UNAUTHORIZED": return Copy.settings.account.deleteError.unauthorized
        default: return Copy.settings.account.deleteError.unknown
        }
    }

    // MARK: - Solving

    /// The Skip filled squares switch's explanation, which follows its value.
    public static func settingsSkipFilledExplanation(on: Bool) -> String {
        on ? Copy.settings.solving.skipFilled.on : Copy.settings.solving.skipFilled.off
    }

    /// The selected end-of-word option's explanation.
    public static func settingsEndOfWordExplanation(nextClue: Bool) -> String {
        nextClue
            ? Copy.settings.solving.endOfWord.nextClueExplanation
            : Copy.settings.solving.endOfWord.firstBlankExplanation
    }

    /// The Backspace switch's explanation, which follows its value.
    public static func settingsBackspaceExplanation(on: Bool) -> String {
        on ? Copy.settings.solving.backspace.on : Copy.settings.solving.backspace.off
    }

    /// The Space switch's explanation, which follows its value. iOS's copy names the
    /// hardware keyboard: the on-screen keys have no Space.
    public static func settingsSpaceExplanation(switchesDirection: Bool) -> String {
        switchesDirection ? Copy.settings.solving.space.on : Copy.settings.solving.space.off
    }

    /// The outline switch's explanation, which follows the board's effective marks.
    /// `heldBySystem` (Increase Contrast is on) reads as held whatever was stored, so the
    /// screen never shows an off switch the board is ignoring.
    public static func settingsOutlineMarksExplanation(on: Bool, heldBySystem: Bool) -> String {
        if heldBySystem { return Copy.settings.solving.board.outline.heldBySystem }
        return on ? Copy.settings.solving.board.outline.on : Copy.settings.solving.board.outline.off
    }

    /// A swipe-sensitivity preset's name (touch platforms only; shared with Android).
    public static func settingsSwipePresetName(_ preset: SwipeSensitivity) -> String {
        switch preset {
        case .relaxed: return Copy.settings.solving.swipe.relaxed
        case .standard: return Copy.settings.solving.swipe.standard
        case .precise: return Copy.settings.solving.swipe.precise
        }
    }

    /// The pad's verdict line after a lift, judged under the selected `preset`.
    public static func swipePadVerdictLine(
        _ verdict: SwipePadVerdict, preset: SwipeSensitivity
    ) -> String {
        switch verdict.outcome {
        case .counts(let intent, _):
            let what: String
            switch intent {
            case .nextWord: what = Copy.settings.solving.swipe.verdict.nextClue
            case .previousWord: what = Copy.settings.solving.swipe.verdict.previousClue
            case .toggleDirection: what = Copy.settings.solving.swipe.verdict.directionSwitched
            }
            return verdict.flickRescued
                ? Copy.settings.solving.swipe.verdict.flicked(verdict: what) : what
        case .tooShort:
            return Copy.settings.solving.swipe.verdict.tooShort(
                preset: settingsSwipePresetName(preset))
        case .tooDiagonal:
            return Copy.settings.solving.swipe.verdict.tooDiagonal(
                preset: settingsSwipePresetName(preset))
        }
    }
}
