// The Colours page (copy/settings.yaml settings.appearance; vectors/themes; design/settings/UX.md
// "Appearance"). It leads with Light or dark (System, Light, Dark), then a picker for the day and one
// for the night, the one that applies first (by night when Dark is set, by day otherwise), both always
// on the page. Each picker lists the themes that offer its mode, the current one checked; each row
// leads with a swatch of that theme's paper in that mode, holding a corner of its board, so the choice
// is seen before it is made. A tap applies at once; the page repaints with the app around it.
//
// Crosstopher stands quietly at the foot. Five taps on him, each within two seconds of the last
// (ThemeUnlockTaps), unlock the hidden pair on this device: he grows uneasy with each tap, looks
// away on the fifth, and the two swatches arrive in both pickers (at once under reduced motion). A
// long press on either hidden swatch offers to hide the pair again. To TalkBack he is a plain button
// with his name, and nothing says what he does.

package crossy.ui

import android.os.SystemClock
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import crossy.design.Theme
import crossy.design.ThemeLook
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay

@Composable
internal fun SettingsColorsPage(
    colours: ColoursControl,
    g: SettingsGround,
    onBack: () -> Unit,
    // The unlock's clock (ThemeUnlockTaps); tests hand in their own.
    clock: () -> Long = { SystemClock.uptimeMillis() },
) {
    val choice = colours.choice
    val reduceMotion = rememberReduceMotion()
    var confirmHide by remember { mutableStateOf(false) }

    SettingsPage(title = Copy.settings.appearance.palette, g = g, onBack = onBack) {
        SettingsGroup(
            g,
            header = Copy.settings.appearance.mode,
            footer = { SettingsFooter(Copy.settings.appearance.colorsFooter, g) },
        ) {
            Box(Modifier.padding(12.dp)) {
                SettingsSegments(
                    label = Copy.settings.appearance.mode,
                    options = AppearanceMode.entries.map { SegmentOption(it, it.displayName) },
                    selection = choice.mode,
                    onSelect = { if (it != choice.mode) colours.setMode(it) },
                    g = g,
                )
            }
        }
        val nightFirst = choice.mode == AppearanceMode.DARK
        for (isDark in if (nightFirst) listOf(true, false) else listOf(false, true)) key(isDark) {
            ThemePicker(
                isDark = isDark,
                choice = choice,
                reduceMotion = reduceMotion,
                onSelect = { colours.setTheme(isDark, it) },
                onAskHide = { confirmHide = true },
                g = g,
            )
        }
        UnlockStand(
            unlocked = choice.unlocked,
            dark = g.isDark,
            reduceMotion = reduceMotion,
            clock = clock,
            onUnlock = { colours.setUnlocked(true) },
        )
    }

    if (confirmHide) {
        AlertDialog(
            onDismissRequest = { confirmHide = false },
            title = { Text(Copy.settings.appearance.hideHidden.title) },
            confirmButton = {
                TextButton(onClick = {
                    confirmHide = false
                    colours.setUnlocked(false)
                }) { Text(Copy.settings.appearance.hideHidden.confirm) }
            },
            dismissButton = {
                TextButton(onClick = { confirmHide = false }) { Text(Copy.settings.appearance.hideHidden.cancel) }
            },
        )
    }
}

/** One mode's picker: every theme that offers the mode. The hidden pair is always composed and
 *  shown only once unlocked (or while one is the current choice), so it can arrive rather than pop. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ThemePicker(
    isDark: Boolean,
    choice: ThemeChoice,
    reduceMotion: Boolean,
    onSelect: (Theme) -> Unit,
    onAskHide: () -> Unit,
    g: SettingsGround,
) {
    val current = choice.theme(isDark)
    SettingsGroup(g, header = if (isDark) Copy.settings.appearance.night else Copy.settings.appearance.day) {
        Column(Modifier.selectableGroup()) {
            val offered = Theme.all.filter { it.offers(isDark) }
            val listed = Theme.listed(isDark, choice.unlocked, current).map { it.id }.toSet()
            var first = true
            for (theme in offered) {
                val visible = theme.id in listed
                val showDivider = !first
                if (visible) first = false
                val state = remember(theme.id) { MutableTransitionState(visible) }
                state.targetState = visible
                AnimatedVisibility(
                    visibleState = state,
                    enter = if (reduceMotion) EnterTransition.None else expandVertically(tween(320)) + fadeIn(tween(320, delayMillis = 120)),
                    exit = if (reduceMotion) ExitTransition.None else shrinkVertically(tween(240)) + fadeOut(tween(160)),
                ) {
                    Column {
                        if (showDivider) SettingsDivider(g)
                        val selected = theme.id == current.id
                        SettingsRow(
                            g,
                            onClick = null,
                            minHeight = 60,
                            modifier = Modifier
                                .testTag(themeRowTag(isDark, theme))
                                .semantics(mergeDescendants = true) {
                                    this.selected = selected
                                    role = Role.RadioButton
                                }
                                .combinedClickable(
                                    role = Role.RadioButton,
                                    onClick = { if (!selected) onSelect(theme) },
                                    onLongClick = if (theme.hidden) onAskHide else null,
                                ),
                            trailing = {
                                if (selected) {
                                    Icon(Icons.Filled.Check, contentDescription = null, tint = g.ink, modifier = Modifier.size(22.dp))
                                }
                            },
                        ) {
                            ThemeSwatch(theme.look(isDark), g.rule)
                            SettingsLabel(theme.displayName, g)
                        }
                    }
                }
            }
        }
    }
}

/** Crosstopher at the page's foot, square on in his own black square: a quiet button until the
 *  hidden pair is out, then only himself, looking away. */
@Composable
private fun UnlockStand(
    unlocked: Boolean,
    dark: Boolean,
    reduceMotion: Boolean,
    clock: () -> Long,
    onUnlock: () -> Unit,
) {
    val taps = remember { ThemeUnlockTaps(clock) }
    var streak by remember { mutableIntStateOf(0) }
    // His face settles back once the window passes with no tap.
    LaunchedEffect(streak) {
        if (streak > 0) {
            delay(ThemeUnlockTaps.WINDOW_MS + 50)
            streak = taps.streak()
        }
    }
    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
        val label = Copy.settings.appearance.crosstopher
        val tap = Modifier.clickable(
            interactionSource = remember { MutableInteractionSource() },
            indication = null,
            role = Role.Button,
        ) {
            if (taps.tap()) {
                streak = 0
                onUnlock()
            } else {
                streak = taps.streak()
            }
        }.semantics { contentDescription = label }
        Box(Modifier.size(64.dp).then(if (unlocked) Modifier else tap)) {
            Crosstopher(
                face = CrosstopherFace.Plate("tile"),
                expression = ThemeUnlockTaps.expression(streak, unlocked),
                dark = dark,
                blinks = true,
                reduceMotion = reduceMotion,
                modifier = Modifier.size(64.dp),
            )
        }
    }
}

private val SwatchShape = RoundedCornerShape(8.dp)

/** A theme in one mode, in miniature: its canvas holding a two-by-two corner of its board.
 *  Decorative: the row speaks the name and the selection. */
@Composable
private fun ThemeSwatch(look: ThemeLook, rule: Color) {
    Canvas(
        Modifier
            .size(width = 56.dp, height = 36.dp)
            .clip(SwatchShape)
            .border(1.dp, rule, SwatchShape),
    ) {
        val cell = 9.dp.toPx()
        val line = 1.dp.toPx()
        drawRect(look.ground.canvas.toColor(), Offset.Zero, size)
        val side = cell * 2 + line * 3
        val left = (size.width - side) / 2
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
}
