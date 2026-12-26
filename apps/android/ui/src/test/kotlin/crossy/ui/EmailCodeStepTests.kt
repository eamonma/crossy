// The email code's step when something fails: a resend that did not go out says so and is offered again at
// once, and a sign-in that failed elsewhere (an email link) is said on whichever step is showing.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class EmailCodeStepTests {
    @get:Rule val compose = createEmptyComposeRule()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private var step by mutableStateOf(EmailOtpStep.Code("ada@example.com", null))

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun show(sends: Boolean) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            activity.setContent {
                CrossyTheme(GridGround(Theme.studio, isDark = false)) {
                    Column {
                        CodeEntry(
                            step = step, isBusy = false, onVerify = {},
                            onResend = { step = step.resent(sends) }, onUseDifferentEmail = {},
                        )
                    }
                }
            }
        }
        compose.mainClock.advanceTimeBy(46_000)
        compose.onNodeWithText(Copy.arrival.code.resend).assertIsEnabled().performClick()
        // The clock is held, so the press's own change is let through before the next frames.
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(100)
        compose.waitForIdle()
    }

    @Test
    fun aResendThatFailedSaysSoAndIsOfferedAgainAtOnce_ID5() {
        compose.mainClock.autoAdvance = false
        show(sends = false)
        compose.onNodeWithText(Copy.arrival.email.error.sendFailed).assertExists()
        compose.onNodeWithText(Copy.arrival.code.resend).assertIsEnabled()
    }

    @Test
    fun aResendThatWentOutCountsDownAgain() {
        compose.mainClock.autoAdvance = false
        step = step.copy(error = Copy.arrival.email.error.sendFailed)
        show(sends = true)
        compose.onNodeWithText(Copy.arrival.code.resendIn(seconds = 45)).assertExists()
        assertNull(step.error)
    }

    @Test
    fun aRefusedSignInIsSaidOnTheStepThatIsShowing_ID5() {
        val said = Copy.arrival.welcome.signInFailed
        assertEquals(EmailOtpStep.Email(said), EmailOtpStep.Email(null).saying(said))
        assertEquals(step.copy(error = said), step.saying(said))
        assertEquals("the ways in have their own line", EmailOtpStep.Closed, EmailOtpStep.Closed.saying(said))
    }
}
