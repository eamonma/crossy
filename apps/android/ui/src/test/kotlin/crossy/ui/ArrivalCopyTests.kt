// Pins the copy contract against apps/ios ArrivalCopy.swift: the two lexicon sentences verbatim
// (apps/ios/EXPERIENCE.md §5 makes them a contract; a pin here is how a later edit to
// copy/join.yaml gets noticed), the code-keyed maps' behavior on unknown codes (degrade, never
// render the raw code), and the DENIED finality rule the join screen reads (EXPERIENCE.md §3,
// PROTOCOL.md §12). Which key each code reads is LobbyCopyLogicTests'.

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class ArrivalCopyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun lexiconSentencesAreVerbatim() {
        // Verbatim contract with the lexicon (and the iOS twin, sentence for sentence).
        assertEquals("That code doesn't match any room.", ArrivalCopy.sentence("GAME_NOT_FOUND"))
        assertEquals("The host removed you from this room.", ArrivalCopy.sentence("DENIED"))
    }

    @Test
    fun unknownCodesDegradeAndNeverRenderTheRawCode() {
        val sentence = ArrivalCopy.sentence("SOME_FUTURE_CODE")
        assertEquals(Copy.common.errors.unknown, sentence)
        assertFalse(sentence.contains("SOME_FUTURE_CODE"))
        assertFalse(ArrivalCopy.displayNameError("X_UNKNOWN").contains("X_UNKNOWN"))
        assertFalse(ArrivalCopy.reactionSetError("X_UNKNOWN").contains("X_UNKNOWN"))
        assertFalse(ArrivalCopy.puzzleStartFailure("X_UNKNOWN").contains("X_UNKNOWN"))
        assertFalse(ArrivalCopy.deleteFailure("X_UNKNOWN").contains("X_UNKNOWN"))
    }

    @Test
    fun nullCodeIsNetworkWeatherWithARetryInvitation() {
        assertEquals(Copy.common.errors.network, ArrivalFailure.offline.sentence)
    }

    @Test
    fun deniedIsFinalAndNothingElseIs() {
        assertTrue(ArrivalFailure("DENIED").isFinal)
        assertFalse(ArrivalFailure("GAME_NOT_FOUND").isFinal)
        assertFalse(ArrivalFailure.offline.isFinal)
    }

    @Test
    fun otpLengthMatchesTheServerConfiguredEightDigits() {
        assertEquals(8, ArrivalCopy.emailOTPCodeLength)
    }
}
