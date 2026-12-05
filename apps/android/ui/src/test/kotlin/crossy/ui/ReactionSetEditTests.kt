// The Reactions page's one commit model (design/settings/UX.md, "Reactions"): a pick replaces the
// selected emoji and saves at once; a pick already in the set swaps the two, so the grid never builds
// a duplicate (web's swap rule, now on every platform). Reset to defaults shows only when the set
// differs from the defaults (D25: null is the default five). Ported case for case from apps/ios
// ReactionSetEditTests.swift, plus the any-emoji field's filter (the iOS sheet's private rule, pure
// here so it is pinned).

package crossy.ui

import crossy.protocol.ReactionSetSpec
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ReactionSetEditTests {
    private val defaults = ReactionSetSpec.defaultSet // 🔥 🤔 🐐 💀 😭

    @Test
    fun aNewEmojiReplacesTheSelectedOne_settingsUX() {
        assertEquals(listOf("🎉", "🤔", "🐐", "💀", "😭"), ReactionSetEdit.placing("🎉", 0, defaults))
        assertEquals(listOf("🔥", "🤔", "🐐", "💀", "🎉"), ReactionSetEdit.placing("🎉", 4, defaults))
    }

    @Test
    fun anEmojiAlreadyInTheSetSwapsWithTheSelectedOne_neverDuplicates_D25() {
        val swapped = ReactionSetEdit.placing("🐐", 0, defaults)
        assertEquals(listOf("🐐", "🤔", "🔥", "💀", "😭"), swapped)
        assertNull(ReactionSetSpec.validate(swapped))
    }

    @Test
    fun pickingTheSelectedEmojiChangesNothing_settingsUX() {
        assertEquals(defaults, ReactionSetEdit.placing("🔥", 0, defaults))
    }

    @Test
    fun resetShowsOnlyWhenTheSetDiffersFromTheDefaults_settingsUX() {
        assertFalse(ReactionSetEdit.showsReset(null))
        assertFalse(ReactionSetEdit.showsReset(defaults))
        assertTrue(ReactionSetEdit.showsReset(listOf("🎉", "🤔", "🐐", "💀", "😭")))
    }

    @Test
    fun theSuggestedGridHoldsDistinctValidEmoji_andEndsOnTheAnyEmojiCell_settingsUX() {
        val picks = ReactionSetEdit.suggested
        assertEquals(picks.size, picks.toSet().size, "no duplicate picks")
        for (pick in picks) {
            assertTrue(ReactionSetSpec.isReactionEmoji(pick), pick)
        }
        // With the trailing "any emoji" cell the grid fills whole rows of eight.
        assertEquals(0, (picks.size + 1) % ReactionSetEdit.GRID_COLUMNS)
        // The default five lead, so a person can always pick their way back.
        assertEquals(defaults, picks.take(5))
    }

    // The any-emoji field (UX.md: one RGI emoji grapheme, newest grapheme wins).

    @Test
    fun aSingleEmojiInTheFieldPicksAtOnce_settingsUX() {
        assertEquals(ReactionSetEdit.Entry.Pick("🦆"), ReactionSetEdit.entry("", "🦆"))
        assertEquals(ReactionSetEdit.Entry.Pick("👍🏽"), ReactionSetEdit.entry("", "👍🏽"))
    }

    @Test
    fun theNewestGraphemeWins_whenTheKeyboardAppends_settingsUX() {
        assertEquals(ReactionSetEdit.Entry.Pick("🐐"), ReactionSetEdit.entry("🔥", "🔥🐐"))
        assertEquals(ReactionSetEdit.Entry.Pick("👍🏽"), ReactionSetEdit.entry("🔥", "🔥👍🏽"))
    }

    @Test
    fun anythingElseFiltersBackOut_withTheGentleRule_settingsUX() {
        assertEquals(ReactionSetEdit.Entry.Refuse, ReactionSetEdit.entry("", "a"))
        assertEquals(ReactionSetEdit.Entry.Refuse, ReactionSetEdit.entry("", "ab"))
        assertEquals(ReactionSetEdit.Entry.Refuse, ReactionSetEdit.entry("🔥", "🔥a"))
        // Clearing the field is not a refusal: the rule stands down.
        assertEquals(ReactionSetEdit.Entry.Clear, ReactionSetEdit.entry("a", ""))
    }
}
