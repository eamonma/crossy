package crossy.showsound

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Plain arithmetic, so that every phone has the same sounds. */
class ShowSoundPurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun `it depends on the stage, and on nothing else`() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(listOf("api(project(\":stage\"))"), block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") })
    }

    @Test
    fun `no source of it imports anything but sums and threads`() {
        val sources = File(module, "src/main").walk().filter { it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty())
        for (file in sources) {
            val text = file.readText()
            for (line in text.lines().filter { it.startsWith("import ") }) {
                val isFine = listOf("import kotlin.math.", "import crossy.stage.", "import java.util.stream.").any(line::startsWith)
                assertTrue(isFine, "${file.name}: $line")
            }
            for (word in listOf("System.", "android.")) assertTrue(word !in text, "${file.name}: $word")
        }
    }
}
