package crossy.boards

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// A board is told the time and draws nothing, so every platform that runs the same vectors has the same one.
class BoardsPurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun mainDependsOnTheReaderOfJsonAlone() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        val main = block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") }
        assertEquals(listOf("api(libs.kotlinx.serialization.json)"), main)
    }

    @Test
    fun theSourcesAskForNoTimeAndNoChance() {
        val allowed = listOf("import kotlin.math.", "import kotlinx.serialization.json.", "import java.math.BigDecimal")
        val sources = File(module, "src/main").walk().filter { it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty(), "no sources found")
        for (file in sources) for (line in file.readLines()) {
            if (line.startsWith("import ")) assertTrue(allowed.any(line::startsWith), "${file.name}: $line")
            for (word in listOf("currentTimeMillis", "nanoTime", "Random")) assertFalse(word in line, "${file.name}: $line")
        }
    }
}
