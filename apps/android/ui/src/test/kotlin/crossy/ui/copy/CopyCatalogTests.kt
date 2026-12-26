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
        assertEquals(
            "In a game, tap or hold the reaction key, bottom left of the keyboard, to send one.",
            Copy.settings.reactions.howToSend,
        )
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

    // The room's shapes (19.3): a plural whose branches hold a string arg; a plural branch with no
    // count in it; a select whose branches hold args.
    @Test
    fun aPluralAmongOtherArgsKeepsEveryPosition_copyCatalog() {
        assertEquals("Cleo hasn't voted", Copy.check.vote.voters.waiting(count = 1, names = "Cleo"))
        assertEquals("Cleo and Dan haven't voted", Copy.check.vote.voters.waiting(count = 2, names = "Cleo and Dan"))
    }

    @Test
    fun aPluralBranchWithoutTheCount_copyCatalog() {
        assertEquals("Checked once", Copy.check.count(count = 1))
        assertEquals("Checked 3 times", Copy.check.count(count = 3))
        assertEquals("1 empty", Copy.check.emptySquares(count = 1))
    }

    // The endgame's shape (18.2): a count that only selects the form and is not printed, with a
    // later arg that is.
    @Test
    fun aPluralThatDoesNotPrintItsCountKeepsTheOtherArg_copyCatalog() {
        assertEquals("The square was right again within 0:08.", Copy.endgame.pick.writtenOver.rightAgain(count = 1, span = "0:08"))
        assertEquals("The squares were right again within 0:08.", Copy.endgame.pick.writtenOver.rightAgain(count = 3, span = "0:08"))
        assertEquals(
            "1 letter was typed in the words through that square before the wrong letter was replaced.",
            Copy.endgame.pick.wrongLetter.passedReplacedPlain(count = 1),
        )
        assertEquals("The wrong letter was erased.", Copy.endgame.pick.wrongLetter.erasedPlain)
    }

    @Test
    fun aSelectWhoseBranchesHoldArgs_copyCatalog() {
        assertEquals("Shared time, 12:58, connected, show room facts", Copy.room.clock.live(connection = "live", time = "12:58"))
        assertEquals("Final time, 12:58", Copy.room.clock.ended(time = "12:58"))
        assertEquals("12A", Copy.solve.clueTag(number = 12, direction = "across"))
        assertEquals(
            "Row 3, column 4, letter HEART, down",
            Copy.solve.grid.cursor(row = 3, column = 4, letter = "HEART", direction = "down"),
        )
    }
}
