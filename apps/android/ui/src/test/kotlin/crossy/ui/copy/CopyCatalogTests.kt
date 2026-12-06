// The generated accessors resolve through the generated string resources (docs/design/
// copy-catalog.md, "Android"): plain, placeholder, plural and select, read on the JVM through
// EnglishCopy, which resolves the R ids against res/values/copy_*.xml the way Resources does.

package crossy.ui.copy

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CopyCatalogTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    @Test
    fun aPlainStringResolves_copyCatalog() {
        assertEquals("Skip filled squares", Copy.settings.solving.skipFilled.title)
    }

    @Test
    fun aPlaceholderIsFilled_copyCatalog() {
        assertEquals("Replace 🔥", Copy.settings.reactions.replaceHeading(emoji = "🔥"))
        assertEquals("Reaction 1, 🔥", Copy.settings.reactions.position(position = 1, emoji = "🔥"))
        assertEquals("Crossy 1.0 (12)", Copy.settings.root.version(version = "1.0", build = "12"))
    }

    @Test
    fun aPluralPicksItsCategory_copyCatalog() {
        assertEquals("Use 1 character or fewer.", Copy.common.displayName.error.tooLong(max = 1))
        assertEquals("Use 2 characters or fewer.", Copy.common.displayName.error.tooLong(max = 2))
        assertEquals("Use 40 characters or fewer.", Copy.common.displayName.error.tooLong(max = 40))
    }

    @Test
    fun aSelectPicksItsCaseAndFallsBackToOther_copyCatalog() {
        assertEquals("Signed in with Apple", Copy.settings.account.signedIn(provider = "apple"))
        assertEquals("Signed in with email", Copy.settings.account.signedIn(provider = "email"))
        assertEquals("Signed in", Copy.settings.account.signedIn(provider = "unknown"))
        assertEquals("Email", Copy.settings.root.provider(provider = "email"))
        assertEquals("", Copy.settings.root.provider(provider = "unknown"))
    }

    @Test
    fun androidReadsItsOverrideAndItsOwnKeys_copyCatalog() {
        assertEquals("Tap or hold the reaction button in a game to send one.", Copy.settings.reactions.howToSend)
        assertEquals("These settings apply to this device only.", Copy.settings.solving.footer)
        assertEquals("Couldn't load Settings.", Copy.settings.loadError.message)
        assertEquals("Delete account…", Copy.settings.account.delete)
        assertEquals(
            "Your square and word are outlined in your color, friends' cursors in theirs.",
            Copy.settings.solving.board.outline.on,
        )
    }

    @Test
    fun eachSurfaceReadsItsOwnResourceFile_copyCatalog() {
        assertEquals("We sent a code to ada@example.com.", Copy.arrival.code.hint(email = "ada@example.com"))
        assertEquals("Continue with Apple", Copy.arrival.welcome.continueWith(provider = "apple"))
        assertEquals("Resend code in 45s", Copy.arrival.code.resendIn(seconds = 45))
        assertEquals("Signing in…", Copy.arrival.signingIn)
        assertEquals("Rooms", Copy.shell.nav.rooms)
        assertEquals("Sign out", Copy.common.signOut)
    }
}
