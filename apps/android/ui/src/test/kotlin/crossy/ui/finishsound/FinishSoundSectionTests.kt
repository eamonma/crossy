// The switch on the Settings root, and the files that are in the app. Robolectric drives Compose on the JVM.

package crossy.ui.finishsound

import android.content.ComponentName
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.finishsound.FinishNotes
import crossy.finishsound.FinishPiece
import crossy.ui.SettingsGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.currentGround
import java.io.File
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FinishSoundSectionTests {
    @get:Rule val compose = createEmptyComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val speaker = ToldPlayer()

    @Before
    fun setUp() {
        EnglishCopy.install()
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun isKeptOn() = FinishSoundPreference.isOn(FinishSoundPreference.of(context))

    @Test
    fun aPhoneThatNeverTouchedTheSwitchHasItOn_andTurningItOnPlaysThePieceOnceSoftly() {
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { FinishSoundSection(SettingsGround(currentGround()), speaker) }
        }
        val switch = compose.onNode(hasText(Copy.settings.sound.finish.title))
        switch.assertIsOn()
        assertTrue(isKeptOn())
        switch.performClick()
        switch.assertIsOff()
        assertFalse(isKeptOn())
        assertEquals(listOf("stop"), speaker.told)
        switch.performClick()
        switch.assertIsOn()
        assertEquals(listOf("stop", "play"), speaker.told)
        assertEquals(0.4f, speaker.loud)
    }

    @Test
    fun everyFileOfThePieceIsInTheApp_andIsThePackagesOwn() {
        val own = File(System.getProperty("user.dir"), "../../../packages/finish-sound/sounds")
        val names = listOf(FinishPiece.CHORDS) + FinishNotes.all.map(FinishPiece::file)
        assertEquals(names.sorted(), own.list().orEmpty().filter { !it.startsWith(".") }.sorted())
        for (name in names) assertArrayEquals(File(own, name).readBytes(), context.assets.open(name).use { it.readBytes() })
    }
}
