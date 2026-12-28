package crossy.ui.floor

import crossy.ui.CopyRatchet
import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The floor's ratchet (docs/design/copy-catalog.md section 9): its words are copy/crews.yaml's. The read-out is a debug
// build's alone.
class FloorCopyRatchetTests {
    /** What the phone's log and a debug build's read-out say of the graphics chip. */
    private val logged = setOf("vertex", "fragment", "the chip was taken away", "again, from nothing")

    @Test
    fun noFloorSourceRendersAStringLiteral_copyCatalog() {
        val files = File(CopyRatchet.uiSources, "floor").listFiles { f -> f.extension == "kt" }.orEmpty().filter { it.name !in setOf("FloorReadout.kt", "FloorShaders.kt") }
        assertTrue(files.size > 15)
        val found = files.flatMap { file -> CopyRatchet.literalsIn(file.readText(), logged).map { "${file.name}: \"$it\"" } }
        assertEquals(emptyList<String>(), found, "user-facing literals belong in copy/crews.yaml")
    }
}
