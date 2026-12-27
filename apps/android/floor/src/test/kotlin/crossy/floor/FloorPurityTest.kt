package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The floor is pure: no IO, clock, chance, UI or networking. Its build file declares no main dependency, and no
// source of it imports anything but Kotlin's own sums.
class FloorPurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun mainDependsOnNothing() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(emptyList<String>(), block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") })
    }

    @Test
    fun noSourceImportsAnythingButSums() {
        val sources = File(module, "src/main/kotlin/crossy/floor").listFiles { f -> f.extension == "kt" }.orEmpty()
        assertTrue(sources.size > 10, "no sources found")
        for (file in sources) {
            val text = file.readText()
            for (line in text.lines().filter { it.startsWith("import ") }) {
                assertTrue(line.startsWith("import kotlin.math."), "${file.name}: $line")
            }
            for (word in listOf("java.", "System.", "Random")) assertTrue(word !in text, "${file.name}: $word")
        }
    }
}
