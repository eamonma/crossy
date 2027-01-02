package crossy.studio

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/** No IO, clock, chance or identity (INV-9's rule, kept here too): ids and times arrive as data. */
class StudioPurityTest {
    @Test
    fun theModuleDependsOnTheEngineAndAJsonReaderAlone_INV9() {
        val declared = Regex("^ {4}(implementation|api|compileOnly|runtimeOnly)\\((.+)\\)$", RegexOption.MULTILINE)
            .findAll(File("build.gradle.kts").readText()).map { it.groupValues[2] }.toList()
        assertEquals(listOf("project(\":engine\")", "libs.kotlinx.serialization.json"), declared)
    }

    @Test
    fun itsSourcesImportNothingElse_INV9() {
        val sources = File("src/main").walkTopDown().filter { it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty())
        val allowed = listOf("crossy.engine.", "kotlinx.serialization.", "kotlin.math.")
        for (file in sources) for (line in file.readLines().filter { it.startsWith("import ") }) {
            assertTrue(allowed.any { line.startsWith("import $it") }, "${file.name}: $line")
        }
    }
}
