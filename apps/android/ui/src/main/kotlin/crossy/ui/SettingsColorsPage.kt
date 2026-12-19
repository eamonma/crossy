// The Colors page (copy/settings.yaml settings.appearance; vectors/themes): every theme Android
// carries, by name, the current one checked, the device-scope footer beneath. Each row leads with a
// swatch that is the theme itself in miniature: its paper by day and by night side by side, each
// holding a corner of the board (three open squares, one block, the lattice), so the choice is seen
// before it is made. A tap applies at once; the page repaints with the app around it.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import crossy.design.Theme
import crossy.design.ThemeLook
import crossy.ui.copy.Copy

@Composable
internal fun SettingsColorsPage(
    current: Theme,
    onSelect: (Theme) -> Unit,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    SettingsPage(title = Copy.settings.appearance.palette, g = g, onBack = onBack) {
        SettingsGroup(g, footer = { SettingsFooter(Copy.settings.appearance.colorsFooter, g) }) {
            Column(Modifier.selectableGroup()) {
                Theme.all.forEachIndexed { index, theme ->
                    if (index > 0) SettingsDivider(g)
                    val selected = theme.id == current.id
                    SettingsRow(
                        g,
                        onClick = null,
                        minHeight = 60,
                        modifier = Modifier.selectable(
                            selected = selected,
                            role = Role.RadioButton,
                            onClick = { if (!selected) onSelect(theme) },
                        ),
                        trailing = {
                            if (selected) {
                                Icon(Icons.Filled.Check, contentDescription = null, tint = g.ink, modifier = Modifier.size(22.dp))
                            }
                        },
                    ) {
                        ThemeSwatch(theme, g.rule)
                        SettingsLabel(theme.displayName, g)
                    }
                }
            }
        }
    }
}

private val SwatchShape = RoundedCornerShape(8.dp)

/** A theme in miniature: the light look's paper on the left, the dark look's on the right, each with
 *  a two-by-two corner of its board. Decorative: the row speaks the name and the selection. */
@Composable
private fun ThemeSwatch(theme: Theme, rule: Color) {
    Canvas(
        Modifier
            .size(width = 56.dp, height = 36.dp)
            .clip(SwatchShape)
            .border(1.dp, rule, SwatchShape),
    ) {
        val half = size.width / 2
        val cell = 9.dp.toPx()
        val line = 1.dp.toPx()
        fun corner(look: ThemeLook, x0: Float) {
            drawRect(look.ground.canvas.toColor(), Offset(x0, 0f), Size(half, size.height))
            val side = cell * 2 + line * 3
            val left = x0 + (half - side) / 2
            val top = (size.height - side) / 2
            drawRect(look.board.gridLine.toColor(), Offset(left, top), Size(side, side))
            for (row in 0..1) {
                for (col in 0..1) {
                    val paint = if (row == 0 && col == 1) look.board.block else look.board.cell
                    drawRect(
                        paint.toColor(),
                        Offset(left + line + col * (cell + line), top + line + row * (cell + line)),
                        Size(cell, cell),
                    )
                }
            }
        }
        corner(theme.light, 0f)
        corner(theme.dark, half)
    }
}
