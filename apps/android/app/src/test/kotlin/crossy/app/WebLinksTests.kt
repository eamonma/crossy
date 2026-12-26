// Which https links the installed app is offered (AndroidManifest.xml), and what becomes of one the app
// cannot read: the browser has the link, once.

package crossy.app

import android.app.Application
import android.content.Intent
import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29, 35], application = Application::class)
class WebLinksTests {
    private val context = RuntimeEnvironment.getApplication()
    private val token = "mM3nq0aVt8Lx2cYb7RkQzA"

    private fun tapped(url: String) = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)

    private fun isOffered(url: String): Boolean =
        context.packageManager.queryIntentActivities(tapped(url).setPackage(context.packageName), 0).isNotEmpty()

    // MARK: The links the app is offered

    @Test
    fun anInvite_aSignInLink_aCrewsLinkAndAWaitingRoomsAreTheApps() {
        for (url in listOf(
            "https://crossy.ing/AB23CD45", "https://crossy.ing/ab23cd45", "https://crossy.ing/AB23CD45/",
            "https://crossy.party/game/2b0c?code=AB23CD45", "https://crossy.party/g/AB23CD45",
            "https://crossy.party/auth/confirm?token_hash=abc&type=email",
            "https://crossy.party/crew/$token", "https://crossy.party/slop/$token",
        )) {
            assertTrue(url, isOffered(url))
            assertNotNull(url, DeepLinkRouter.route(url))
        }
    }

    @Test
    fun everyOtherPageStaysInTheBrowser() {
        for (url in listOf(
            // A TV's code, on both hosts: the page behind it says what to do.
            "https://crossy.ing/tv/ABC234", "https://crossy.party/tv/ABC234", "https://crossy.ing/tv",
            // A finished puzzle's page, and the hosts' own.
            "https://crossy.ing/s/$token", "https://crossy.ing/", "https://crossy.ing/robots.txt",
            "https://crossy.party/", "https://crossy.party/privacy", "https://crossy.party/games", "https://crossy.party/crews",
            "https://crossy.party/auth/callback", "https://studio.crossy.party/game/2b0c",
            // Never over http, which nothing vouches for.
            "http://crossy.ing/AB23CD45", "http://crossy.party/g/AB23CD45",
        )) assertFalse(url, isOffered(url))
    }

    // MARK: A link the app cannot read

    @Test
    fun aLinkOfOursThatNamesNothingIsTheBrowsers() {
        for (url in listOf(
            "https://crossy.party/game/2b0c", "https://crossy.party/g/short", "https://crossy.ing/OOOOOOOO",
            "https://crossy.party/crew/short", "https://crossy.party/slop/$token/more", "https://crossy.party/auth/confirm",
        )) assertTrue(url, WebLinks.isUnreadable(url))
        for (url in listOf(
            "https://crossy.ing/AB23CD45", "https://crossy.party/crew/$token",
            // The app's own scheme has no page to show, and a page of somebody else's is not ours to open.
            "crossy://crew/short", "https://example.com/crew/short", "not a url",
        )) assertFalse(url, WebLinks.isUnreadable(url))
    }

    @Test
    fun theSameLinkComingStraightBackIsNotSentAgain() {
        var now = 0L
        val handBack = HandBack { now }
        assertTrue(handBack.mayOpen("https://crossy.party/g/short"))
        now = 2_000
        assertFalse("the browser gave the link back", handBack.mayOpen("https://crossy.party/g/short"))
        assertTrue("another link is another tap", handBack.mayOpen("https://crossy.party/g/other"))
        now = 60_000
        assertTrue("a minute later somebody tapped the link again", handBack.mayOpen("https://crossy.party/g/short"))
    }

    @Test
    fun anUnreadableLinkOpensInABrowser_neverInThisApp() {
        val url = "https://crossy.party/game/2b0c"
        Robolectric.buildActivity(MainActivity::class.java, tapped(url)).setup().use { controller ->
            val sent = shadowOf(controller.get()).nextStartedActivity
            assertEquals(Intent.ACTION_VIEW, sent.action)
            assertEquals(url, sent.dataString)
            // Whoever answers must open any page at all, which a browser does and the app's own filters do not.
            val asked = sent.selector!!
            assertEquals("https:", asked.dataString)
            assertTrue(context.packageManager.queryIntentActivities(Intent(asked).setPackage(context.packageName), 0).isEmpty())
            // Nothing of the app is left behind the browser.
            assertTrue(controller.get().isFinishing)
        }
    }

    @Test
    fun aLinkTheAppReadsStaysInTheApp() {
        Robolectric.buildActivity(MainActivity::class.java, tapped("https://crossy.ing/AB23CD45")).setup().use { controller ->
            assertNull(shadowOf(controller.get()).nextStartedActivity)
            assertFalse(controller.get().isFinishing)
        }
    }
}
