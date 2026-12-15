package crossy.party

import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The follower is a pure fold: no IO, clock, randomness, UI or networking. The cheapest proof is an
// empty main dependency surface, the same guard :engine keeps for INV-9. This reads
// party/build.gradle.kts and asserts every dependency configuration in it is test-scoped.
class PartyPurityTest {
    @Test
    fun mainDependencySurfaceStaysEmpty() {
        val buildFile = File(System.getProperty("user.dir"), "build.gradle.kts")
        assertTrue(buildFile.isFile, "party/build.gradle.kts not found at ${buildFile.path}")
        val text = buildFile.readText()
        val start = text.indexOf("dependencies {")
        assertTrue(start != -1, "party/build.gradle.kts has no dependencies { } block")
        val block = text.substring(start, text.indexOf('}', start))

        val configurations = Regex("""(?m)^\s*([A-Za-z][A-Za-z0-9]*)\s*\(""")
            .findAll(block)
            .map { it.groupValues[1] }
            .toList()
        assertTrue(configurations.isNotEmpty(), "expected the vector reader's test dependencies in the block")
        val main = configurations.filterNot { it.startsWith("test") }
        assertTrue(main.isEmpty()) { ":party main source must import nothing, but it declares $main" }
    }
}
