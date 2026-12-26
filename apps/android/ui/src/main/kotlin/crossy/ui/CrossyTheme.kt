// A Material3 theme whose color scheme is built entirely from :design tokens, so every M3 control
// in the shell (buttons, text fields, cards) inherits real Crossy values and never the framework's
// default purple. The only color in the system is the roster (ID-8); accents borrow one roster
// color, everything else is paper (Grounds). This keeps the Wave A4 bar honest: no invented colors,
// no type the design system does not name. The display face and the full type ramp are a later
// track; body type stays the platform default here.

package crossy.ui

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import crossy.design.RGBColor

/** Wrap shell and room content so M3 components read Crossy tokens. `ground` is the chosen theme in
 *  the mode Appearance picks (the root builds it with [groundFor]); it and its theme are provided as
 *  [LocalCrossyGround] and [LocalCrossyTheme], so every screen inside reads the same choice through
 *  [currentGround]. The shell
 *  paints the ground itself with no Surface, so the theme also sets the default content colour: text
 *  that names none (a screen's heading) reads in the ground's ink instead of Compose's black. */
@Composable
fun CrossyTheme(ground: GridGround, content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = crossyColorScheme(ground)) {
        CompositionLocalProvider(
            LocalContentColor provides crossyContentColor(ground),
            LocalCrossyTheme provides ground.theme,
            LocalCrossyGround provides ground,
            content = content,
        )
    }
}

/** The default content colour under CrossyTheme: the ground's on-background ink. */
fun crossyContentColor(ground: GridGround): Color = crossyColorScheme(ground).onBackground

/** The M3 scheme CrossyTheme installs, a plain function so tests can read the colors a component
 *  really paints (SilhouetteContrastTests reads the filled Card's surfaceContainerHighest, set from
 *  the theme's card face). Roles not named here keep the M3 baseline. */
fun crossyColorScheme(ground: GridGround): ColorScheme {
    val t = ground.tokens
    // The app's own colours, not a person's: they stay put when the players' colours change.
    val accent = (if (ground.isDark) RGBColor(0x6E93E8) else RGBColor(0x3D6BD6)).toColor()
    val danger = (if (ground.isDark) RGBColor(0xFF7A50) else RGBColor(0xDE5722)).toColor()
    // The tab bar and menus: halfway from the page to a card. A dialog is paper by day.
    val bar = t.canvas.mixed(ground.cardFace, 0.5).toColor()
    // What is chosen in a segmented control: the square's own paper with a coat of ink, ink on it.
    val chosen = t.cell.mixed(t.ink, 0.18).toColor()
    return if (ground.isDark) {
        darkColorScheme(
            primary = t.ink.toColor(),
            onPrimary = t.canvas.toColor(),
            secondary = accent,
            onSecondary = Color.White,
            secondaryContainer = chosen,
            onSecondaryContainer = t.ink.toColor(),
            background = t.canvas.toColor(),
            onBackground = t.ink.toColor(),
            surface = t.cell.toColor(),
            onSurface = t.ink.toColor(),
            surfaceVariant = t.cell.toColor(),
            onSurfaceVariant = t.number.toColor(),
            outline = t.gridLine.toColor(),
            surfaceContainerLowest = t.canvas.toColor(),
            surfaceContainerLow = t.canvas.toColor(),
            surfaceContainer = bar,
            surfaceContainerHigh = bar,
            surfaceContainerHighest = ground.cardFace.toColor(),
            outlineVariant = t.gridLine.toColor(),
            error = danger,
            onError = Color.White,
        )
    } else {
        lightColorScheme(
            primary = t.ink.toColor(),
            onPrimary = t.canvas.toColor(),
            secondary = accent,
            onSecondary = Color.White,
            secondaryContainer = chosen,
            onSecondaryContainer = t.ink.toColor(),
            background = t.canvas.toColor(),
            onBackground = t.ink.toColor(),
            surface = t.cell.toColor(),
            onSurface = t.ink.toColor(),
            surfaceVariant = t.cell.toColor(),
            onSurfaceVariant = t.number.toColor(),
            outline = t.gridLine.toColor(),
            surfaceContainerLowest = t.canvas.toColor(),
            surfaceContainerLow = t.canvas.toColor(),
            surfaceContainer = bar,
            surfaceContainerHigh = t.cell.toColor(),
            surfaceContainerHighest = ground.cardFace.toColor(),
            outlineVariant = t.gridLine.toColor(),
            error = danger,
            onError = Color.White,
        )
    }
}
