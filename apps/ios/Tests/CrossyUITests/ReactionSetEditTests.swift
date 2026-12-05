import CrossyProtocol
import XCTest

@testable import CrossyUI

// The Reactions page's one commit model (design/settings/UX.md, "Reactions"): a pick
// replaces the selected emoji and saves at once; a pick already in the set swaps the
// two, so the grid never builds a duplicate (web's swap rule, now on every platform).
// Reset to defaults shows only when the set differs from the defaults (D25: nil is the
// default five).

final class ReactionSetEditTests: XCTestCase {
    private let defaults = ReactionSetSpec.defaultSet  // 🔥 🤔 🐐 💀 😭

    func test_aNewEmojiReplacesTheSelectedOne_settingsUX() {
        XCTAssertEqual(
            ReactionSetEdit.placing("🎉", at: 0, in: defaults), ["🎉", "🤔", "🐐", "💀", "😭"])
        XCTAssertEqual(
            ReactionSetEdit.placing("🎉", at: 4, in: defaults), ["🔥", "🤔", "🐐", "💀", "🎉"])
    }

    func test_anEmojiAlreadyInTheSetSwapsWithTheSelectedOne_neverDuplicates_D25() {
        let swapped = ReactionSetEdit.placing("🐐", at: 0, in: defaults)
        XCTAssertEqual(swapped, ["🐐", "🤔", "🔥", "💀", "😭"])
        XCTAssertNil(ReactionSetSpec.validate(swapped))
    }

    func test_pickingTheSelectedEmojiChangesNothing_settingsUX() {
        XCTAssertEqual(ReactionSetEdit.placing("🔥", at: 0, in: defaults), defaults)
    }

    func test_resetShowsOnlyWhenTheSetDiffersFromTheDefaults_settingsUX() {
        XCTAssertFalse(ReactionSetEdit.showsReset(personal: nil))
        XCTAssertFalse(ReactionSetEdit.showsReset(personal: defaults))
        XCTAssertTrue(ReactionSetEdit.showsReset(personal: ["🎉", "🤔", "🐐", "💀", "😭"]))
    }

    func test_theSuggestedGridHoldsDistinctValidEmoji_andEndsOnTheAnyEmojiCell_settingsUX() {
        let picks = ReactionSetEdit.suggested
        XCTAssertEqual(Set(picks).count, picks.count, "no duplicate picks")
        for pick in picks {
            XCTAssertTrue(ReactionSetSpec.isReactionEmoji(pick), pick)
        }
        // With the trailing "any emoji" cell the grid fills whole rows of eight.
        XCTAssertEqual((picks.count + 1) % ReactionSetEdit.gridColumns, 0)
    }
}
