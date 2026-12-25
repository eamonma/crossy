package crossy.slop

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The rules of Slop are pure: no IO, clock, randomness, UI or networking. Two halves: the build file's main
// dependencies are :protocol alone, and no source imports anything but the wire's types, and the one
// normalizer the words need.
class SlopPurityTest {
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
        val sources = File(module, "src/main/kotlin/crossy/slop").listFiles { f -> f.extension == "kt" }.orEmpty()
        assertTrue(sources.isNotEmpty(), "no sources found")
        for (file in sources) {
            for (line in file.readLines().filter { it.startsWith("import ") }) {
                assertTrue(line.startsWith("import crossy.protocol.") || line == "import java.text.Normalizer", "${file.name}: $line")
            }
        }
    }
}
