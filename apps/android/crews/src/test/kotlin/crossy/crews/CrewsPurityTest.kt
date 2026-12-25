package crossy.crews

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The rules of crews are pure: no IO, clock, randomness, UI or networking. Two halves: the build file's
// main dependencies are :protocol alone, and no source imports anything but the wire's types.
class CrewsPurityTest {
    private val module = File(System.getProperty("user.dir"))

    @Test
    fun mainDependsOnTheWireAlone() {
        val text = File(module, "build.gradle.kts").readText()
        val block = text.substringAfter("dependencies {").substringBefore("\n}")
        val main = block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") }
        assertEquals(listOf("""api(project(":protocol"))"""), main)
    }

    @Test
    fun noRuleImportsAnythingButTheWire() {
        val sources = File(module, "src/main/kotlin/crossy/crews").listFiles { f -> f.extension == "kt" }.orEmpty()
        assertTrue(sources.isNotEmpty(), "no sources found")
        for (file in sources) {
            for (line in file.readLines().filter { it.startsWith("import ") }) {
                assertTrue(line.startsWith("import crossy.protocol."), "${file.name}: $line")
            }
        }
    }
}
