package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test

// The Theme list's own rules (vectors/themes pins the values; ThemeVectorTests in :ui runs it).
class ThemesTests {
    @Test
    fun studioIsTodaysGrounds_unchanged_ID6() {
        assertEquals(ThemeLook(Ground.studio, Ground.studioBoard, Ground.studioSilhouette), Theme.studio.light)
        assertEquals(
            ThemeLook(Ground.observatory, Ground.observatoryBoard, Ground.observatorySilhouette),
            Theme.studio.dark,
        )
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
