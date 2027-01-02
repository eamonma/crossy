package crossy.studio.ui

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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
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
        SecondaryTabRow(
            selectedTabIndex = STEPS.indexOf(step), Modifier.weight(1f).fillMaxHeight(), containerColor = Color.Transparent, contentColor = paint.ink,
            divider = {},
        ) {
            for (one in STEPS) {
                val left = state.puzzle?.left?.of(one)
                Tab(
                    selected = one == step, onClick = { onStep(one) }, selectedContentColor = paint.ink, unselectedContentColor = paint.quiet,
                    modifier = Modifier.fillMaxHeight(),
                ) { StepName(one.title, left, isHere = one == step) }
            }
        }
        for ((id, icon) in listOf("history.undo" to R.drawable.studio_undo, "history.redo" to R.drawable.studio_redo)) {
            val command = state.commands[id]
            val name = if (id == "history.undo") Copy.studio.actions.undo else Copy.studio.actions.redo
            IconButton({ onRun(id) }, enabled = command != null && command.reason == null) { Icon(painterResource(icon), name) }
        }
    }
}

/** Past this size four names no longer fit a bar. */
private const val LARGEST_BAR_TEXT = 1.3f

@Composable
private fun StepName(name: String, left: Int?, isHere: Boolean) {
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(LARGEST_BAR_TEXT))) {
        val words = Copy.studio.layout
        val spoken = when {
            left == null -> name
            left == 0 -> words.nothingLeft(name)
            else -> words.left(name, left)
        }
        Column(Modifier.padding(bottom = 5.dp).clearAndSetSemantics { contentDescription = spoken }, horizontalAlignment = Alignment.CenterHorizontally) {
            Text(name, fontSize = 14.sp, lineHeight = 17.sp, fontWeight = if (isHere) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1)
            Text(if (left == null) "" else if (left == 0) "✓" else "$left", fontSize = 11.sp, lineHeight = 13.sp, maxLines = 1)
        }
    }
}

/** Review comes with publishing. */
private val STEPS = listOf(DeskStep.THEME, DeskStep.FILL, DeskStep.CLUES)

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
