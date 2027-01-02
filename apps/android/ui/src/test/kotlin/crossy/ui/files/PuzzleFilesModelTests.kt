// Files on their way into somebody's puzzles: one bad one never stops the others, and none is lost to a sign-in, a
// network or a closed app. Twin of iOS PuzzleFilesModelTests.

package crossy.ui.files

import crossy.protocol.APIErrorCode
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.files.PuzzleFilesModel.Adding
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PuzzleFilesModelTests {
    /** The server. It answers each file by what is in it, and waits where a test holds it. */
    private class Server : PuzzleFilesPort {
        val sent = mutableListOf<String>()
        val refusals = HashMap<String, FileRefusal>()
        var gate: CompletableDeferred<Unit>? = null

        override suspend fun add(body: ByteArray): FileAnswer {
            val file = body.decodeToString()
            sent += file
            gate?.await()
            return refusals[file]?.let(FileAnswer::Refused) ?: addedPuzzle("puzzle $file")
        }
    }

    private class Shelf : FileShelf {
        val kept = LinkedHashMap<String, KeptPuzzleFile>()
        val left: List<String> get() = kept.values.map { it.file.name }
        override fun all() = kept.values.toList()
        override suspend fun keep(kept: KeptPuzzleFile) = this.kept.set(kept.id, kept)
        override suspend fun drop(id: String) {
            kept -= id
        }
    }

    private val server = Server()
    private val shelf = Shelf()
    private val settled = mutableListOf<FileNews>()

    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun TestScope.model(userId: String? = "ana"): PuzzleFilesModel {
        val model = PuzzleFilesModel(server, shelf, backgroundScope, now = { testScheduler.currentTime }, packing = StandardTestDispatcher(testScheduler))
        model.onSettled = { settled += it }
        model.account(userId)
        return model
    }

    /** A file whose text is an array with its name in it, so that it is sent as it is. */
    private fun file(name: String) = PuzzleFile(name, "[$name]".toByteArray())
    private fun lent(vararg names: String) = names.map { name -> LentFile { FileRead.Whole(file(name)) } }
    private val tooBig = LentFile { FileRead.Failed("big.puz", FileRefusal.Server(APIErrorCode.FILE_TOO_BIG)) }

    /** One that is not on the phone yet. */
    private class Far(val name: String) : LentFile {
        val comes = CompletableDeferred<FileRead>()
        override suspend fun read() = comes.await()
    }

    private fun TestScope.openAndWait(model: PuzzleFilesModel, lent: List<LentFile>) {
        model.open(lent)
        runCurrent()
    }

    @Test
    fun `one file is added, is not spoken of, and is not kept`() = runTest {
        val model = model()
        openAndWait(model, lent("a"))
        assertEquals(listOf("puzzle [a]"), settled.single().puzzleIds)
        assertNull(model.news)
        assertNull(model.adding)
        assertEquals(emptyList<String>(), shelf.left)
    }

    @Test
    fun `one bad file never stops the others`() = runTest {
        server.refusals["[b]"] = FileRefusal.Server(APIErrorCode.DIAGRAMLESS)
        val model = model()
        openAndWait(model, listOf(tooBig) + lent("b", "c"))
        assertEquals(listOf("puzzle [c]"), settled.single().puzzleIds)
        assertEquals(listOf("big.puz", "b"), model.news?.lines?.map { it.file })
        assertEquals(false, model.news?.canTryAgain)
        model.close()
        runCurrent()
        assertNull(model.news)
        assertEquals(emptyList<String>(), shelf.left)
    }

    @Test
    fun `a file that has to be fetched holds up none of the others`() = runTest {
        val far = Far("far")
        val model = model()
        openAndWait(model, listOf(far) + lent("b"))
        assertEquals(Adding(number = 2, count = 2), model.adding)
        assertTrue(settled.isEmpty())
        far.comes.complete(FileRead.Whole(file("far")))
        runCurrent()
        assertEquals(listOf("puzzle [far]", "puzzle [b]"), settled.single().puzzleIds, "in the order they were opened")
    }

    @Test
    fun `files opened one by one are one lot`() = runTest {
        server.gate = CompletableDeferred()
        val model = model()
        openAndWait(model, lent("a"))
        openAndWait(model, lent("b"))
        assertEquals(Adding(number = 1, count = 2), model.adding)
        server.gate?.complete(Unit)
        runCurrent()
        assertEquals(2, settled.single().puzzleIds.size)
    }

    // MARK: Stopping

    @Test
    fun `stopped, what was added stays and the rest is let go`() = runTest {
        val far = Far("far")
        val model = model()
        openAndWait(model, lent("a") + far)
        model.stop()
        runCurrent()
        assertEquals(listOf("puzzle [a]"), settled.single().puzzleIds)
        assertNull(model.adding)
        far.comes.complete(FileRead.Whole(file("far")))
        runCurrent()
        assertEquals(listOf("[a]"), server.sent)
        assertEquals(emptyList<String>(), shelf.left)
    }

    @Test
    fun `stopped with nothing added, it says nothing`() = runTest {
        server.gate = CompletableDeferred()
        val model = model()
        openAndWait(model, lent("a"))
        model.stop()
        runCurrent()
        assertNull(model.adding)
        assertTrue(settled.isEmpty())
        server.gate = null
        openAndWait(model, lent("b"))
        assertEquals(listOf("puzzle [b]"), settled.single().puzzleIds)
    }

    // MARK: The network

    @Test
    fun `a file the network failed is kept, and is sent again`() = runTest {
        server.refusals["[a]"] = FileRefusal.Offline
        val model = model()
        openAndWait(model, lent("a"))
        assertEquals(listOf(Copy.common.errors.network), model.news?.lines?.map { it.says })
        assertEquals(true, model.news?.canTryAgain)
        assertEquals(listOf("a"), shelf.left)

        server.refusals.clear()
        model.tryAgain()
        assertNotNull(model.adding)
        runCurrent()
        assertEquals(listOf("puzzle [a]"), settled[1].puzzleIds)
        assertEquals(emptyList<String>(), shelf.left)
    }

    @Test
    fun `closing what was said lets go of what the network failed`() = runTest {
        server.refusals["[a]"] = FileRefusal.Offline
        val model = model()
        openAndWait(model, lent("a"))
        model.close()
        runCurrent()
        assertEquals(emptyList<String>(), shelf.left)
    }

    @Test
    fun `an app closed halfway sends the file when it is opened again`() = runTest {
        server.gate = CompletableDeferred()
        openAndWait(model(), lent("a"))
        assertEquals(listOf("a"), shelf.left)

        server.gate = null
        val reopened = model()
        assertEquals(Adding(number = 1, count = 1), reopened.adding)
        runCurrent()
        assertEquals(listOf("puzzle [a]"), settled.single().puzzleIds)
    }

    // MARK: Signing in

    @Test
    fun `signed out, a file waits for the sign-in, and through a closed app too`() = runTest {
        openAndWait(model(userId = null), lent("a"))
        assertEquals(listOf("a"), shelf.left)
        val reopened = model(userId = null)
        assertEquals(listOf("a"), reopened.waiting)
        assertNull(reopened.adding)
        assertEquals(emptyList<String>(), server.sent)

        reopened.account("ana")
        assertEquals(emptyList<String>(), reopened.waiting)
        runCurrent()
        assertEquals(listOf("puzzle [a]"), settled.single().puzzleIds)
    }

    @Test
    fun `a sign-in that ends under a file keeps it`() = runTest {
        server.refusals["[a]"] = FileRefusal.Server(APIErrorCode.UNAUTHORIZED)
        val model = model()
        openAndWait(model, lent("a"))
        model.account(null)
        assertEquals(listOf("a"), model.waiting)
        server.refusals.clear()
        model.account("ana")
        runCurrent()
        assertEquals(listOf("puzzle [a]"), settled[1].puzzleIds)
    }

    @Test
    fun `one person's file never goes into another's puzzles, even one still on its way to the phone as they signed out`() = runTest {
        server.refusals["[a]"] = FileRefusal.Offline
        val far = Far("far")
        val model = model("ana")
        openAndWait(model, lent("a") + far)
        model.account(null)
        far.comes.complete(FileRead.Whole(file("far")))
        runCurrent()
        assertEquals(listOf("a", "far"), shelf.left)
        model.account("ben")
        runCurrent()
        assertEquals(emptyList<String>(), shelf.left)
        assertEquals(listOf("[a]"), server.sent, "once, for ana")
    }

    @Test
    fun `what was said to one person is not there for the next`() = runTest {
        server.refusals["[a]"] = FileRefusal.Server(APIErrorCode.DIAGRAMLESS)
        val model = model()
        openAndWait(model, lent("a"))
        assertNotNull(model.news)
        model.account(null)
        assertNull(model.news)
    }
}
