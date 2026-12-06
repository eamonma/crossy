// The Settings copy logic: which catalog key each code and state reads (copy/settings.yaml,
// docs/design/copy-catalog.md). The wording itself is the catalog's, held to it by `pnpm copy:check`;
// these tests pin the mapping, never the English, so they compare against the accessors. Also the
// house rules over every Settings string Android ships (no em dashes, no exclamation marks, "…" only
// on the row that opens a confirmation, "slot" nowhere).

package crossy.ui

import crossy.protocol.DisplayName
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyRuntime
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class SettingsCopyLogicTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    // Profile and the shared name errors (onboarding and the Profile page read one map).

    @Test
    fun displayNameErrorReadsOneKeyPerCode_neverTheRawCode_PROTOCOL12() {
        val expected = mapOf(
            "NAME_REQUIRED" to Copy.settings.profile.nameError.required,
            "NAME_TOO_LONG" to Copy.settings.profile.nameError.tooLong(max = DisplayName.MAX_GRAPHEMES),
            "NAME_INVALID" to Copy.settings.profile.nameError.invalid,
            "RATE_LIMITED" to Copy.settings.errors.rateLimited,
            "UNAUTHORIZED" to Copy.settings.profile.nameError.unauthorized,
        )
        for ((code, sentence) in expected) {
            assertEquals(sentence, ArrivalCopy.displayNameError(code))
            assertFalse(ArrivalCopy.displayNameError(code).contains(code), "no raw codes on screen: $code")
        }
        assertEquals(Copy.settings.errors.network, ArrivalCopy.displayNameError(null))
        assertEquals(Copy.settings.profile.nameError.unknown, ArrivalCopy.displayNameError("BARRED"))
    }

    @Test
    fun theTooLongErrorStatesTheProtocolLimit_PROTOCOL12() {
        assertEquals(
            Copy.settings.profile.nameError.tooLong(max = DisplayName.MAX_GRAPHEMES),
            ArrivalCopy.displayNameError("NAME_TOO_LONG"),
        )
        assertTrue(ArrivalCopy.displayNameError("NAME_TOO_LONG").contains("${DisplayName.MAX_GRAPHEMES}"))
    }

    // Root and Account: the provider codes are the catalog's select cases.

    @Test
    fun theProviderCodesAreTheCatalogSelectCases_settingsCOPY() {
        assertEquals(
            listOf("discord", "apple", "email", "hisbaan"),
            AccountProvider.entries.map { it.code },
        )
        for (provider in AccountProvider.entries) {
            assertEquals(Copy.settings.root.provider(provider = provider.code), ArrivalCopy.settingsProviderRowValue(provider))
            assertEquals(Copy.settings.account.signedIn(provider = provider.code), ArrivalCopy.settingsSignedInLine(provider))
            // Every known provider has its own case, never the fallback.
            assertFalse(ArrivalCopy.settingsProviderRowValue(provider).isNullOrEmpty(), "$provider names itself")
            assertFalse(
                ArrivalCopy.settingsSignedInLine(provider) == Copy.settings.account.signedIn(provider = ""),
                "$provider has its own signed-in line",
            )
        }
        // An unknown provider: no trailing value, and the plain signed-in line.
        assertNull(ArrivalCopy.settingsProviderRowValue(null))
        assertEquals(Copy.settings.account.signedIn(provider = ""), ArrivalCopy.settingsSignedInLine(null))
    }

    // Reactions (PROTOCOL.md §12, D25).

    @Test
    fun reactionSetErrorReadsOneKeyPerCode_neverTheRawCode_PROTOCOL12() {
        val expected = mapOf(
            "REACTION_SET_INVALID" to Copy.settings.reactions.error.invalid,
            "REACTION_SET_DUPLICATE" to Copy.settings.reactions.error.duplicate,
            "REACTION_SET_LENGTH" to Copy.settings.reactions.error.length,
            "RATE_LIMITED" to Copy.settings.errors.rateLimited,
            "UNAUTHORIZED" to Copy.settings.reactions.error.unauthorized,
        )
        for ((code, sentence) in expected) {
            assertEquals(sentence, ArrivalCopy.reactionSetError(code))
            assertFalse(ArrivalCopy.reactionSetError(code).contains(code), "no raw codes on screen: $code")
        }
        assertEquals(Copy.settings.errors.network, ArrivalCopy.reactionSetError(null))
        assertEquals(Copy.settings.reactions.error.unknown, ArrivalCopy.reactionSetError("BARRED"))
    }

    // Solving: each explanation follows its value.

    @Test
    fun eachExplanationFollowsItsValue_settingsCOPY() {
        assertEquals(Copy.settings.solving.skipFilled.on, ArrivalCopy.settingsSkipFilledExplanation(true))
        assertEquals(Copy.settings.solving.skipFilled.off, ArrivalCopy.settingsSkipFilledExplanation(false))
        assertEquals(Copy.settings.solving.endOfWord.nextClueExplanation, ArrivalCopy.settingsEndOfWordExplanation(nextClue = true))
        assertEquals(Copy.settings.solving.endOfWord.firstBlankExplanation, ArrivalCopy.settingsEndOfWordExplanation(nextClue = false))
        assertEquals(Copy.settings.solving.backspace.on, ArrivalCopy.settingsBackspaceExplanation(on = true))
        assertEquals(Copy.settings.solving.backspace.off, ArrivalCopy.settingsBackspaceExplanation(on = false))
        assertEquals(Copy.settings.solving.board.outline.on, ArrivalCopy.settingsOutlineMarksExplanation(on = true))
        assertEquals(Copy.settings.solving.board.outline.off, ArrivalCopy.settingsOutlineMarksExplanation(on = false))
    }

    @Test
    fun eachPresetReadsItsName_settingsCOPY() {
        assertEquals(Copy.settings.solving.swipe.relaxed, ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.RELAXED))
        assertEquals(Copy.settings.solving.swipe.standard, ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.STANDARD))
        assertEquals(Copy.settings.solving.swipe.precise, ArrivalCopy.settingsSwipePresetName(SwipeSensitivity.PRECISE))
    }

    // Account.

    @Test
    fun deleteFailureReadsOneKeyPerCode_neverClaimsNothingChanged_PROTOCOL12() {
        assertEquals(Copy.settings.errors.network, ArrivalCopy.deleteFailure(null))
        assertEquals(Copy.settings.account.deleteError.unauthorized, ArrivalCopy.deleteFailure("UNAUTHORIZED"))
        assertEquals(Copy.settings.account.deleteError.unknown, ArrivalCopy.deleteFailure("INTERNAL"))
        assertFalse(ArrivalCopy.deleteFailure("INTERNAL").contains("INTERNAL"))
    }

    // House rules over every Settings string Android ships.

    /** Every generated Settings string and plural form, resolved through the runtime. */
    private val everySettingsString: List<String>
        get() {
            val all = mutableListOf<String>()
            for (field in R.string::class.java.fields) {
                if (!field.name.startsWith("settings_")) continue
                val id = field.getInt(null)
                // Placeholders read as markers, so a sweep never trips on an argument.
                all += runCatching { CopyRuntime.string(id) }.getOrElse { CopyRuntime.string(id, "x", "y") }
            }
            for (field in R.plurals::class.java.fields) {
                if (!field.name.startsWith("settings_")) continue
                for (n in listOf(1, 2)) all += CopyRuntime.plural(field.getInt(null), n, n)
            }
            return all
        }

    @Test
    fun theSettingsCopyKeepsTheHouseRules_settingsCOPY() {
        val lines = everySettingsString
        assertTrue(lines.size > 90, "the sweep sees the catalog (${lines.size})")
        for (line in lines) {
            assertFalse(line.contains("—"), "no em dashes: $line")
            assertFalse(line.contains("!"), "no exclamation marks: $line")
            assertFalse(line.contains("..."), "no three-dot progress: $line")
        }
        // "…" appears only on the row that opens a confirmation.
        assertEquals(listOf(Copy.settings.account.delete), lines.filter { it.contains("…") })
    }

    @Test
    fun noRetiredTruthFixStringSurvives_settingsCOPY() {
        val retired = listOf(
            "Your five", "Once the word is full", "turns the page",
            "Nothing changed", "the last one", "stay as they are", "slot", "Slot",
            "Keep my account", "Use the defaults",
        )
        for (line in everySettingsString) {
            for (phrase in retired) assertFalse(line.contains(phrase), "retired copy '$phrase' in: $line")
        }
    }
}
