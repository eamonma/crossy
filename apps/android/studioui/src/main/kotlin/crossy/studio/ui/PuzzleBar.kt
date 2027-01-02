package crossy.studio.ui

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SecondaryTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.ui.copy.Copy

/** Back, the steps with what is left in each, and undo: the same in every step. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PuzzleBar(
    step: DeskStep,
    state: DeskState,
    paint: StudioPaint,
    onStep: (DeskStep) -> Unit,
    onRun: (String) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, Copy.settings.back, tint = paint.ink) }
        BoxWithConstraints(Modifier.weight(1f).fillMaxHeight()) { SecondaryTabRow(
            selectedTabIndex = STEPS.indexOf(step), Modifier.fillMaxHeight(), containerColor = Color.Transparent, contentColor = paint.ink,
            divider = {},
        ) {
            val largest = largestText(maxWidth / STEPS.size)
            for (one in STEPS) {
                val left = state.puzzle?.left?.of(one)
                Tab(
                    selected = one == step, onClick = { onStep(one) }, selectedContentColor = paint.ink, unselectedContentColor = paint.quiet,
                    modifier = Modifier.fillMaxHeight(),
                ) { StepName(one.title, left, isHere = one == step, largest) }
            }
        } }
        for ((id, icon) in listOf("history.undo" to R.drawable.studio_undo, "history.redo" to R.drawable.studio_redo)) {
            val command = state.commands[id]
            val name = if (id == "history.undo") Copy.studio.actions.undo else Copy.studio.actions.redo
            IconButton({ onRun(id) }, enabled = command != null && command.reason == null) { Icon(painterResource(icon), name) }
        }
    }
}

/** Past this a name and the number under it no longer fit the height of a bar. */
private const val LARGEST_BAR_TEXT = 1.3f

/** How large the names can be for the longest of them to fit a tab whole. */
@Composable
private fun largestText(tab: Dp): Float {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val names = STEPS.map { it.title }
    return remember(tab, density.density, names) {
        val plain = Density(density.density, fontScale = 1f)
        val widest = names.maxOf { measurer.measure(it, TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold), density = plain).size.width }
        with(plain) { (tab - TAB_SPACE).toPx() / widest }.coerceAtMost(LARGEST_BAR_TEXT)
    }
}
private val TAB_SPACE = 4.dp

@Composable
private fun StepName(name: String, left: Int?, isHere: Boolean, largest: Float) {
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(largest))) {
        val words = Copy.studio.layout
        val spoken = when {
            left == null -> name
            left == 0 -> words.nothingLeft(name)
            else -> words.left(name, left)
        }
        Column(Modifier.padding(bottom = 5.dp).clearAndSetSemantics { contentDescription = spoken }, horizontalAlignment = Alignment.CenterHorizontally) {
            Text(name, fontSize = 14.sp, lineHeight = 17.sp, fontWeight = if (isHere) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1, softWrap = false)
            Text(if (left == null) "" else if (left == 0) "✓" else "$left", fontSize = 11.sp, lineHeight = 13.sp, maxLines = 1)
        }
    }
}

private val STEPS = DeskStep.entries

private val DeskStep.title: String
    get() = when (this) {
        DeskStep.THEME -> Copy.studio.layouts.theme.name
        DeskStep.FILL -> Copy.studio.layouts.fill.name
        DeskStep.CLUES -> Copy.studio.layouts.clues.name
        DeskStep.REVIEW -> Copy.studio.layouts.review.name
    }

/** Null for a puzzle with no theme entries: nothing is left, and nothing was done. */
private fun DeskPuzzle.Left.of(step: DeskStep): Int? = when (step) {
    DeskStep.THEME -> theme
    DeskStep.FILL -> fill
    DeskStep.CLUES -> clues
    DeskStep.REVIEW -> review
}
