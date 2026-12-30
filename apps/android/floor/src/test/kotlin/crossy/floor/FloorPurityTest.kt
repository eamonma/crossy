package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The floor is pure: no IO, clock, chance, UI or networking. No source of it imports anything but Kotlin's own sums, but
// for air hockey, whose numbers are a file every platform reads and whose match is written down. That is its one
// dependency.
class FloorPurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun mainDependsOnWhatReadsAFile_andOnNothingElse() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(listOf("implementation(libs.kotlinx.serialization.json)"), block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") })
    }

    @Test
    fun noSourceImportsAnythingButSums() {
        val sources = File(module, "src/main/kotlin/crossy/floor").listFiles { f -> f.extension == "kt" }.orEmpty()
        assertTrue(sources.size > 10, "no sources found")
        for (file in sources) {
            val text = file.readText()
            for (line in text.lines().filter { it.startsWith("import ") }) {
                val isFine = line.startsWith("import kotlin.math.") || file.name.startsWith("Hockey") && line.startsWith("import kotlinx.serialization.")
                assertTrue(isFine, "${file.name}: $line")
            }
            // Only the numbers are read, from the module itself.
            val own = if (file.name == "HockeyNumbers.kt") text.replace("::class.java.getResourceAsStream", "") else text
            for (word in listOf("java.", "System.", "Random")) assertTrue(word !in own, "${file.name}: $word")
        }
    }
}
