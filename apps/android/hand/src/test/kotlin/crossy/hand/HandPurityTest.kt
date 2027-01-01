package crossy.hand

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// Pure by having nothing to reach for: no dependency but the tests' own, and no import but the square root.
class HandPurityTest {
    @Test
    fun mainDependencySurfaceStaysEmpty() {
        val buildFile = File(System.getProperty("user.dir"), "build.gradle.kts")
        assertTrue(buildFile.isFile, "hand/build.gradle.kts not found at ${buildFile.path}")
        val text = buildFile.readText()
        val start = text.indexOf("dependencies {")
        assertTrue(start != -1, "hand/build.gradle.kts has no dependencies { } block")
        val block = text.substring(start, text.indexOf('}', start))

        val configurations = Regex("""(?m)^\s*([A-Za-z][A-Za-z0-9]*)\s*\(""")
            .findAll(block)
            .map { it.groupValues[1] }
            .toList()
        assertTrue(configurations.isNotEmpty(), "expected the vector reader's test dependencies in the block")
        val main = configurations.filterNot { it.startsWith("test") }
        assertTrue(main.isEmpty()) { ":hand main source must import nothing, but it declares $main" }
    }

    @Test
    fun theSourcesImportNothingButTheSquareRoot() {
        val sources = File(System.getProperty("user.dir"), "src/main").walk().filter { it.extension == "kt" }.toList()
        assertEquals(4, sources.size)
        val imports = sources.flatMap { it.readLines() }.filter { it.startsWith("import ") }.distinct()
        assertEquals(listOf("import kotlin.math.sqrt"), imports)
    }
}
