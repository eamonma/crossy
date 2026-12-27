package crossy.longplayer

import java.io.File
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Plain arithmetic, on the one file of numbers every platform reads. */
class LongPlayerPurityTest {
    private val module = File(System.getProperty("user.dir"))

    /** Change packages/long-player/long-player.json, and copy it here whole. */
    @Test
    fun `the numbers are the website's, byte for byte`() {
        assertArrayEquals(
            File(module, "../../../packages/long-player/long-player.json").readBytes(),
            File(module, "src/main/resources/crossy/longplayer/long-player.json").readBytes(),
        )
    }

    @Test
    fun `it depends on what reads the numbers, and on nothing else`() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(listOf("implementation(libs.kotlinx.serialization.json)"), block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") })
    }

    @Test
    fun `no source of it imports anything but sums, and only Numbers reads a file`() {
        val sources = File(module, "src/main/kotlin/crossy/longplayer").listFiles { f -> f.extension == "kt" }.orEmpty()
        assertEquals(10, sources.size)
        for (file in sources) {
            val text = file.readText()
            for (line in text.lines().filter { it.startsWith("import ") }) {
                val isFine = line.startsWith("import kotlin.math.") || line == "import java.text.Normalizer" ||
                    file.name == "Numbers.kt" && line.startsWith("import kotlinx.serialization.json.")
                assertTrue(isFine, "${file.name}: $line")
            }
            // Many times slower than a plain square root, and it guards against numbers far larger than these.
            for (word in listOf("hypot", "Random", "System.", "android.")) assertTrue(word !in text, "${file.name}: $word")
        }
    }
}
