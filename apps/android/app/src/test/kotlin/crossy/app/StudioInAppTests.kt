// The Studio in the app: who gets back to the puzzle they left to sign in again, a visit that ends once its last screen has
// gone, and what is sent while an account is being deleted.

package crossy.app

import crossy.api.CrossyApiError
import crossy.protocol.APIErrorEnvelope
import crossy.studio.account.KeptWords
import crossy.studio.account.MemoryAccount
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.StudioFiles
import crossy.studio.ui.StudioDoor
import crossy.studio.ui.StudioPorts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class StudioInAppTests {
    private val words = mutableMapOf<String, String>()

    private fun studio(scope: CoroutineScope): StudioInApp {
        val kept = object : KeptWords {
            override fun read() = words.toMap()
            override fun keep(name: String, word: String?) {
                if (word == null) words -= name else words[name] = word
            }
        }
        val ports = StudioPorts(
            scope, { MemoryAccount { 0 }.port(it) }, { error("nobody publishes") }, { error("nobody goes in") }, { error("no desk") }, StudioFiles({ "" }, { null }), kept,
            { DeskTyping(false, DeskTyping.EndOfWord.NEXT_CLUE, false, DeskTyping.Space.CLEAR_AND_ADVANCE, false) },
        )
        return StudioInApp(StudioDoor(ports) { "me" })
    }

    private fun inStudio(test: suspend StudioInApp.() -> Unit): Unit = runBlocking {
        val scope = CoroutineScope(Dispatchers.Unconfined)
        try {
            studio(scope).test()
        } finally {
            scope.cancel()
        }
    }

    @Test
    fun `whoever signs in again is back at their puzzle, and nobody else is, INV-S10`() = inStudio {
        door.account("me", listOf("studio"), isGuest = false)
        puzzleId = "p"
        waitsFor("me")
        assertEquals(Screen.Studio("p"), comesBack("me"))
        assertNull(comesBack("me"), "once")
        waitsFor("you")
        assertNull(comesBack("me"))
    }

    @Test
    fun `nobody is led to a Studio they no longer have`() = inStudio {
        waitsFor("me")
        door.account("me", listOf("crews"), isGuest = false)
        assertNull(comesBack("me"))
    }

    @Test
    fun `an account being deleted is told to nobody else, and only a request that was never accepted takes that back`() = inStudio {
        fun isMarked() = words.keys.any { it.startsWith("deleting/") }
        fun api(status: Int) = CrossyApiError.Api(status, APIErrorEnvelope("", ""))
        for ((error, stays) in listOf(api(401) to false, api(500) to true, CrossyApiError.Transport(Exception("down")) to true)) {
            words.clear()
            runCatching { whileDeleting("me") { assertEquals(true, isMarked()); throw error } }
            assertEquals(stays, isMarked(), "$error")
        }
    }
}
