package crossy.ui

import crossy.design.Ground
import crossy.design.RGBColor
import crossy.design.crosstopher.WelcomeWake
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.io.File

// The name on Welcome is the brand wordmark: Harfang Pro outlined by docs/design/logo/generate.py and
// bundled as a VectorDrawable, light and night, never a system serif standing in for it. These hold the
// two drawables (each in its ground's ink), the size it is drawn at, and what TalkBack hears.

class BrandWordmarkTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val res = File("src/main/res")

    private fun attr(xml: String, name: String): String =
        Regex("""$name="([^"]+)"""").find(xml)?.groupValues?.get(1) ?: error("no $name")

    @Test
    fun theWordmarkShipsLightAndNight_eachInItsGroundsInk() {
        // Night draws in brand bone, the logo generator's ink (docs/design/logo/generate.py), not
        // the Moonlight ground's cooler ink: the wordmark is a brand asset, generated, never retinted
        // per app.
        for ((folder, ink) in listOf("drawable" to Ground.studio.ink, "drawable-night" to RGBColor(0xEDEAE2))) {
            val file = File(res, "$folder/${BrandWordmark.RESOURCE}.xml")
            assertTrue(file.isFile, "$folder/${file.name} is bundled")
            val xml = file.readText()
            assertTrue(xml.contains("<vector"), "$folder/${file.name} is a VectorDrawable")
            val fills = Regex("""android:fillColor="#FF([0-9A-F]{6})"""").findAll(xml).map { it.groupValues[1] }.toSet()
            assertEquals(setOf("%06X".format(ink.rgb24)), fills, "$folder draws in its ground's ink")
        }
    }

    @Test
    fun bothShareTheNominalSize() {
        for (folder in listOf("drawable", "drawable-night")) {
            val xml = File(res, "$folder/${BrandWordmark.RESOURCE}.xml").readText()
            assertEquals("${BrandWordmark.WIDTH}dp", attr(xml, "android:width"), folder)
            assertEquals("${BrandWordmark.HEIGHT}dp", attr(xml, "android:height"), folder)
        }
    }

    @Test
    fun itIsSetAtWelcomesSizeWithItsBaselineInsideTheInk() {
        assertEquals(WelcomeWake.WORDMARK_SIZE, BrandWordmark.TYPE_SIZE)
        assertEquals(0.7 * BrandWordmark.TYPE_SIZE, BrandWordmark.BASELINE_FROM_TOP, 1e-9)
        assertTrue(BrandWordmark.BASELINE_FROM_TOP < BrandWordmark.HEIGHT, "the y's tail hangs below it")
    }

    @Test
    fun talkBackHearsTheName() {
        assertEquals("Crossy", BrandWordmark.contentDescription())
        assertEquals(Copy.common.appName, BrandWordmark.contentDescription())
    }
}
