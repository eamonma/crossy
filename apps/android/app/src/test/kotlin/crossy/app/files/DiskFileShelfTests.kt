// The files that are not the server's yet, on disk.

package crossy.app.files

import crossy.ui.files.KeptPuzzleFile
import crossy.ui.files.PuzzleFile
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class DiskFileShelfTests {
    @TempDir
    lateinit var folder: File

    private fun kept(id: String, at: Long, owner: String? = null) = KeptPuzzleFile(id, PuzzleFile("$id.puz", byteArrayOf(0, -1, 7)), owner, at)

    @Test
    fun `the shelf has what was left on it, as it was opened, and nothing else`() = runBlocking {
        val place = File(folder, "shelf")
        assertEquals(emptyList<KeptPuzzleFile>(), DiskFileShelf(place).all())
        val shelf = DiskFileShelf(place)
        for (one in listOf(kept("c", at = 3), kept("a", at = 1), kept("b", at = 2, owner = "ana"))) shelf.keep(one)
        shelf.drop("a")
        File(place, "odd").writeText("no file of ours")
        // The phone went off while this one was being written.
        File(place, "c").copyTo(File(place, "d.part"))

        val left = DiskFileShelf(place).all()
        assertEquals(listOf("b" to "ana", "c" to null), left.map { it.id to it.owner })
        assertEquals("b.puz", left[0].file.name)
        assertArrayEquals(byteArrayOf(0, -1, 7), left[0].file.bytes)
    }
}
