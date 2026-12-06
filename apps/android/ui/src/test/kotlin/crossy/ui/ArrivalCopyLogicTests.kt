// The arrival copy logic: which catalog key each provider and each in-flight state reads
// (copy/arrival.yaml, docs/design/copy-catalog.md). The wording is the catalog's, held to it by
// `pnpm copy:check`; these tests pin the mapping, never the English, so they compare against the
// accessors.

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class ArrivalCopyLogicTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun theSignInProvidersSpeakTheAccountProviderCodes_copyCatalog() {
        assertEquals(AccountProvider.APPLE.code, SignInProvider.APPLE.code)
        assertEquals(AccountProvider.DISCORD.code, SignInProvider.DISCORD.code)
        assertEquals(AccountProvider.HISBAAN.code, SignInProvider.HISBAAN.code)
    }

    @Test
    fun eachProviderButtonReadsItsOwnCaseOfTheSelect_copyCatalog() {
        val fallback = Copy.arrival.welcome.continueWith(provider = "")
        for (provider in SignInProvider.entries) {
            assertEquals(Copy.arrival.welcome.continueWith(provider = provider.code), signInProviderLabel(provider))
            assertNotEquals(fallback, signInProviderLabel(provider), "$provider has its own case")
        }
        assertEquals(Copy.arrival.welcome.continueWith(provider = AccountProvider.EMAIL.code), continueWithEmailLabel())
        assertNotEquals(fallback, continueWithEmailLabel(), "email has its own case")
    }

    @Test
    fun onlyTheTappedProviderReadsSigningIn_copyCatalog() {
        for (busy in SignInProvider.entries + null) {
            for (provider in SignInProvider.entries) {
                val expected = if (provider == busy) Copy.arrival.signingIn else signInProviderLabel(provider)
                assertEquals(expected, providerButtonLabel(provider, busy), "$provider while $busy is out")
            }
        }
    }

    @Test
    fun theEmailStepsReadTheirProgressLabelsInFlight_copyCatalog() {
        assertEquals(Copy.arrival.email.send, sendCodeLabel(isBusy = false))
        assertEquals(Copy.arrival.email.sending, sendCodeLabel(isBusy = true))
        assertEquals(Copy.arrival.code.verify, verifyCodeLabel(isBusy = false))
        assertEquals(Copy.arrival.code.verifying, verifyCodeLabel(isBusy = true))
    }

    @Test
    fun resendCountsDownThenOffersTheResend_copyCatalog() {
        assertEquals(Copy.arrival.code.resendIn(seconds = 45), resendCodeLabel(secondsLeft = 45))
        assertEquals(Copy.arrival.code.resendIn(seconds = 1), resendCodeLabel(secondsLeft = 1))
        assertEquals(Copy.arrival.code.resend, resendCodeLabel(secondsLeft = 0))
    }

    @Test
    fun theNamePromptsContinueReadsSavingInFlight_copyCatalog() {
        assertEquals(Copy.arrival.name.submit, onboardingSubmitLabel(isSaving = false))
        assertEquals(Copy.arrival.name.saving, onboardingSubmitLabel(isSaving = true))
    }
}
