package crossy.stage

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** It is told the time and draws nothing, so every platform that runs the same vectors has the same board. */
class StagePurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun `it depends on what reads a show, and on nothing else`() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(
            listOf("api(libs.kotlinx.serialization.json)"),
            block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") },
        )
    }

    @Test
    fun `no source of it asks for the time or for chance, and only what reads and writes a show knows JSON`() {
        val sources = File(module, "src/main").walk().filter { it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty())
        for (file in sources) {
            val text = file.readText()
            for (line in text.lines().filter { it.startsWith("import ") }) {
                val isFine = line.startsWith("import kotlin.math.") || line == "import java.math.BigDecimal" ||
                    file.name in listOf("Reading.kt", "Written.kt") && line.startsWith("import kotlinx.serialization.json.")
                assertTrue(isFine, "${file.name}: $line")
            }
            for (word in listOf("Random", "System.", "android.")) assertTrue(word !in text, "${file.name}: $word")
        }
    }
}
