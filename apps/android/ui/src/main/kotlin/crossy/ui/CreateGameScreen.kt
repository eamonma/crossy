// Create a game (iOS PuzzlesScreen + create flow, Wave A4 functional bar): choose one of the caller's
// puzzles, or open a file with another, and name the room. The chosen card wears a ring. A pure function
// of the field state plus the loaded puzzle list; the composition root runs the create call and holds
// what is chosen, since an opened file chooses too.

package crossy.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.PuzzleSummary
import crossy.ui.copy.Copy
import crossy.ui.files.FileNewsCard
import crossy.ui.files.FilesOnPage
import crossy.ui.files.OpenFileRow

@Composable
fun CreateGameScreen(
    puzzles: List<PuzzleSummary>,
    chosenId: String?,
    onChoose: (puzzleId: String) -> Unit,
    isBusy: Boolean,
    error: String?,
    onCreate: (puzzleId: String, name: String?) -> Unit,
    onBack: () -> Unit,
    files: FilesOnPage,
) {
    var name by remember { mutableStateOf("") }
    val list = rememberLazyListState()
    LaunchedEffect(chosenId, puzzles) {
        // One that was pressed is on the screen already.
        val at = chosenId?.let { playFocusItem(puzzles, it, above = 2) } ?: return@LaunchedEffect
        if (list.layoutInfo.visibleItemsInfo.none { it.index == at }) list.animateScrollToItem(at)
    }
    Column(
        modifier = Modifier.fillMaxSize().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(Copy.shell.nav.newGame, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text(Copy.create.name.label) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        LazyColumn(modifier = Modifier.weight(1f), state = list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item(key = "files") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OpenFileRow(files)
                    files.files.news?.let { FileNewsCard(it, files.files) }
                }
            }
            if (puzzles.isNotEmpty()) {
                item(key = "yours") {
                    Text(Copy.create.yourPuzzles, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                items(puzzles, key = { it.puzzleId }) { p ->
                    // The chosen card carries the choice: an ink ring.
                    val chosen = p.puzzleId == chosenId
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(selected = chosen, onClick = { onChoose(p.puzzleId) }),
                        border = if (chosen) BorderStroke(2.dp, MaterialTheme.colorScheme.onSurface) else null,
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Text(p.headline, fontWeight = FontWeight.Medium, fontSize = 15.sp)
                            Text(p.geometryLine, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
        if (error != null) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        Button(
            onClick = { chosenId?.let { onCreate(it, name.ifBlank { null }) } },
            enabled = !isBusy && chosenId != null,
            modifier = Modifier.fillMaxWidth(),
        ) { Text(createButtonLabel(isBusy)) }
        TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text(Copy.create.cancel) }
    }
}

// The labels below map a puzzle or an in-flight state onto its catalog key (copy/create.yaml,
// copy/common.yaml). Internal so LobbyCopyLogicTests can pin the mapping.

/** A listed puzzle's grid size, width first. */
internal val PuzzleSummary.geometryLine: String
    get() = Copy.common.geometry(cols = cols, rows = rows)

/** The Create button reads its progress label while the game is being created. */
internal fun createButtonLabel(isBusy: Boolean): String =
    if (isBusy) Copy.create.creating else Copy.create.submit
