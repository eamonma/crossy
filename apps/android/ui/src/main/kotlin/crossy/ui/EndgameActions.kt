package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.unit.dp
import crossy.protocol.ClientPuzzle
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.store.endgame.GridWord
import crossy.ui.copy.Copy

internal enum class EndgameSheet { CLUES, ANALYSIS }

private val ACTION_PADDING = 12.dp

@Composable
internal fun EndgameActions(
    ground: GridGround,
    onOpenClues: () -> Unit,
    onOpenAnalysis: (() -> Unit)?,
    onShareCard: (() -> Unit)?,
    hasReactions: Boolean,
    modifier: Modifier = Modifier,
    /** The phone remote, while a TV is in the room: the bar holds the TV's menu. */
    remote: RoomFollower? = null,
    /** The chosen speed where the play runs, for the TV menu; null in a list, where nothing plays. */
    speed: Double? = null,
    onChooseSpeed: (Double) -> Unit = {},
) {
    val tokens = ground.tokens
    Column(
        modifier.fillMaxWidth().height(EndgameActionsHeight).background(tokens.canvas.toColor()),
    ) {
        HorizontalDivider(color = tokens.gridLine.toColor())
        BoxWithConstraints(Modifier.weight(1f).padding(start = 8.dp, end = if (hasReactions) 64.dp else 8.dp)) {
            val actions = listOfNotNull(
                Copy.solve.clueList.title to onOpenClues,
                onShareCard?.let { Copy.share.card.action to it },
                onOpenAnalysis?.let { Copy.analysis.title to it },
            )
            // The bar keeps its height and its three words, so they share the width there is.
            val room = maxWidth - ACTION_PADDING * 2 * actions.size - if (remote != null) 48.dp else 0.dp
            val style = fittedStyle(actions.map { it.first }, MaterialTheme.typography.labelLarge, room)
            Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                for ((label, onClick) in actions) {
                    TextButton(onClick, contentPadding = PaddingValues(horizontal = ACTION_PADDING, vertical = 8.dp)) {
                        Text(label, color = tokens.ink.toColor(), style = style, maxLines = 1, softWrap = false)
                    }
                }
                if (remote != null) {
                    androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
                    TvMenu(remote, ground, speed, onChooseSpeed)
                }
            }
        }
    }
}

/**
 * The TV's menu in the bar (iOS RoomTVSlot), while a TV is in the room: its glyph opens a menu with
 * the room's state at its head (the TV playing or paused at a time, the word up on it, or that the TV
 * plays on without this phone), the Watching together switch, and the playback speed where the play
 * runs. The glyph sits at the quiet register while Watching together is off.
 */
@Composable
private fun TvMenu(remote: RoomFollower, ground: GridGround, speed: Double?, onChooseSpeed: (Double) -> Unit) {
    val ink = ground.tokens.ink.toColor()
    val muted = ground.tokens.number.toColor()
    var open by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
    val line = remote.stateLine
    androidx.compose.foundation.layout.Box {
        androidx.compose.material3.IconButton(
            onClick = { open = true },
            modifier = Modifier.semantics {
                contentDescription = Copy.endgame.remote.tv
                stateDescription = line
            },
        ) {
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.material3.LocalContentColor provides if (remote.watching) ink else muted,
            ) {
                TvGlyph(Modifier.size(22.dp))
            }
        }
        androidx.compose.material3.DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            containerColor = ground.tokens.canvas.toColor(),
        ) {
            Text(
                line,
                color = muted,
                style = EndgameType.small,
                modifier = Modifier
                    .padding(horizontal = 16.dp, vertical = 8.dp)
                    .semantics { heading() },
            )
            androidx.compose.material3.DropdownMenuItem(
                text = { Text(Copy.endgame.remote.watching, color = ink) },
                onClick = { remote.setWatching(!remote.watching) },
                trailingIcon = {
                    androidx.compose.material3.Switch(
                        checked = remote.watching,
                        onCheckedChange = null,
                        modifier = Modifier.clearAndSetSemantics {},
                    )
                },
                modifier = Modifier.semantics {
                    role = androidx.compose.ui.semantics.Role.Switch
                    toggleableState = androidx.compose.ui.state.ToggleableState(remote.watching)
                },
            )
            if (speed != null) {
                androidx.compose.material3.HorizontalDivider(color = ground.tokens.gridLine.toColor())
                Text(
                    Copy.endgame.play.speed,
                    color = muted,
                    style = EndgameType.small,
                    modifier = Modifier
                        .padding(horizontal = 16.dp, vertical = 8.dp)
                        .semantics { heading() },
                )
                SpeedMenuItems(speed, ground) { onChooseSpeed(it); open = false }
            }
        }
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
