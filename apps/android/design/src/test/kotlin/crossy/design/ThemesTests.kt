package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The Theme list's own rules (vectors/themes pins the values; ThemeVectorTests in :ui runs it).
class ThemesTests {
    @Test
    fun studioIsTodaysGrounds_unchanged_ID6() {
        assertEquals(Ground.studio, Theme.studio.look(isDark = false).ground)
        assertEquals(Ground.studioBoard, Theme.studio.look(isDark = false).board)
        assertEquals(Ground.studioSilhouette, Theme.studio.look(isDark = false).silhouette)
        assertEquals(Ground.observatory, Theme.studio.look(isDark = true).ground)
        assertEquals(Ground.observatoryBoard, Theme.studio.look(isDark = true).board)
        assertEquals(Ground.observatorySilhouette, Theme.studio.look(isDark = true).silhouette)
    }

    // Owner ruling 2026-12-19: Studio's room cards take Crossy's warm grey, not Material's lavender
    // (#E6E0E9 by day, #36343B by night). Sand by day, Moonlight by night, as iOS and the web dress
    // their cards; at the lightness Studio's cards have always lifted off the room, so every other
    // theme's step still holds.
    @Test
    fun studiosCardFaceIsCrossysGrey_notMaterialsLavender_ID6() {
        assertEquals(RGBColor(0xE4E3DE), Theme.studio.look(isDark = false).cardFace)
        assertEquals(RGBColor(0x33353D), Theme.studio.look(isDark = true).cardFace)
        val day = Theme.studio.look(isDark = false)
        assertEquals(hue(day.ground.canvas), hue(day.cardFace), 6.0, "by day the hue of Studio's canvas: sand")
        val night = Theme.studio.look(isDark = true)
        assertEquals(hue(night.ground.canvas), hue(night.cardFace), 6.0, "by night the hue of Moonlight's canvas")
        for (look in listOf(day, night)) {
            assertTrue(ThemeVectorTests.chroma(look.cardFace) < 0.016, "a grey, no lavender: ${look.cardFace.hexString}")
        }
        assertEquals(lightness(RGBColor(0xE6E0E9)) - lightness(day.ground.canvas), lightness(day.cardFace) - lightness(day.ground.canvas), 0.003)
        assertEquals(lightness(RGBColor(0x36343B)) - lightness(night.ground.canvas), lightness(night.cardFace) - lightness(night.ground.canvas), 0.003)
    }

    // The card face is Android's own token (no vector role), so its rules live here: it stays pale
    // (people stay the loudest colour), and it sits off its canvas by the lightness step Studio's
    // does, so a card lifts off the room the same amount in every theme.
    @Test
    fun everyCardFaceIsPaleAndSitsOffItsCanvasAsStudiosDoes_ID6_ID8() {
        for (theme in Theme.all) {
            for (isDark in listOf(false, true).filter(theme::offers)) {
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
        assertEquals(12.0, hue(Theme.pink.look(false).cardFace), 3.0, "rose, H 12")
        assertEquals(350.0, hue(Theme.pink.look(true).cardFace), 3.0, "berry, H 350")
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
                if (look == null) continue
                assertEquals(look.board.cell.mixed(look.ground.ink, amount), look.board.graphite, theme.id)
            }
        }
    }

    // Day and night are chosen apart (vectors/themes README, `modes`): a theme applies only in a mode
    // it offers. A stored id for a mode the theme does not offer, or one this build does not carry,
    // reads as Studio for that mode.
    @Test
    fun aThemeAppliesOnlyInAModeItOffers_elseStudio_ID6() {
        assertSame(Theme.oled, Theme.forMode("oled", isDark = true))
        assertSame(Theme.studio, Theme.forMode("oled", isDark = false))
        assertSame(Theme.pink, Theme.forMode("pink", isDark = false))
        assertSame(Theme.pink, Theme.forMode("pink", isDark = true))
        assertSame(Theme.studio, Theme.forMode(null, isDark = true))
        assertSame(Theme.studio, Theme.forMode("retired-look", isDark = false))
        assertTrue(!Theme.oled.offers(false) && Theme.oled.offers(true), "OLED is a night look only")
        assertNull(Theme.oled.light)
        assertSame(Theme.dusk, Theme.forMode("dusk", isDark = true))
        assertSame(Theme.studio, Theme.forMode("dusk", isDark = false))
        assertTrue(!Theme.dusk.offers(false) && Theme.dusk.offers(true), "Dusk is a night look only")
        assertNull(Theme.dusk.light)
        assertEquals(listOf("oled", "dusk"), Theme.all.filter { !it.offers(false) }.map { it.id })
    }

    // A hidden theme is carried, and listed only once the device has unlocked hidden themes. A theme
    // already chosen stays listed where it applies, so a choice never vanishes from under its check.
    @Test
    fun hiddenThemesAreListedOnlyOnceUnlocked_andOnlyInTheModesTheyOffer_ID6() {
        assertEquals(
            listOf("studio", "pink", "library", "blueprint"),
            Theme.listed(isDark = false, unlocked = false).map { it.id },
        )
        assertEquals(
            listOf("studio", "pink", "library", "blueprint", "oled", "dusk"),
            Theme.listed(isDark = true, unlocked = false).map { it.id },
        )
        assertEquals(
            listOf("studio", "pink", "library", "blueprint", "straw", "umber"),
            Theme.listed(isDark = false, unlocked = true).map { it.id },
        )
        assertEquals(
            listOf("studio", "pink", "library", "blueprint", "straw", "umber", "oled", "dusk"),
            Theme.listed(isDark = true, unlocked = true).map { it.id },
        )
        assertEquals(
            listOf("studio", "pink", "library", "blueprint", "straw"),
            Theme.listed(isDark = false, unlocked = false, current = Theme.straw).map { it.id },
        )
        assertTrue(Theme.straw.hidden && Theme.umber.hidden && !Theme.oled.hidden && !Theme.pink.hidden)
    }
}
