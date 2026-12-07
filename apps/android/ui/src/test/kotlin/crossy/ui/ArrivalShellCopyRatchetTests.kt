// The arrival and shell ratchet (docs/design/copy-catalog.md §9): their wording lives in
// copy/arrival.yaml and copy/shell.yaml, so a user-facing literal in their sources is a regression.
// The scan and what it misses are CopyRatchet's. Two sources are held whole (sign-in and the name
// prompt). CrossyApp.kt also carries copy left for later (join, create, rooms, the room), so only
// its arrival and shell functions are held, by name. RoomsListScreen and PuzzlesScreen are not
// scanned: their titles read Copy.shell.nav, but the rest of each screen is the rooms and puzzles
// surface, cataloged later.

package crossy.ui

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ArrivalShellCopyRatchetTests {
    private val wholeFiles = listOf("SignInScreen.kt", "DisplayNameOnboardingScreen.kt")

    /** CrossyApp.kt's arrival and shell functions: the sign-in host and its errors, the profile load
     *  gate, the name prompt's host, and the tab bar. */
    private val appFunctions = listOf("SignInHost", "ArrivalHost", "OnboardingHost", "SignedInShell", "ShellTabItem")

    /** Compose debug labels name an animation for tooling; nobody reads or hears them. */
    private val animationLabels = setOf("tab")

    private fun scanned(): List<Pair<String, String>> {
        val app = File(CopyRatchet.appSources, "CrossyApp.kt").readText()
        return wholeFiles.map { it to File(CopyRatchet.uiSources, it).readText() } +
            appFunctions.map { "CrossyApp.kt $it" to CopyRatchet.functionIn(app, it) }
    }

    @Test
    fun noArrivalOrShellSourceRendersAStringLiteral_copyCatalog() {
        val found = scanned().flatMap { (where, source) ->
            CopyRatchet.literalsIn(source, animationLabels).map { "$where: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "user-facing literals belong in copy/arrival.yaml or copy/shell.yaml")
    }

    /** ArrivalCopy keeps the code-keyed sentences left for later and the Settings maps. A wording
     *  constant read from here would dodge the literal scan, so these sources read none of it. */
    @Test
    fun arrivalAndShellReadNoArrivalCopyWording_copyCatalog() {
        val used = scanned().flatMap { (_, source) -> CopyRatchet.arrivalCopyMembersIn(source) }.toSet()
        assertEquals(emptySet<String>(), used, "arrival and shell wording reads Copy.arrival, Copy.shell, Copy.common")
    }
}
