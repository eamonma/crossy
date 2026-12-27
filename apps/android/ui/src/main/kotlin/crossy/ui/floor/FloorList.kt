// A crew's floor on a phone that cannot draw one: the same puzzles as the list on the crew's page, the last solved
// first, each still the way into its room. The twin of iOS FloorList.

package crossy.ui.floor

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.CrewPerson
import crossy.protocol.CrewTile
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewSolvedRow
import crossy.ui.currentGround
import crossy.ui.toColor

@Composable
internal fun FloorList(tiles: Map<Int, CrewTile>, people: List<CrewPerson>, modifier: Modifier = Modifier, onOpen: (CrewTile) -> Unit) {
    LazyColumn(modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp)) {
        item {
            Text(
                Copy.crews.page.together.title, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold,
                color = currentGround().tokens.ink.toColor(), modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).semantics { heading() },
            )
        }
        items(floorRows(tiles), key = { it.number }) { tile ->
            CrewSolvedRow(tile.solved, people, onOpen = if (tile.open) ({ onOpen(tile) }) else null)
        }
    }
}
