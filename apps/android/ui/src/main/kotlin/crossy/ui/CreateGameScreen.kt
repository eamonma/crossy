// Create a game (iOS PuzzlesScreen + create flow, Wave A4 functional bar): choose a puzzle the
// caller uploaded and name the room. The chosen card wears a ring. A debug build also offers a raw
// puzzle id field (DevAffordances), so the create path is exercisable without an upload list; a
// release build never shows it. A pure function of the field state plus the loaded puzzle list; the
// composition root runs the create call.

package crossy.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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

@Composable
fun CreateGameScreen(
    puzzles: List<PuzzleSummary>,
    isBusy: Boolean,
    error: String?,
    onCreate: (puzzleId: String, name: String?) -> Unit,
    onBack: () -> Unit,
    // The developer doors this build may show (DevAffordances): the raw puzzle id field is a debug
    // build's alone, and the default keeps it out.
    dev: DevAffordances = DevAffordances.None,
) {
    var puzzleId by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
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
        if (dev.puzzleIdField) {
            OutlinedTextField(
                value = puzzleId,
                onValueChange = { puzzleId = it },
                label = { Text(Copy.create.puzzleId) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (puzzles.isNotEmpty()) {
            Text(Copy.create.yourPuzzles, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
            LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(puzzles, key = { it.puzzleId }) { p ->
                    // With no id field to echo the choice, the chosen card carries it: an ink ring.
                    val chosen = p.puzzleId == puzzleId
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(selected = chosen, onClick = { puzzleId = p.puzzleId }),
                        border = if (chosen) BorderStroke(2.dp, MaterialTheme.colorScheme.onSurface) else null,
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Text(p.title?.takeIf { it.isNotBlank() } ?: p.puzzleId, fontWeight = FontWeight.Medium, fontSize = 15.sp)
                            Text(p.geometryLine, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
        if (error != null) Text(error, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        Button(
            onClick = { onCreate(puzzleId, name.ifBlank { null }) },
            enabled = !isBusy && puzzleId.isNotBlank(),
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
