// New game as sharing: the puzzle at the top, the reader's crews in a row as in the system share sheet,
// and one press on a crew starts the game. Only for somebody who has a crew to choose; everyone else's New
// game starts at once, as it always has. The twin of iOS NewGameSheet.

package crossy.ui.crews

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.PuzzleSummary
import crossy.ui.PuzzleFace
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.headline
import crossy.ui.toColor
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewGameSheet(
    puzzle: PuzzleSummary,
    crews: CrewsModel,
    next: NextGame?,
    /** The room that has started. */
    onStarted: (gameId: String, whom: NewGameModel.Whom) -> Unit,
    onDismiss: () -> Unit,
) {
    val ground = currentGround()
    val model = remember(puzzle.puzzleId, next) { NewGameModel(puzzle.puzzleId, crews, next) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        NewGameBody(puzzle, model, onStarted)
    }
}

@Composable
internal fun NewGameBody(puzzle: PuzzleSummary, model: NewGameModel, onStarted: (String, NewGameModel.Whom) -> Unit) {
    val ground = currentGround()
    val ink = ground.tokens.ink.toColor()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val start: (NewGameModel.Whom) -> Unit = { whom ->
        if (model.starting == null) {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            scope.launch { model.start(whom)?.let { onStarted(it, whom) } }
        }
    }
    val large = isLargeText()
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Row(
            Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (!large) PuzzleShape(puzzle, 72.dp)
            Column(Modifier.semantics(mergeDescendants = true) { heading() }) {
                Text(Copy.puzzles.start, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(ground))
                Text(puzzle.headline, fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, color = ink)
            }
        }
        val problem = model.problem
        (problem ?: model.line)?.let {
            Text(
                it, fontSize = 15.sp, lineHeight = 20.sp, color = if (problem == null) CrewColors.quiet(ground) else ink,
                modifier = Modifier.padding(horizontal = 20.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                Copy.crews.newGame.with, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ink,
                modifier = Modifier.padding(horizontal = 20.dp).semantics { heading() },
            )
            if (large) {
                Column(Modifier.padding(horizontal = 12.dp)) {
                    for (choice in model.choices) ChoiceLine(choice, model, start)
                }
            } else {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (choice in model.choices) ChoiceTile(choice, model, puzzle, start)
                }
            }
        }
        Row(
            Modifier.padding(horizontal = 20.dp).fillMaxWidth().crewCard()
                .clickable(enabled = model.starting == null, role = Role.Button) { start(NewGameModel.Whom.Anyone) }
                .heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.size(36.dp).background(ink.copy(alpha = 0.08f), CircleShape), contentAlignment = Alignment.Center) { LinkGlyph(ink) }
            Text(Copy.crews.newGame.anyone, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = ink)
        }
    }
}

@Composable
private fun PuzzleShape(puzzle: PuzzleSummary, size: Dp) =
    PuzzleFace(puzzle, currentGround(), Modifier.size(size))

@Composable
private fun ChoiceTile(choice: NewGameModel.Choice, model: NewGameModel, puzzle: PuzzleSummary, onStart: (NewGameModel.Whom) -> Unit) {
    val ground = currentGround()
    Column(
        Modifier
            .width(116.dp)
            .clip(CrewPaper)
            .clickable(enabled = model.starting == null, role = Role.Button) { onStart(choice.whom) }
            .padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        CrewTable(choice.chairs, model.you, 104.dp, isMark = true) {
            // The puzzle goes on the table of whoever was pressed.
            if (model.starting == choice.whom) PuzzleShape(puzzle, 38.dp)
        }
        Text(
            choice.title, fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
            maxLines = 3, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
        )
        choice.note?.let {
            Text(
                it, fontSize = 11.sp, lineHeight = 14.sp, color = CrewColors.quiet(ground),
                maxLines = 3, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
            )
        }
    }
}

/** At the largest text a choice has the whole line. */
@Composable
private fun ChoiceLine(choice: NewGameModel.Choice, model: NewGameModel, onStart: (NewGameModel.Whom) -> Unit) {
    val ground = currentGround()
    Row(
        Modifier.fillMaxWidth().clip(CrewPaper)
            .clickable(enabled = model.starting == null, role = Role.Button) { onStart(choice.whom) }.padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CrewMark(choice.chairs, model.you, 64.dp)
        Column {
            Text(choice.title, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
            choice.note?.let { Text(it, fontSize = 13.sp, lineHeight = 17.sp, color = CrewColors.quiet(ground)) }
        }
    }
}

/** Two links of a chain. The core icon set has none. */
@Composable
private fun LinkGlyph(color: Color) {
    Canvas(Modifier.size(20.dp)) {
        val stroke = Stroke(size.minDimension * 0.1f, cap = StrokeCap.Round)
        val link = Size(size.width * 0.46f, size.height * 0.34f)
        rotate(-45f) {
            for (x in listOf(0.06f, 0.48f)) {
                drawRoundRect(color, Offset(size.width * x, (size.height - link.height) / 2), link, CornerRadius(link.height / 2), stroke)
            }
        }
    }
}
