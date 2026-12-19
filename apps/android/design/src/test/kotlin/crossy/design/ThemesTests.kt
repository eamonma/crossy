package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The Theme list's own rules (vectors/themes pins the values; ThemeVectorTests in :ui runs it).
class ThemesTests {
    @Test
    fun studioIsTodaysGrounds_unchanged_ID6() {
        // The card faces are the M3 baseline Studio's filled Cards have always painted.
        assertEquals(
            ThemeLook(Ground.studio, Ground.studioBoard, Ground.studioSilhouette, RGBColor(0xE6E0E9)),
            Theme.studio.light,
        )
        assertEquals(
            ThemeLook(Ground.observatory, Ground.observatoryBoard, Ground.observatorySilhouette, RGBColor(0x36343B)),
            Theme.studio.dark,
        )
    }

    // The card face is Android's own token (no vector role), so its rules live here: it stays pale
    // (people stay the loudest colour), and it sits off its canvas by the lightness step Studio's
    // does, so a card lifts off the room the same amount in every theme.
    @Test
    fun everyCardFaceIsPaleAndSitsOffItsCanvasAsStudiosDoes_ID6_ID8() {
        for (theme in Theme.all) {
            for (isDark in listOf(false, true)) {
                val look = theme.look(isDark)
                val studio = Theme.studio.look(isDark)
                val name = theme.id + if (isDark) "/dark" else "/light"
                assertTrue(ThemeVectorTests.chroma(look.cardFace) < 0.05, "$name: card face chroma")
                val step = lightness(look.cardFace) - lightness(look.ground.canvas)
                val studioStep = lightness(studio.cardFace) - lightness(studio.ground.canvas)
                assertEquals(studioStep, step, 0.01, "$name: the card's lightness step off the canvas")
            }
        }
    }

    @Test
    fun pinksCardFaceIsRoseByDayAndBerryByNight_ID6() {
        assertEquals(12.0, hue(Theme.pink.light.cardFace), 3.0, "rose, H 12")
        assertEquals(350.0, hue(Theme.pink.dark.cardFace), 3.0, "berry, H 350")
    }

    private fun lightness(color: RGBColor): Double = ThemeVectorTests.oklab(color)[0]

    private fun hue(color: RGBColor): Double {
        val lab = ThemeVectorTests.oklab(color)
        return (Math.toDegrees(Math.atan2(lab[2], lab[1])) + 360) % 360
    }

    @Test
    fun aStoredIdNamesItsTheme_andAnUnknownOneReadsAsStudio_ID6() {
        for (theme in Theme.all) assertSame(theme, Theme.byId(theme.id))
        assertSame(Theme.studio, Theme.byId(null))
        assertSame(Theme.studio, Theme.byId(""))
        assertSame(Theme.studio, Theme.byId("retired-look"))
        // Ids compare bytewise (INV-1): no case folding into a theme.
        assertSame(Theme.studio, Theme.byId("PINK"))
    }

    // D33 on every theme: the pencil is the ground's ink thinned toward that theme's square, 60
    // percent by day and 55 by night, as Studio's always was.
    @Test
    fun everyThemesPencilIsItsInkThinnedTowardItsSquare_D33() {
        for (theme in Theme.all) {
            for ((look, amount) in listOf(theme.light to 0.60, theme.dark to 0.55)) {
                assertEquals(look.board.cell.mixed(look.ground.ink, amount), look.board.graphite, theme.id)
            }
        }
    }
}
