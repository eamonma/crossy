// The Settings tree's shared joinery (design/settings/UX.md: "Ledger. A native settings list."; twin
// of apps/ios SettingsChrome.swift in role, not in pixels). Every page is a grouped list on the
// ground's paper tokens: the canvas behind, each group a `cell` card, the grid's hairline between
// rows, ink for what you read first and the number ink for explanations and footers. The chrome stays
// achromatic; the only colors are the person's own (the trace and pad accent) and the destructive
// tone. Android's joinery: a large title under a back arrow (system back pops too), Material3
// switches and dialogs where the app already uses them.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityColor
import crossy.ui.copy.Copy

/** The ground the Settings pages draw on: the chosen theme in the device's mode (ID-3: light and dark
 *  are system-driven, so there is no mode row; Colors picks the theme). */
data class SettingsGround(val ground: GridGround) {
    val canvas: Color get() = ground.tokens.canvas.toColor()
    val cell: Color get() = ground.tokens.cell.toColor()
    val ink: Color get() = ground.tokens.ink.toColor()
    val rule: Color get() = ground.tokens.gridLine.toColor()
    /** The quiet ink for explanations and footers (the number token, the app's one secondary voice). */
    val explanation: Color get() = ground.tokens.number.toColor()
    val isDark: Boolean get() = ground.isDark

    /** The cursor's color on the trace and the swipe pad: the person's own roster color in this
     *  ground, as their cursor wears it in a room (people are the only color). */
    fun accent(color: IdentityColor): Color = ground.rosterColor(color).toColor()
}

/** A Settings page: the canvas, a top bar (the root's trailing Done, or a pushed page's back arrow and
 *  any editing actions), the large title, then the groups, scrolling as one column. */
@Composable
internal fun SettingsPage(
    title: String,
    g: SettingsGround,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
    trailing: @Composable RowScope.() -> Unit = {},
    leading: (@Composable RowScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(g.canvas)
            .verticalScroll(rememberScrollState()),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            when {
                leading != null -> leading()
                onBack != null -> IconButton(onClick = onBack) {
                    Icon(
                        Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = Copy.settings.back,
                        tint = g.ink,
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            trailing()
        }
        Text(
            title,
            fontSize = 32.sp,
            fontWeight = FontWeight.Bold,
            color = g.ink,
            modifier = Modifier
                .padding(start = 20.dp, end = 20.dp, bottom = 12.dp)
                .semantics { heading() },
        )
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
            content = content,
        )
    }
}

/** The root's trailing Done: the screen sits in a tab, so it returns to the home tab. */
@Composable
internal fun SettingsDoneButton(g: SettingsGround, onDone: () -> Unit) {
    TextButton(onClick = onDone) {
        Text(Copy.settings.done, color = g.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** One group: an optional quiet header, the rows on a `cell` card with hairlines between them, and
 *  an optional footer beneath. Rows are separated by [SettingsDivider], placed by the caller. */
@Composable
internal fun SettingsGroup(
    g: SettingsGround,
    header: String? = null,
    headerContent: (@Composable () -> Unit)? = null,
    footer: (@Composable ColumnScope.() -> Unit)? = null,
    rows: @Composable ColumnScope.() -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (headerContent != null) {
            Box(Modifier.padding(horizontal = 4.dp)) { headerContent() }
        } else if (header != null) {
            Text(
                header,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = g.explanation,
                modifier = Modifier.padding(horizontal = 16.dp).semantics { heading() },
            )
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(g.cell),
            content = rows,
        )
        if (footer != null) {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                content = footer,
            )
        }
    }
}

/** The grid's hairline between two rows of a group, inset to the row's text. */
@Composable
internal fun SettingsDivider(g: SettingsGround) {
    HorizontalDivider(modifier = Modifier.padding(start = 16.dp), thickness = 1.dp, color = g.rule)
}

/** One tappable row: content leading, an optional trailing value, and the push chevron when the row
 *  opens a page. A null [onClick] renders a still row. */
@Composable
internal fun SettingsRow(
    g: SettingsGround,
    onClick: (() -> Unit)?,
    pushes: Boolean = false,
    enabled: Boolean = true,
    minHeight: Int = 52,
    modifier: Modifier = Modifier,
    trailing: (@Composable RowScope.() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = minHeight.dp)
            .then(if (onClick != null) Modifier.clickable(enabled = enabled, role = Role.Button, onClick = onClick) else Modifier)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        content()
        Spacer(Modifier.weight(1f))
        trailing?.invoke(this)
        if (pushes) {
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = g.explanation,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

/** A row's label in the list's reading voice. */
@Composable
internal fun SettingsLabel(text: String, g: SettingsGround, color: Color = g.ink) {
    Text(text, fontSize = 17.sp, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** A group footer in the list's quiet voice. */
@Composable
internal fun SettingsFooter(text: String, g: SettingsGround) {
    Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = g.explanation)
}

/** An inline failure line under a row: the destructive tone, never silent, announced politely. */
@Composable
internal fun SettingsErrorLine(text: String) {
    Text(
        text,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        color = MaterialTheme.colorScheme.error,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** One option of [SettingsSegments]: its value and label, and an optional second line (the swipe
 *  pad's per-preset "Counts" / "Ignored" mark) that reads strong (ink) or quiet. */
internal data class SegmentOption<T>(
    val value: T,
    val label: String,
    val mark: String? = null,
    val markStrong: Boolean = false,
)

/** The two- or three-way choice the Solving page uses for both of its pickers, one grammar so they
 *  read as siblings: a recessed track with the selected segment lifted on paper, and an optional
 *  second line per segment for the swipe pad's mark. Custom because Material's segmented button
 *  cannot carry that second line; each segment keeps the button role and the selected state. */
@Composable
internal fun <T> SettingsSegments(
    label: String,
    options: List<SegmentOption<T>>,
    selection: T,
    onSelect: (T) -> Unit,
    g: SettingsGround,
    reservesMarks: Boolean = false,
) {
    val height = if (reservesMarks) 52.dp else 42.dp
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(g.ink.copy(alpha = if (g.isDark) 0.10f else 0.06f))
            .padding(3.dp)
            .semantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        options.forEach { option ->
            val isSelected = option.value == selection
            Column(
                modifier = Modifier
                    .weight(1f)
                    .height(height)
                    .then(
                        if (isSelected) {
                            Modifier
                                .shadow(1.5.dp, RoundedCornerShape(9.dp))
                                .background(g.cell, RoundedCornerShape(9.dp))
                        } else {
                            Modifier
                        },
                    )
                    .clip(RoundedCornerShape(9.dp))
                    .clickable(role = Role.Tab) { onSelect(option.value) }
                    .semantics {
                        selected = isSelected
                        option.mark?.let { stateDescription = it }
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    option.label,
                    fontSize = 14.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (isSelected) g.ink else g.explanation,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                option.mark?.let { mark ->
                    Text(
                        mark,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = if (option.markStrong) g.ink else g.explanation,
                    )
                }
            }
        }
    }
}
