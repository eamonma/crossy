package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import crossy.protocol.ClientPuzzle
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.store.endgame.GridWord
import crossy.ui.copy.Copy

internal enum class EndgameSheet { CLUES, ANALYSIS }

@Composable
internal fun EndgameActions(
    ground: GridGround,
    onOpenClues: () -> Unit,
    onOpenAnalysis: (() -> Unit)?,
    onShareCard: (() -> Unit)?,
    hasReactions: Boolean,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    Column(
        modifier.fillMaxWidth().height(EndgameActionsHeight).background(tokens.canvas.toColor()),
    ) {
        HorizontalDivider(color = tokens.gridLine.toColor())
        Row(
            Modifier.weight(1f).padding(start = 8.dp, end = if (hasReactions) 64.dp else 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            EndgameAction(Copy.solve.clueList.title, ground, onOpenClues)
            if (onShareCard != null) EndgameAction(Copy.share.card.action, ground, onShareCard)
            if (onOpenAnalysis != null) EndgameAction(Copy.analysis.title, ground, onOpenAnalysis)
        }
    }
}

@Composable
private fun EndgameAction(label: String, ground: GridGround, onClick: () -> Unit) {
    TextButton(onClick = onClick) {
        Text(label, color = ground.tokens.ink.toColor())
    }
}

@Composable
internal fun EndgameClueSheet(
    puzzle: ClientPuzzle,
    current: ClueRef?,
    ground: GridGround,
    onDismiss: () -> Unit,
    onChoose: (ClueRef) -> Unit,
) {
    val acrossRows = remember(puzzle, current) {
        ClueBrowser.completedRows(puzzle.clues.across, isAcross = true, current?.takeIf { it.direction == Direction.ACROSS }?.number)
    }
    val downRows = remember(puzzle, current) {
        ClueBrowser.completedRows(puzzle.clues.down, isAcross = false, current?.takeIf { it.direction == Direction.DOWN }?.number)
    }
    ClueBrowserSheet(
        acrossRows = acrossRows,
        downRows = downRows,
        ground = ground,
        onJump = { row -> onChoose(ClueRef(row.number, if (row.isAcross) Direction.ACROSS else Direction.DOWN)) },
        onDismiss = onDismiss,
        endgameClues = true,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EndgameAnalysisSheet(
    ground: GridGround,
    onDismiss: () -> Unit,
    content: @Composable () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(12.dp)) {
            content()
        }
    }
}

/** A late joiner can read the clue and see its answer on the board with no play log. */
@Composable
internal fun FinishedClueDetail(word: GridWord, ground: GridGround, onClose: () -> Unit) {
    BackHandler(onBack = onClose)
    val label = Copy.solve.clueName(number = word.clue.number, direction = directionWire(word.clue.direction))
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 10.dp)
            .semantics { paneTitle = label },
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val ink = ground.tokens.ink.toColor()
        Text(label, color = ink, modifier = Modifier.semantics { heading() })
        Text(word.text, color = ink)
        PillControl(Glyph.BACK, Copy.endgame.moments.name, ground, filled = false, onClick = onClose)
    }
}
