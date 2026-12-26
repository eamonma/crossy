// Which screen is open lives in the activity's composition, and a room's socket with it. Turning the phone,
// or the phone going dark, must not make a new activity: that would drop the room and open Rooms.

package crossy.app

import android.app.Application
import android.content.res.Configuration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, qualifiers = "w411dp-h860dp-port-notnight-mdpi")
class MainActivityTests {
    private fun change(what: String, edit: Configuration.() -> Unit) {
        Robolectric.buildActivity(MainActivity::class.java).setup().use { controller ->
            val open = controller.get()
            val next = Configuration(open.resources.configuration).apply(edit)
            controller.configurationChange(next)
            assertSame("$what keeps the screen that was open", open, controller.get())
            assertFalse(open.isDestroyed)
            assertEquals(next.uiMode, open.resources.configuration.uiMode)
        }
    }

    @Test
    fun turningThePhoneKeepsTheScreenThatWasOpen() = change("turning the phone") {
        orientation = Configuration.ORIENTATION_LANDSCAPE
        screenWidthDp = 860
        screenHeightDp = 411
    }

    @Test
    fun thePhoneGoingDarkKeepsTheScreenThatWasOpen() = change("a dark phone") {
        uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_YES
    }

    @Test
    fun largerTextKeepsTheScreenThatWasOpen() = change("larger text") { fontScale = 1.5f }
}
